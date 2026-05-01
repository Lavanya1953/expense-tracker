const expenseForm = document.getElementById("expense-form");
const submitBtn = document.getElementById("submit-btn");
const formStatus = document.getElementById("form-status");
const listStatus = document.getElementById("list-status");
const expenseRows = document.getElementById("expense-rows");
const totalEl = document.getElementById("total");
const categorySummaryEl = document.getElementById("category-summary");
const filterCategoryInput = document.getElementById("filter-category");
const sortDateDescCheckbox = document.getElementById("sort-date-desc");

const PENDING_KEY_STORAGE = "expenseTracker.pendingExpenseKey";

let visibleExpenses = [];
let filterDebounceTimer = null;

function amountToPaise(value) {
  const text = String(value ?? "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    return null;
  }
  const [whole, decimal = ""] = text.split(".");
  return Number(whole) * 100 + Number(decimal.padEnd(2, "0"));
}

function formatInrFromPaise(paise) {
  return `₹${(paise / 100).toFixed(2)}`;
}

function setFormStatus(message, isError = false) {
  formStatus.textContent = message;
  formStatus.style.color = isError ? "#b91c1c" : "#065f46";
}

function setListStatus(message, isError = false) {
  listStatus.textContent = message;
  listStatus.style.color = isError ? "#b91c1c" : "#374151";
}

function renderExpenses(expenses) {
  visibleExpenses = expenses;
  if (expenses.length === 0) {
    expenseRows.innerHTML = '<tr><td colspan="4">No expenses found.</td></tr>';
  } else {
    expenseRows.innerHTML = expenses
      .map(
        (expense) =>
          `<tr>
            <td>${expense.date}</td>
            <td>${expense.category}</td>
            <td>${expense.description}</td>
            <td class="amount-cell">${formatInrFromPaise(amountToPaise(expense.amount) || 0)}</td>
          </tr>`
      )
      .join("");
  }

  const totalPaise = expenses.reduce((sum, expense) => {
    const paise = amountToPaise(expense.amount);
    return sum + (paise || 0);
  }, 0);
  totalEl.textContent = `Total: ${formatInrFromPaise(totalPaise)}`;

  const totalsByCategory = expenses.reduce((acc, expense) => {
    const paise = amountToPaise(expense.amount) || 0;
    acc[expense.category] = (acc[expense.category] || 0) + paise;
    return acc;
  }, {});
  const categoryEntries = Object.entries(totalsByCategory).sort((a, b) => b[1] - a[1]);
  if (categoryEntries.length === 0) {
    categorySummaryEl.textContent = "";
  } else {
    categorySummaryEl.textContent = `By category: ${categoryEntries
      .map(([category, paise]) => `${category} (${formatInrFromPaise(paise)})`)
      .join(", ")}`;
  }
}

async function loadExpenses() {
  const query = new URLSearchParams();
  const category = filterCategoryInput.value.trim();
  if (category) {
    query.set("category", category);
  }
  if (sortDateDescCheckbox.checked) {
    query.set("sort", "date_desc");
  }

  setListStatus("Loading expenses...");
  try {
    const response = await fetch(`/expenses?${query.toString()}`);
    if (!response.ok) {
      throw new Error("Failed to load expenses.");
    }
    const expenses = await response.json();
    renderExpenses(expenses);
    setListStatus(`Loaded ${expenses.length} expense(s).`);
  } catch (error) {
    setListStatus(error.message || "Could not load expenses.", true);
  }
}

function getOrCreatePendingKey() {
  const existing = localStorage.getItem(PENDING_KEY_STORAGE);
  if (existing) {
    return existing;
  }
  const key = crypto.randomUUID();
  localStorage.setItem(PENDING_KEY_STORAGE, key);
  return key;
}

expenseForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  setFormStatus("");

  const formData = new FormData(expenseForm);
  const payload = {
    amount: String(formData.get("amount") || "").trim(),
    category: String(formData.get("category") || "").trim(),
    description: String(formData.get("description") || "").trim(),
    date: String(formData.get("date") || "").trim(),
  };

  submitBtn.disabled = true;
  setFormStatus("Saving expense...");

  try {
    const idempotencyKey = getOrCreatePendingKey();
    const response = await fetch("/expenses", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify(payload),
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || "Failed to save expense.");
    }

    localStorage.removeItem(PENDING_KEY_STORAGE);
    setFormStatus("Expense saved.");
    expenseForm.reset();
    await loadExpenses();
  } catch (error) {
    setFormStatus(error.message || "Could not save expense.", true);
  } finally {
    submitBtn.disabled = false;
  }
});

filterCategoryInput.addEventListener("input", () => {
  clearTimeout(filterDebounceTimer);
  filterDebounceTimer = setTimeout(() => {
    loadExpenses();
  }, 250);
});

sortDateDescCheckbox.addEventListener("change", () => {
  loadExpenses();
});

loadExpenses();
