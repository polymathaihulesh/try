// Sample PDF used as ID Proof for every item
const SAMPLE_PDF_URL =
  "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf";

const FIRST_NAMES = [
  "Aarav", "Vivaan", "Aditya", "Vihaan", "Arjun",
  "Sai", "Reyansh", "Ayaan", "Krishna", "Ishaan",
  "Ananya", "Diya", "Saanvi", "Aadhya", "Aarohi",
  "Anika", "Navya", "Kiara", "Myra", "Sara"
];

const LAST_NAMES = [
  "Sharma", "Verma", "Patel", "Reddy", "Iyer",
  "Nair", "Gupta", "Singh", "Kumar", "Rao",
  "Mehta", "Joshi", "Desai", "Kapoor", "Bose",
  "Das", "Chopra", "Malhotra", "Bhat", "Menon"
];

const CLASSES = [
  "5-A", "5-B", "6-A", "6-B", "7-A", "7-B",
  "8-A", "8-B", "9-A", "9-B", "10-A", "10-B"
];

const CITIES = [
  "Mumbai", "Delhi", "Bengaluru", "Chennai", "Hyderabad",
  "Kolkata", "Pune", "Jaipur", "Ahmedabad", "Lucknow"
];

const ITEMS = Array.from({ length: 20 }, (_, i) => {
  const id = i + 1;
  return {
    id,
    name: `${FIRST_NAMES[i % FIRST_NAMES.length]} ${LAST_NAMES[i % LAST_NAMES.length]}`,
    class: CLASSES[i % CLASSES.length],
    rollNo: 1000 + id,
    city: CITIES[i % CITIES.length],
    pdfUrl: SAMPLE_PDF_URL
  };
});
