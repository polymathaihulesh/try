# Automation Validation Plan

End-to-end Playwright automation that logs into the app, walks every item in the dashboard, scrapes the on-screen details, extracts the same fields from the attached PDF using the OpenAI API, and reports whether the two sources agree.

---

## 1. Goal

For every item in the dashboard:

1. Open the item's detail page.
2. Scrape the four displayed fields: **Name, Class, Roll No, City**.
3. Download the **ID Proof PDF** referenced on that page.
4. Ask the OpenAI API to extract the same four fields from the PDF (structured JSON).
5. Compare UI data vs. PDF data and record **match / mismatch** per field.
6. Produce a machine-readable report (JSON) and a human-readable summary.

---

## 2. Tech Stack

| Concern | Tool |
|---|---|
| Browser automation | `@playwright/test` |
| PDF download | Playwright `request` context (reuses cookies) |
| LLM extraction | `openai` Node SDK (`gpt-4o` or `gpt-4o-mini`) |
| PDF → model input | OpenAI Files API (`purpose: "user_data"`) + Responses API, OR PDF-to-text via `pdf-parse` |
| Schema validation | `zod` (OpenAI structured outputs) |
| Reporting | Playwright HTML report + custom `report.json` |

---

## 3. Project Layout

```
tests/
  fixtures/
    auth.ts              # logged-in storageState fixture
  validate-items.spec.ts # main test: iterates all items
  helpers/
    scrape.ts            # DOM scraping helpers
    pdf.ts               # PDF download helper
    openai.ts            # OpenAI extraction wrapper
    compare.ts           # field normalization + diff
    report.ts            # writes report.json / summary.md
playwright.config.ts
.env                     # OPENAI_API_KEY, BASE_URL, TEST_USER, TEST_PASS
package.json
```

---

## 4. Environment

`.env`:

```
BASE_URL=http://localhost:8080
TEST_USER=admin
TEST_PASS=admin123
OPENAI_API_KEY=sk-...
OPENAI_MODEL=gpt-4o-mini
```

Serve the static site locally before running:

```bash
npx http-server . -p 8080
```

---

## 5. Flow Diagram

```
┌──────────────┐   ┌──────────────┐   ┌─────────────────┐
│  Login once  │──▶│  Collect all │──▶│  For each item: │
│ (storageState)│   │  item IDs by │   │   scrape UI     │
└──────────────┘   │  walking     │   │   download PDF  │
                   │  pagination  │   │   OpenAI extract│
                   └──────────────┘   │   compare       │
                                      │   record result │
                                      └────────┬────────┘
                                               │
                                               ▼
                                      ┌────────────────┐
                                      │  Write report  │
                                      └────────────────┘
```

---

## 6. Step-by-Step Plan

### Step 1 — Authenticated session (one-time)

Use a `globalSetup` or an `auth.setup.ts` project that:

1. Navigates to `/index.html`.
2. Fills `#username` / `#password` with env creds.
3. Submits and waits for `**/dashboard.html`.
4. Saves `storageState` (cookies + `sessionStorage`) to `.auth/user.json`.

> Note: the app uses `sessionStorage`, which Playwright's `storageState` supports via `origins[].localStorage`. Write a small init script in `page.addInitScript` that re-injects `app_auth_user` before each test if needed.

Example init-script rehydration:

```ts
await context.addInitScript(() => {
  sessionStorage.setItem('app_auth_user', 'admin');
});
```

### Step 2 — Enumerate all items

Approach A (preferred, robust to data changes):

1. Go to `/dashboard.html`.
2. Read pagination buttons; for each page 1..N:
   - Click the page button.
   - Wait for `#itemsBody tr` to stabilize.
   - Collect `{ id, name, class, rollNo, city }` from each row.
3. Deduplicate by `id`.

Approach B (fast, for this fixture): since we know there are 20 items with IDs 1..20, just iterate `id in [1..20]`.

Use **Approach A** in the spec — it's the real validation path.

### Step 3 — Per-item scrape

For each item:

1. Navigate to `/item.html?id=${id}`.
2. Wait for `#itemName` to not read "Loading...".
3. Scrape:
   ```ts
   const ui = {
     name:   await page.locator('#fName').innerText(),
     class:  await page.locator('#fClass').innerText(),
     rollNo: await page.locator('#fRoll').innerText(),
     city:   await page.locator('#fCity').innerText(),
   };
   const pdfUrl = await page.locator('#pdfLink').getAttribute('href');
   ```

### Step 4 — Download the PDF

Reuse the authenticated request context so cookies/headers flow:

```ts
const res = await page.request.get(pdfUrl!);
expect(res.ok()).toBeTruthy();
const pdfBuffer = await res.body();
```

Cache by URL hash to avoid re-downloading the same file 20×.

### Step 5 — Extract fields from the PDF with OpenAI

Two viable paths — pick **one**:

#### 5a. Files API + Responses API (recommended, handles native PDFs)

```ts
import OpenAI from 'openai';
import { z } from 'zod';
import { zodResponseFormat } from 'openai/helpers/zod';

const Extracted = z.object({
  name:   z.string(),
  class:  z.string(),
  rollNo: z.string(),
  city:   z.string(),
});

// 1. Upload PDF
const file = await openai.files.create({
  file: new File([pdfBuffer], `item-${id}.pdf`, { type: 'application/pdf' }),
  purpose: 'user_data',
});

// 2. Ask the model to extract fields
const response = await openai.responses.parse({
  model: process.env.OPENAI_MODEL!,
  input: [
    {
      role: 'user',
      content: [
        { type: 'input_file', file_id: file.id },
        {
          type: 'input_text',
          text:
            'Extract the following fields from this ID proof PDF and return JSON ' +
            'with keys name, class, rollNo, city. If a field is missing, return an empty string.',
        },
      ],
    },
  ],
  text: { format: zodResponseFormat(Extracted, 'extracted_fields') },
});

const pdfData = response.output_parsed; // typed + validated
```

#### 5b. pdf-parse + chat completion (fallback, text-only PDFs)

1. `const text = (await pdfParse(pdfBuffer)).text;`
2. Send `text` to `chat.completions.create` with the same zod schema via `zodResponseFormat`.

Use **5a** by default — it is robust to scanned/image PDFs; fall back to **5b** if the upload fails.

### Step 6 — Compare UI vs. PDF

Normalize both sides before comparing:

```ts
const norm = (s: string) =>
  s.replace(/\s+/g, ' ').trim().toLowerCase();

const fields = ['name', 'class', 'rollNo', 'city'] as const;
const diffs = fields.map((f) => ({
  field: f,
  ui: ui[f],
  pdf: pdfData[f],
  match: norm(String(ui[f])) === norm(String(pdfData[f])),
}));

const allMatch = diffs.every((d) => d.match);
```

Assertions:

```ts
test.step(`item ${id} fields match PDF`, async () => {
  expect.soft(allMatch, `Mismatch for item ${id}: ${JSON.stringify(diffs, null, 2)}`).toBe(true);
});
```

`expect.soft` lets the run continue so **all 20 items are validated** even if a few mismatch.

### Step 7 — Reporting

Accumulate results per item and write `report.json`:

```json
{
  "generatedAt": "2026-04-22T12:34:56Z",
  "baseUrl": "http://localhost:8080",
  "model": "gpt-4o-mini",
  "totalItems": 20,
  "passed": 18,
  "failed": 2,
  "items": [
    {
      "id": 1,
      "ui":  { "name": "Aarav Sharma", "class": "5-A", "rollNo": "1001", "city": "Mumbai" },
      "pdf": { "name": "Aarav Sharma", "class": "5-A", "rollNo": "1001", "city": "Mumbai" },
      "diffs": [
        { "field": "name",   "match": true,  "ui": "...", "pdf": "..." },
        { "field": "class",  "match": true,  "ui": "...", "pdf": "..." },
        { "field": "rollNo", "match": true,  "ui": "...", "pdf": "..." },
        { "field": "city",   "match": true,  "ui": "...", "pdf": "..." }
      ],
      "allMatch": true,
      "pdfUrl": "https://.../dummy.pdf"
    }
  ]
}
```

Also emit a short `summary.md` table so humans can skim results in PRs.

---

## 7. Playwright Config Essentials

```ts
// playwright.config.ts
export default defineConfig({
  testDir: './tests',
  timeout: 120_000,                // OpenAI calls can be slow
  fullyParallel: false,            // sequential keeps OpenAI rate-limit predictable
  retries: 0,                      // retries would re-bill OpenAI
  use: {
    baseURL: process.env.BASE_URL,
    storageState: '.auth/user.json',
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    { name: 'validate', dependencies: ['setup'] },
  ],
  reporter: [['list'], ['html', { open: 'never' }]],
});
```

---

## 8. Reliability & Cost Controls

- **Cache PDF extractions** by `sha256(pdfBuffer)` → many items share the same dummy PDF in this fixture, so one extraction covers all of them.
- **Rate-limit guard**: wrap OpenAI calls in a simple limiter (e.g. `p-limit` with concurrency 2) and retry on `429` with exponential backoff.
- **Deterministic extraction**: set `temperature: 0` and use structured outputs (`zodResponseFormat`) — no free-form parsing.
- **Defensive parsing**: coerce `rollNo` to string on both sides before comparing.
- **Fail-soft**: use `expect.soft` so a single mismatch doesn't hide other failures.
- **Artifacts**: save each downloaded PDF under `artifacts/pdfs/item-<id>.pdf` and attach to the Playwright report on failure.
- **Secrets**: `OPENAI_API_KEY` is read from env only; never commit `.env`.

---

## 9. Pseudocode — The Main Spec

```ts
// tests/validate-items.spec.ts
import { test, expect } from '@playwright/test';
import { collectAllItems } from './helpers/scrape';
import { extractFieldsFromPdf } from './helpers/openai';
import { compare } from './helpers/compare';
import { appendResult, writeReport } from './helpers/report';

test.describe('Item UI vs PDF validation', () => {
  test.afterAll(async () => { await writeReport(); });

  test('validate every item against its ID proof PDF', async ({ page, request }) => {
    await page.goto('/dashboard.html');
    const items = await collectAllItems(page); // walks pagination

    for (const { id } of items) {
      await test.step(`item ${id}`, async () => {
        await page.goto(`/item.html?id=${id}`);
        await expect(page.locator('#itemName')).not.toHaveText('Loading...');

        const ui = {
          name:   (await page.locator('#fName').innerText()).trim(),
          class:  (await page.locator('#fClass').innerText()).trim(),
          rollNo: (await page.locator('#fRoll').innerText()).trim(),
          city:   (await page.locator('#fCity').innerText()).trim(),
        };
        const pdfUrl = await page.locator('#pdfLink').getAttribute('href');

        const res = await request.get(pdfUrl!);
        expect(res.ok()).toBeTruthy();
        const pdfBuffer = await res.body();

        const pdfData = await extractFieldsFromPdf(pdfBuffer, id);
        const { diffs, allMatch } = compare(ui, pdfData);

        appendResult({ id, ui, pdf: pdfData, diffs, allMatch, pdfUrl });
        expect.soft(allMatch, `Mismatch for item ${id}:\n${JSON.stringify(diffs, null, 2)}`).toBe(true);
      });
    }
  });
});
```

---

## 10. Running It

```bash
npm i -D @playwright/test zod
npm i openai dotenv p-limit
npx playwright install chromium

# 1. Start the site
npx http-server . -p 8080 &

# 2. Run the validation
npx playwright test

# 3. View report
npx playwright show-report
cat report.json | jq '.passed, .failed'
```

---

## 11. Acceptance Criteria

- All 20 items are visited; none are skipped.
- Each item produces a `diffs` entry with 4 field comparisons.
- `report.json` is written and contains `passed + failed === 20`.
- Playwright exits non-zero if any item has `allMatch === false` (because `expect.soft` fails the test at the end).
- No OpenAI key appears in logs or artifacts.

---

## 12. Extensions (Nice-to-have)

- **Fuzzy matching** for names/cities (Levenshtein ≤ 2) to tolerate harmless PDF OCR noise.
- **CI integration**: run on every PR via GitHub Actions; upload `report.json` + Playwright HTML as artifacts.
- **Per-field confidence**: ask OpenAI to return a confidence score per field and flag low-confidence matches for human review.
- **Multi-PDF items**: if later items get unique PDFs, drop the cache key or key by item id.
