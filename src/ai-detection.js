function tokenize(text) {
  return (String(text || "").toLowerCase().match(/[\p{L}\p{N}']+/gu) || []);
}

function analyzeText(text) {
  const source = String(text || "").trim();
  const words = tokenize(source);
  if (words.length < 20 || source.length < 100) {
    return {
      rate: null,
      label: "Not enough text",
      note: "At least 20 words and 100 characters are needed for this basic analysis.",
      signals: []
    };
  }

  const sentences = (source.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [])
    .map(sentence => tokenize(sentence).length)
    .filter(length => length > 0);
  const average = sentences.reduce((sum, length) => sum + length, 0) / Math.max(sentences.length, 1);
  const variance = sentences.reduce((sum, length) => sum + ((length - average) ** 2), 0) / Math.max(sentences.length, 1);
  const deviation = Math.sqrt(variance);
  const sentenceConsistency = sentences.length >= 3
    ? Math.max(0, 1 - deviation / Math.max(average, 1))
    : 0.25;

  const uniqueRatio = new Set(words).size / words.length;
  const repeatedPhrases = new Map();
  for (let i = 0; i <= words.length - 3; i++) {
    const phrase = words.slice(i, i + 3).join(" ");
    repeatedPhrases.set(phrase, (repeatedPhrases.get(phrase) || 0) + 1);
  }
  const repeatedCount = [...repeatedPhrases.values()].filter(count => count > 1).length;
  const repetition = Math.min(1, repeatedCount / Math.max(words.length / 12, 1));

  const transitions = [
    "furthermore", "moreover", "additionally", "in conclusion",
    "to summarize", "it is important to note", "on the other hand",
    "firstly", "secondly", "thirdly"
  ];
  const transitionCount = transitions.reduce((count, phrase) => {
    return count + (source.toLowerCase().includes(phrase) ? 1 : 0);
  }, 0);
  const transitionSignal = Math.min(1, transitionCount / 3);
  const lowVariation = Math.max(0, Math.min(1, (0.72 - uniqueRatio) / 0.42));

  const raw = 12 + sentenceConsistency * 24 + repetition * 22 +
    transitionSignal * 20 + lowVariation * 22;
  const rate = Math.round(Math.max(0, Math.min(95, raw)));

  const signals = [];
  if (sentenceConsistency > 0.55) signals.push("Similar sentence lengths");
  if (repetition > 0.25) signals.push("Repeated three-word phrases");
  if (transitionSignal > 0.25) signals.push("Frequent formal transition phrases");
  if (lowVariation > 0.45) signals.push("Low vocabulary variation");
  if (!signals.length) signals.push("No strong patterns detected by the basic heuristic");

  return {
    rate,
    label: rate >= 65 ? "Strong AI-like patterns" : rate >= 40 ? "Some AI-like patterns" : "Few AI-like patterns",
    note: "Heuristic score only. It is not a reliable probability or proof of AI authorship.",
    signals
  };
}

module.exports = { analyzeText };
