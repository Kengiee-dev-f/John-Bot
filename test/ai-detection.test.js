const test = require("node:test");
const assert = require("node:assert/strict");
const { analyzeText } = require("../src/ai-detection");

test("returns not enough text for short messages", () => {
  const result = analyzeText("This is a short message.");
  assert.equal(result.rate, null);
  assert.equal(result.label, "Not enough text");
});

test("returns a bounded heuristic score for longer text", () => {
  const result = analyzeText(("Furthermore, it is important to note that this example uses a consistent structure. " +
    "Moreover, it is important to note that the same structure appears again. ").repeat(3));
  assert.equal(Number.isInteger(result.rate), true);
  assert.ok(result.rate >= 0 && result.rate <= 95);
  assert.ok(Array.isArray(result.signals));
  assert.match(result.note, /not a reliable probability/i);
});
