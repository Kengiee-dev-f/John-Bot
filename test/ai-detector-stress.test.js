const test = require("node:test");
const assert = require("node:assert/strict");
const { analyzeText, extractFeatures, referenceCount, featureCount, modelLoaded } = require("../src/ai-detection");

const BASE = [
  "I got home late yesterday because the bus was delayed again. I was annoyed at first, but then I called my friend and we decided to meet later.",
  "The report examines several possible explanations for the observed result. However, the available evidence does not establish a single cause, and further testing is required.",
  "yo this happened again lol i restarted it twice and it still keeps doing the same thing. not sure what changed tbh",
  "A useful analysis should distinguish between the available evidence and the assumptions used to interpret it. The conclusion may change when additional information becomes available."
].join(" ");

function longText(seed, repetitions = 4) {
  return (seed + " ").repeat(repetitions).trim();
}

function assertValidAnalysis(text) {
  const result = analyzeText(text);
  if (result.rate === null) {
    assert.ok(["Not enough text", "Polish text — skipped", "Not confidently English — skipped"].includes(result.label));
    assert.equal(result.referenceSimilarity, null);
    assert.ok(Array.isArray(result.signals));
    assert.ok(result.language === "Polish" || result.language === "unknown" || result.language === "English" || result.language === undefined);
    return result;
  }
  assert.ok(Number.isInteger(result.rate));
  assert.ok(result.rate >= 0 && result.rate <= 100);
  assert.ok(Number.isInteger(result.referenceSimilarity));
  assert.ok(result.referenceSimilarity >= 0 && result.referenceSimilarity <= 100);
  assert.ok(Array.isArray(result.signals));
  assert.ok(result.signals.length <= 5);
  assert.equal(typeof result.modelTrained, "boolean");
  assert.match(result.note, /not proof of AI authorship/i);
  return result;
}

test("trained model is present and compatible with the feature vector", () => {
  assert.equal(modelLoaded, true);
  assert.equal(featureCount, 28);
  assert.equal(referenceCount, 30);
});

test("only English routes use the trained model; Polish is skipped", () => {
  const english = analyzeText(longText("The report examines several possible explanations for the observed result. However, the available evidence does not establish a single cause, and further testing is required.", 5));
  const polish = analyzeText(longText("Nie wiem, czy to ma sens, ale wczoraj próbowałem inaczej rozwiązać ten problem. Warto sprawdzić, co się stało, ponieważ wynik może zależeć od kontekstu.", 5));
  assert.equal(english.modelTrained, true);
  assert.equal(english.language, "English");
  assert.equal(english.modelDataset, "Human ChatGPT Comparison Corpus (HC3)");
  assert.ok(english.modelMetrics.heldOutTest.samples >= 3000);
  assert.ok(english.modelMetrics.heldOutTest.accuracy > 0.8);
  assert.equal(polish.rate, null);
  assert.equal(polish.language, "Polish");
  assert.match(polish.note, /left unchanged and excluded/i);
});
