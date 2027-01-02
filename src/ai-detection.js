const fs = require("node:fs");
const path = require("node:path");

const corpusPath = path.join(__dirname, "..", "data", "ai-reference-corpus.json");
const referenceTexts = JSON.parse(fs.readFileSync(corpusPath, "utf8")).map(item => item.text);

function tokenize(text) {
  return String(text || "").toLowerCase().match(/[\\p{L}\\p{N}']+/gu) || [];
}

const markerGroups = {
  transitions: ["furthermore", "moreover", "additionally", "consequently", "nevertheless", "ultimately", "in conclusion", "to summarize", "on the other hand", "as a result"],
  hedging: ["may", "might", "could", "would", "often", "generally", "typically", "potentially", "perhaps", "in some cases"],
  contrast: ["however", "although", "while", "whereas", "rather than", "not only", "at the same time", "on the other hand", "yet"],
  framing: ["one of the", "another important", "it is important to", "this does not mean", "in many ways", "the key is", "plays an important role", "ultimately depends on"],
  conclusions: ["ultimately", "in the end", "overall", "taken together", "to conclude", "as a result"]
};

function countMarkers(source, phrases) {
  const lower = source.toLowerCase();
  return phrases.reduce((total, phrase) => {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const matches = lower.match(new RegExp(`\\b${escaped}\\b`, "g"));
    return total + (matches ? matches.length : 0);
  }, 0);
}

function coefficientOfVariation(values) {
  if (values.length < 2) return 0;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  if (!mean) return 0;
  const variance = values.reduce((sum, value) => sum + ((value - mean) ** 2), 0) / values.length;
  return Math.sqrt(variance) / mean;
}

function extractFeatures(text) {
  const source = String(text || "").trim();
  const words = tokenize(source);
  const sentences = (source.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [])
    .map(sentence => tokenize(sentence).length)
    .filter(length => length > 0);
  const paragraphs = source.split(/\\n\\s*\\n/).map(part => tokenize(part).length).filter(Boolean);
  const wordCount = Math.max(words.length, 1);
  const trigrams = new Map();

  for (let i = 0; i <= words.length - 3; i++) {
    const phrase = words.slice(i, i + 3).join(" ");
    trigrams.set(phrase, (trigrams.get(phrase) || 0) + 1);
  }

  const repeatedTrigrams = [...trigrams.values()].filter(count => count > 1).reduce((sum, count) => sum + count - 1, 0);
  const uniqueRatio = new Set(words).size / wordCount;
  const perHundred = count => Math.min(1, count / wordCount * 100);

  return [
    Math.min(1, (sentences.reduce((sum, length) => sum + length, 0) / Math.max(sentences.length, 1)) / 35),
    Math.min(1, coefficientOfVariation(sentences)),
    Math.min(1, coefficientOfVariation(paragraphs)),
    perHundred(countMarkers(source, markerGroups.transitions)),
    perHundred(countMarkers(source, markerGroups.hedging)),
    perHundred(countMarkers(source, markerGroups.contrast)),
    perHundred(countMarkers(source, markerGroups.framing)),
    perHundred(countMarkers(source, markerGroups.conclusions)),
    Math.min(1, (source.match(/[—–]/g) || []).length / Math.max(wordCount / 35, 1)),
    Math.min(1, (source.match(/[;:]/g) || []).length / Math.max(wordCount / 25, 1)),
    Math.min(1, repeatedTrigrams / Math.max(wordCount / 20, 1)),
    Math.max(0, Math.min(1, (0.85 - uniqueRatio) / 0.55))
  ];
}

const referenceVectors = referenceTexts.map(extractFeatures);
const referenceProfile = referenceVectors[0].map((_, index) =>
  referenceVectors.reduce((sum, vector) => sum + vector[index], 0) / referenceVectors.length
);

function cosineSimilarity(left, right) {
  const dot = left.reduce((sum, value, index) => sum + value * right[index], 0);
  const leftNorm = Math.sqrt(left.reduce((sum, value) => sum + value * value, 0));
  const rightNorm = Math.sqrt(right.reduce((sum, value) => sum + value * value, 0));
  return leftNorm && rightNorm ? dot / (leftNorm * rightNorm) : 0;
}

function analyzeText(text) {
  const source = String(text || "").trim();
  const words = tokenize(source);
  if (words.length < 35 || source.length < 180) {
    return {
      rate: null,
      label: "Not enough text",
      note: "At least 35 words and 180 characters are needed for this experimental analysis.",
      signals: [],
      referenceSimilarity: null
    };
  }

  const features = extractFeatures(source);
  const similarity = cosineSimilarity(features, referenceProfile);
  const sentenceConsistency = 1 - Math.min(1, features[1]);
  const transitionSignal = Math.min(1, features[3] * 4);
  const styleMarkerSignal = Math.min(1, (features[4] + features[5] + features[6] + features[7]) * 2.2);
  const punctuationSignal = Math.min(1, features[8] * 0.55 + features[9] * 0.25);
  const repetitionSignal = Math.min(1, features[10] * 2);
  const vocabularySignal = features[11];

  // Similarity is about broad stylistic shape, not matching the reference wording.
  const raw = 8 + similarity * 28 + sentenceConsistency * 12 +
    transitionSignal * 12 + styleMarkerSignal * 16 +
    punctuationSignal * 5 + repetitionSignal * 9 + vocabularySignal * 10;
  const rate = Math.round(Math.max(0, Math.min(95, raw)));

  const signals = [];
  if (similarity >= 0.78) signals.push("Writing structure resembles the reference style profile");
  if (transitionSignal > 0.2) signals.push("Frequent formal transition markers");
  if (styleMarkerSignal > 0.25) signals.push("Repeated hedging, contrast, or framing patterns");
  if (features[8] > 0.12) signals.push("Frequent dash punctuation (weak signal)");
  if (features[9] > 0.15) signals.push("Frequent semicolon or colon punctuation");
  if (repetitionSignal > 0.2) signals.push("Repeated phrase structure");
  if (vocabularySignal > 0.45) signals.push("Limited vocabulary variation");
  if (!signals.length) signals.push("No strong reference-style patterns detected");

  return {
    rate,
    label: rate >= 65 ? "Strong AI-like patterns" : rate >= 40 ? "Some AI-like patterns" : "Few AI-like patterns",
    note: "Experimental style score, not a calibrated probability or proof of AI authorship. Punctuation such as an em dash is only a weak signal.",
    signals,
    referenceSimilarity: Math.round(similarity * 100)
  };
}

module.exports = { analyzeText, extractFeatures, referenceCount: referenceTexts.length };
