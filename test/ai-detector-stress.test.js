const test = require("node:test");
const assert = require("node:assert/strict");
const { analyzeText, extractFeatures, referenceCount, featureCount, modelLoaded } = require("../src/ai-detection");

const BASE = [
  "I got home late yesterday because the bus was delayed again. I was annoyed at first, but then I called my friend and we decided to meet later.",
  "The report examines several possible explanations for the observed result. However, the available evidence does not establish a single cause, and further testing is required.",
  "Nie wiem, czy to ma sens, ale wczoraj próbowałem inaczej rozwiązać ten problem. Najpierw nie działało, potem zmieniłem kilka rzeczy i w końcu udało się znaleźć przyczynę.",
  "yo this happened again lol i restarted it twice and it still keeps doing the same thing. not sure what changed tbh",
  "A useful analysis should distinguish between the available evidence and the assumptions used to interpret it. The conclusion may change when additional information becomes available."
].join(" ");

function longText(seed, repetitions = 4) {
  return (seed + " ").repeat(repetitions).trim();
}

function assertValidAnalysis(text) {
  const result = analyzeText(text);
  if (result.rate === null) {
    assert.equal(result.label, "Not enough text");
    assert.equal(result.referenceSimilarity, null);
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

test("English and Polish routes use separately evaluated models", () => {
  const english = analyzeText(longText("The report examines several possible explanations for the observed result. However, the available evidence does not establish a single cause, and further testing is required.", 5));
  const polish = analyzeText(longText("Nie wiem, czy to ma sens, ale wczoraj próbowałem inaczej rozwiązać ten problem. Warto sprawdzić, co się stało, ponieważ wynik może zależeć od kontekstu.", 5));
  assert.equal(english.modelTrained, true);
  assert.equal(english.modelLanguage, "English");
  assert.equal(english.modelDataset, "English HC3 classifier");
  assert.ok(english.modelMetrics.heldOutTest.samples >= 3000);
  assert.ok(english.modelMetrics.heldOutTest.accuracy > 0.8);
  assert.ok(english.modelMetrics.heldOutTestBySource["HC3/reddit_eli5"]);
  assert.equal(polish.modelTrained, true);
  assert.equal(polish.modelLanguage, "Polish");
  assert.equal(polish.modelDataset, "Polish ŚMIGIEL classifier");
  assert.ok(polish.modelMetrics.heldOutTest.samples >= 2000);
  assert.ok(polish.modelMetrics.heldOutTest.accuracy > 0.65);
  assert.ok(polish.modelMetrics.heldOutTestBySource["SMIGIEL/Polish"]);
  assert.match(english.note, /not proof/i);
  assert.match(polish.note, /not proof/i);
});

test("empty, null, undefined and non-string values never crash", () => {
  for (const value of ["", null, undefined, 0, false, {}, [], ["hello"]]) {
    assert.doesNotThrow(() => analyzeText(value));
    const features = extractFeatures(value);
    assert.equal(features.length, featureCount);
    assert.ok(features.every(Number.isFinite));
  }
});

test("short messages are consistently rejected", () => {
  const cases = ["one two three four five six seven eight nine ten", "This message has thirty four words", "a".repeat(500)];
  for (const value of cases) {
    const result = analyzeText(value);
    assert.equal(result.rate, null);
    assert.equal(result.label, "Not enough text");
  }
});

test("exactly 35 sufficiently long words can be analyzed", () => {
  const value = Array.from({ length: 35 }, (_, i) => "wordnumber" + String(i).padStart(3, "0")).join(" ");
  assert.equal(value.split(/\s+/).length, 35);
  const result = analyzeText(value);
  assert.notEqual(result.rate, null);
  assert.ok(result.rate >= 0 && result.rate <= 100);
});

test("feature extraction and analysis are deterministic", () => {
  const input = longText(BASE, 5);
  assert.deepEqual(extractFeatures(input), extractFeatures(input));
  assert.deepEqual(analyzeText(input), analyzeText(input));
});

test("Polish diacritics, mixed languages and non-Latin scripts remain finite", () => {
  const inputs = [
    "Zażółć gęślą jaźń. Pchnąć w tę łódź jeża lub ośm skrzyń fig.",
    "This is English, a potem trochę polskiego, avec un peu de français.",
    "这是一个用于测试文本分析的句子。我们检查字符处理是否稳定。",
    "これは日本語の文章です。文字の分割と特徴抽出を確認します。",
    "Привет, это проверка русского текста и обработки Unicode."
  ];
  for (const input of inputs) {
    const features = extractFeatures(input);
    assert.equal(features.length, featureCount);
    assert.ok(features.every(Number.isFinite));
  }
});

test("emoji, symbols, markdown, URLs and code-like strings do not crash analysis", () => {
  const input = longText("🔥 😭 😂 <@123456789> **bold** \`const x = 1;\` https://example.com/path?a=1&b=2 | > quote # heading @everyone", 8);
  assert.doesNotThrow(() => assertValidAnalysis(input));
  assert.ok(extractFeatures(input).every(Number.isFinite));
});

test("very long input returns a bounded result", () => {
  const input = longText(BASE, 2500);
  assert.ok(input.length > 100000);
  assert.notEqual(assertValidAnalysis(input).rate, null);
});

test("repeated words and n-grams are measured without invalid numbers", () => {
  const input = longText("the same phrase appears again and again the same phrase appears again and again", 20);
  const features = extractFeatures(input);
  assert.ok(features.every(Number.isFinite));
  assert.ok(features[24] > 0);
  assertValidAnalysis(input);
});

test("punctuation-heavy text remains bounded", () => {
  const input = longText("Wait!!! Really??? Yes; maybe: no — perhaps (we should check) ...", 12);
  assertValidAnalysis(input);
  assert.ok(extractFeatures(input).every(Number.isFinite));
});

test("paragraph and sentence boundary variants remain valid", () => {
  const source = longText(BASE, 4);
  const variants = [
    source,
    source.replace(/\. /g, ".\n\n"),
    source.replace(/ /g, "\n"),
    source.replace(/ /g, "   ")
  ];
  for (const input of variants) assertValidAnalysis(input);
});

test("whitespace-only and control-character inputs do not crash", () => {
  for (const input of [" ".repeat(1000), "\n\t\r".repeat(1000), "\u0000\u0001\u0002".repeat(1000)]) {
    assert.doesNotThrow(() => analyzeText(input));
    assert.ok(extractFeatures(input).every(Number.isFinite));
  }
});

test("feature vector always has exactly 28 finite numeric values", () => {
  const variants = [BASE, BASE.toUpperCase(), BASE.toLowerCase(), BASE.replace(/[aeiou]/gi, ""), BASE.replace(/ /g, "  "), BASE + " 123 456 7.89"];
  for (const input of variants) {
    const features = extractFeatures(input);
    assert.equal(features.length, 28);
    assert.ok(features.every(value => typeof value === "number" && Number.isFinite(value)));
  }
});

test("detector returns at most five explanatory signals", () => {
  for (const input of [BASE, BASE.toUpperCase(), BASE.toLowerCase(), longText(BASE, 10)]) {
    const result = assertValidAnalysis(input);
    if (result.rate !== null) assert.ok(result.signals.length <= 5);
  }
});

test("deterministic fuzz sweep of 2,000 generated inputs", () => {
  let state = 0x5eed1234;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  const atoms = ["hello", "however", "because", "maybe", "therefore", "lol", "idk", "nie", "wiem", "że", "działa", "problem", "123", "42.5", "—", "!", "?", ":", ";", "🙂", "東京", "the", "and", "but", "I", "we", "you", "they", "could", "perhaps", "for example"];
  for (let sample = 0; sample < 2000; sample++) {
    const count = 5 + Math.floor(random() * 180);
    const words = [];
    for (let i = 0; i < count; i++) words.push(atoms[Math.floor(random() * atoms.length)]);
    const input = words.join(random() < 0.15 ? "\n" : " ");
    const features = extractFeatures(input);
    assert.equal(features.length, featureCount, "feature count at fuzz sample " + sample);
    assert.ok(features.every(Number.isFinite), "finite features at fuzz sample " + sample);
    const result = analyzeText(input);
    if (result.rate !== null) {
      assert.ok(Number.isInteger(result.rate) && result.rate >= 0 && result.rate <= 100);
      assert.ok(Number.isInteger(result.referenceSimilarity));
    } else assert.equal(result.label, "Not enough text");
  }
});

test("unusual token boundaries remain valid", () => {
  const input = longText("can't won't I'm we're you've co-operate mother-in-law O’Reilly l’été naïve Ελληνικά עברית العربية", 8);
  assert.ok(extractFeatures(input).every(Number.isFinite));
  assertValidAnalysis(input);
});

test("model score is stable across repeated calls", () => {
  const input = longText(BASE, 8);
  const scores = Array.from({ length: 25 }, () => analyzeText(input).rate);
  assert.ok(scores.every(score => score === scores[0]));
});

test("100 naturalistic variations produce valid bounded results", async t => {
  for (let i = 0; i < 100; i++) {
    await t.test("naturalistic variation " + (i + 1), () => {
      const prefix = BASE.split(" ").slice(i % 20, (i % 20) + 25).join(" ");
      const suffix = ["I guess that is fine.", "Although it could be different.", "No idea what happened next lol.", "Warto sprawdzić to jeszcze raz.", "The result depends on the context."][i % 5];
      assertValidAnalysis(longText(prefix + " " + suffix, 5));
    });
  }
});
