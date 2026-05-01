const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const request = require("supertest");
const { app } = require("../server");

const DATA_FILE = path.join(__dirname, "..", "data", "expenses.json");

async function resetDataFile() {
  await fs.rm(DATA_FILE, { force: true });
}

test("POST /expenses is idempotent for retries with same key", async () => {
  await resetDataFile();

  const payload = {
    amount: "100.50",
    category: "Food",
    description: "Lunch",
    date: "2026-05-01",
  };

  const first = await request(app).post("/expenses").set("Idempotency-Key", "same-request").send(payload);
  assert.equal(first.statusCode, 201);

  const second = await request(app).post("/expenses").set("Idempotency-Key", "same-request").send(payload);
  assert.equal(second.statusCode, 200);
  assert.equal(second.body.id, first.body.id);

  const list = await request(app).get("/expenses");
  assert.equal(list.statusCode, 200);
  assert.equal(list.body.length, 1);
});

test("GET /expenses supports category filter and date_desc sorting", async () => {
  await resetDataFile();

  const expenses = [
    { amount: "10.00", category: "Food", description: "Tea", date: "2026-05-01" },
    { amount: "20.00", category: "Travel", description: "Cab", date: "2026-05-03" },
    { amount: "30.00", category: "Food", description: "Dinner", date: "2026-05-02" },
  ];

  for (const [index, payload] of expenses.entries()) {
    const response = await request(app)
      .post("/expenses")
      .set("Idempotency-Key", `seed-${index}`)
      .send(payload);
    assert.equal(response.statusCode, 201);
  }

  const filteredAndSorted = await request(app).get("/expenses").query({ category: "Food", sort: "date_desc" });
  assert.equal(filteredAndSorted.statusCode, 200);
  assert.equal(filteredAndSorted.body.length, 2);
  assert.equal(filteredAndSorted.body[0].description, "Dinner");
  assert.equal(filteredAndSorted.body[1].description, "Tea");
});
