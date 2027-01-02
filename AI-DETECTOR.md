# John-Bot AI text detector

The detector uses three locally executed logistic-regression models:
- English messages route to a model trained on the English HC3 corpus.
- Polish messages route to a model trained on the Polish ŚMIGIEL corpus.
- Mixed or uncertain-language messages use a combined fallback model.

The bot does not call a paid AI API and does not download training datasets when it starts. Only the small JSON model weights are needed at runtime.

## Training

Run \`npm install --ignore-scripts\` followed by \`node scripts/train-ai-model.js\` with Node.js 20+ and an internet connection. The trainer:
- Uses the selected HC3 subsets (\`wiki_csai\` and \`reddit_eli5\`).
- Reads the official ŚMIGIEL train and separate test_b Parquet splits from Hugging Face using \`hyparquet\`.
- Adds Polish-aware stopword, pronoun, transition, hedge, framing, conclusion and passive-voice patterns.
- Builds separate English, Polish and combined classifiers.
- Tunes each model's threshold on validation data, targeting a false-positive rate no higher than 10% on adequately sized validation sources (at least 400 samples).
- Writes \`data/ai-model.json\` and \`data/ai-training-report.json\`, including pooled and per-source held-out metrics.

GitHub Actions trains on the dedicated \`train/ai-detector-polish-20270102\` branch and commits the resulting JSON weights. The live Discord bot only loads those weights; no training dataset or paid API is required at runtime.

## Datasets and attribution

- Human ChatGPT Comparison Corpus (HC3), Guo et al. (2023): https://huggingface.co/datasets/Hello-SimpleAI/HC3. Dataset card license: CC BY-SA 4.0; source-specific restrictions apply. The selected subsets are Wikipedia-derived \`wiki_csai\` and ELI5-derived \`reddit_eli5\`.
- ŚMIGIEL: https://huggingface.co/datasets/strebeyko/smigiel. 64,538 Polish human-written and machine-generated texts across multiple domains and eight LLM families. License: CC BY 4.0. Paper: Strebeyko, Wróblewska & Przybyła (2026), LREC 2026, DOI 10.63317/3p7ghe9pfm8v.

## Important limitations

- The Polish final test uses the separate official test_b split, which includes more unseen model/domain configurations than test_a.
- Held-out corpus results are not guaranteed real-world Discord accuracy. The test domains, model generations and message styles may differ from actual server conversations.
- Short messages are not scored. The current minimum is 35 words and 180 characters.
- Scores are not calibrated probabilities and never prove that a person used AI.
- The 30 hand-written reference examples remain a secondary style reference only; exact wording is not matched.
