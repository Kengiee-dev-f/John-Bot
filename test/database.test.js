const test = require("node:test");
const assert = require("node:assert/strict");
const Database = require("better-sqlite3");

test("better-sqlite3 native module opens an in-memory database", () => {
  const db = new Database(":memory:");
  try {
    db.exec("CREATE TABLE smoke_test (value INTEGER NOT NULL)");
    db.prepare("INSERT INTO smoke_test (value) VALUES (?)").run(42);
    assert.equal(db.prepare("SELECT value FROM smoke_test").get().value, 42);
  } finally {
    db.close();
  }
});
