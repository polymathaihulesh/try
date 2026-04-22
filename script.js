// Hardcoded credentials
const VALID_USERNAME = "admin";
const VALID_PASSWORD = "admin123";

const AUTH_KEY = "app_auth_user";

function isLoggedIn() {
  return !!sessionStorage.getItem(AUTH_KEY);
}

function requireAuth() {
  if (!isLoggedIn()) {
    window.location.href = "index.html";
  }
}

function logout() {
  sessionStorage.removeItem(AUTH_KEY);
  window.location.href = "index.html";
}

// ---------- Login page ----------
function initLoginPage() {
  if (isLoggedIn()) {
    window.location.href = "dashboard.html";
    return;
  }

  const form = document.getElementById("loginForm");
  const errorMsg = document.getElementById("errorMsg");

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const username = document.getElementById("username").value.trim();
    const password = document.getElementById("password").value;

    if (username === VALID_USERNAME && password === VALID_PASSWORD) {
      sessionStorage.setItem(AUTH_KEY, username);
      window.location.href = "dashboard.html";
    } else {
      errorMsg.textContent = "Invalid username or password.";
    }
  });
}

// ---------- Dashboard page ----------
const PAGE_SIZE = 5;
let currentPage = 1;

function initDashboardPage() {
  requireAuth();

  document.getElementById("userLabel").textContent =
    "Signed in as " + sessionStorage.getItem(AUTH_KEY);
  document.getElementById("logoutBtn").addEventListener("click", logout);

  renderPage(1);
}

function renderPage(page) {
  const totalPages = Math.ceil(ITEMS.length / PAGE_SIZE);
  if (page < 1) page = 1;
  if (page > totalPages) page = totalPages;
  currentPage = page;

  const start = (page - 1) * PAGE_SIZE;
  const rows = ITEMS.slice(start, start + PAGE_SIZE);

  const tbody = document.getElementById("itemsBody");
  tbody.innerHTML = "";
  rows.forEach((item) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${item.id}</td>
      <td>${item.name}</td>
      <td>${item.class}</td>
      <td>${item.rollNo}</td>
      <td>${item.city}</td>
    `;
    tr.addEventListener("click", () => {
      window.location.href = `item.html?id=${item.id}`;
    });
    tbody.appendChild(tr);
  });

  renderPagination(totalPages);
}

function renderPagination(totalPages) {
  const container = document.getElementById("pagination");
  container.innerHTML = "";

  const prev = document.createElement("button");
  prev.textContent = "Prev";
  prev.disabled = currentPage === 1;
  prev.addEventListener("click", () => renderPage(currentPage - 1));
  container.appendChild(prev);

  for (let i = 1; i <= totalPages; i++) {
    const btn = document.createElement("button");
    btn.textContent = i;
    if (i === currentPage) btn.classList.add("active");
    btn.addEventListener("click", () => renderPage(i));
    container.appendChild(btn);
  }

  const next = document.createElement("button");
  next.textContent = "Next";
  next.disabled = currentPage === totalPages;
  next.addEventListener("click", () => renderPage(currentPage + 1));
  container.appendChild(next);
}

// ---------- Item detail page ----------
function initItemPage() {
  requireAuth();

  document.getElementById("logoutBtn").addEventListener("click", logout);

  const params = new URLSearchParams(window.location.search);
  const id = parseInt(params.get("id"), 10);
  const item = ITEMS.find((x) => x.id === id);

  if (!item) {
    document.getElementById("detailsCard").innerHTML =
      "<h2>Item not found</h2><p>No item exists with that ID.</p>";
    return;
  }

  document.getElementById("itemName").textContent = item.name;
  document.getElementById("fName").textContent = item.name;
  document.getElementById("fClass").textContent = item.class;
  document.getElementById("fRoll").textContent = item.rollNo;
  document.getElementById("fCity").textContent = item.city;

  const pdfLink = document.getElementById("pdfLink");
  pdfLink.href = item.pdfUrl;

  document.getElementById("pdfFrame").src = item.pdfUrl;
}

// ---------- Router ----------
document.addEventListener("DOMContentLoaded", () => {
  const path = window.location.pathname.split("/").pop() || "index.html";

  if (path === "" || path === "index.html") {
    initLoginPage();
  } else if (path === "dashboard.html") {
    initDashboardPage();
  } else if (path === "item.html") {
    initItemPage();
  }
});
