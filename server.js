const express = require("express");
const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "expenses.json");

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

function parseAmountToPaise(input) {
  if (typeof input !== "string" && typeof input !== "number") {
    return null;
  }

  const normalized = String(input).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    return null;
  }

  const [whole, decimal = ""] = normalized.split(".");
  const paise = Number(whole) * 100 + Number(decimal.padEnd(2, "0"));
  if (!Number.isSafeInteger(paise) || paise <= 0) {
    return null;
  }

  return paise;
}

function formatPaise(paise) {
  return (paise / 100).toFixed(2);
}

function toApiExpense(expense) {
  return {
    id: expense.id,
    amount: formatPaise(expense.amount_paise),
    category: expense.category,
    description: expense.description,
    date: expense.date,
    created_at: expense.created_at,
  };
}

function isValidISODate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function buildRequestFingerprint({ amountPaise, category, description, date }) {
  return `${amountPaise}|${category}|${description}|${date}`;
}

async function readStore() {
  try {
    const raw = await fs.readFile(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.expenses) || typeof parsed.idempotency !== "object") {
      throw new Error("Invalid data file shape");
    }
    for (const [key, value] of Object.entries(parsed.idempotency)) {
      if (typeof value === "string") {
        parsed.idempotency[key] = { expense_id: value, fingerprint: null };
      }
    }
    return parsed;
  } catch (error) {
    if (error.code === "ENOENT") {
      await fs.mkdir(DATA_DIR, { recursive: true });
      const initial = { expenses: [], idempotency: {} };
      await writeStore(initial);
      return initial;
    }
    throw error;
  }
}

async function writeStore(data) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tempFile = `${DATA_FILE}.tmp`;
  await fs.writeFile(tempFile, JSON.stringify(data, null, 2), "utf8");
  await fs.rename(tempFile, DATA_FILE);
}

let writeQueue = Promise.resolve();
function withWriteLock(operation) {
  const next = writeQueue.then(operation);
  writeQueue = next.catch(() => {});
  return next;
}

app.post("/expenses", async (req, res) => {
  const { amount, category, description, date } = req.body || {};
  const amountPaise = parseAmountToPaise(amount);
  const cleanCategory = typeof category === "string" ? category.trim() : "";
  const cleanDescription = typeof description === "string" ? description.trim() : "";

  if (amountPaise === null) {
    return res.status(400).json({ error: "Amount must be a positive number with up to 2 decimals." });
  }
  if (!cleanCategory) {
    return res.status(400).json({ error: "Category is required." });
  }
  if (!cleanDescription) {
    return res.status(400).json({ error: "Description is required." });
  }
  if (!isValidISODate(date)) {
    return res.status(400).json({ error: "Date must be a valid YYYY-MM-DD." });
  }

  const idempotencyKey = req.get("Idempotency-Key");

  try {
    const result = await withWriteLock(async () => {
      const store = await readStore();

      if (idempotencyKey && store.idempotency[idempotencyKey]) {
        const savedRequest = store.idempotency[idempotencyKey];
        const existing = store.expenses.find((e) => e.id === savedRequest.expense_id);
        if (existing) {
          const currentFingerprint = buildRequestFingerprint({
            amountPaise,
            category: cleanCategory,
            description: cleanDescription,
            date,
          });
          if (savedRequest.fingerprint !== currentFingerprint) {
            return { fingerprintConflict: true };
          }
          return { expense: existing, replayed: true };
        }
      }

      const expense = {
        id: crypto.randomUUID(),
        amount_paise: amountPaise,
        category: cleanCategory,
        description: cleanDescription,
        date,
        created_at: new Date().toISOString(),
      };

      store.expenses.push(expense);
      if (idempotencyKey) {
        store.idempotency[idempotencyKey] = {
          expense_id: expense.id,
          fingerprint: buildRequestFingerprint({
            amountPaise,
            category: cleanCategory,
            description: cleanDescription,
            date,
          }),
        };
      }
      await writeStore(store);
      return { expense, replayed: false };
    });

    if (result.fingerprintConflict) {
      return res.status(409).json({ error: "Idempotency-Key cannot be reused with a different request body." });
    }
    if (result.replayed) {
      return res.status(200).json(toApiExpense(result.expense));
    }
    return res.status(201).json(toApiExpense(result.expense));
  } catch (error) {
    return res.status(500).json({ error: "Failed to save expense." });
  }
});

app.get("/expenses", async (req, res) => {
  try {
    const store = await readStore();
    let expenses = store.expenses.map(toApiExpense);

    const category = typeof req.query.category === "string" ? req.query.category.trim() : "";
    if (category) {
      expenses = expenses.filter((expense) => expense.category === category);
    }

    if (req.query.sort === "date_desc") {
      expenses.sort((a, b) => {
        if (a.date === b.date) {
          return b.created_at.localeCompare(a.created_at);
        }
        return b.date.localeCompare(a.date);
      });
    }

    return res.json(expenses);
  } catch (error) {
    return res.status(500).json({ error: "Failed to load expenses." });
  }
});

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Expense tracker server running at http://localhost:${PORT}`);
  });
}

module.exports = { app, parseAmountToPaise, isValidISODate };
