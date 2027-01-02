const test = require("node:test");
const assert = require("node:assert/strict");
const { analyzeText, extractFeatures, referenceCount } = require("../src/ai-detection");

const sample = "People often change their plans when circumstances shift. However, this does not mean that every unexpected event is harmful. In many ways, the experience may create another opportunity to learn, although the result depends on the choices people make. A useful response is to consider the available options, recognise the limits of the situation, and decide what can reasonably be done next. Ultimately, progress comes from repeated decisions rather than a single dramatic moment.";

test("loads thirty varied AI-style reference texts", () => {
  assert.equal(referenceCount, 30);
});

test("extracts a consistent set of language and structure features", () => {
  const features = extractFeatures(sample);
  assert.equal(features.length, 12);
  assert.ok(features.every(value => Number.isFinite(value) && value >= 0));
});

test("returns not enough text for short messages", () => {
  const result = analyzeText("This is a short message.");
  assert.equal(result.rate, null);
  assert.equal(result.label, "Not enough text");
});

test("returns a bounded experimental style score for longer text", () => {
  const result = analyzeText(sample.repeat(3));
  assert.equal(Number.isInteger(result.rate), true);
  assert.ok(result.rate >= 0 && result.rate <= 95);
  assert.ok(Array.isArray(result.signals));
  assert.equal(Number.isInteger(result.referenceSimilarity), true);
  assert.match(result.note, /not a calibrated probability/i);
});

test("does not treat an em dash as proof of AI authorship", () => {
  const result = analyzeText(("A person can write in many different ways — this punctuation mark is common in ordinary writing. ").repeat(10));
  assert.ok(result.rate <= 95);
  assert.match(result.note, /weak signal/i);
});
