# John-Bot AI text detector

The detector uses a small, locally executed logistic-regression classifier trained on English HC3 data and the Polish ŚMIGIEL corpus. It does not call an AI API and does not download datasets when the Discord bot starts.

## Training

Run \`node scripts/train-ai-model.js\` with Node.js 20+ and an internet connection. The trainer:
- Downloads the selected HC3 subsets (\`wiki_csai\` and \`reddit_eli5\`).
- Retrieves ŚMIGIEL's official train and separate test_b splits through the Hugging Face dataset viewer API; creates validation as a deterministic 10% holdout from train so test_a/test_b overlap cannot contaminate the final test.
- Adds Polish-aware stopword, pronoun, transition, hedge, framing, conclusion and passive-voice patterns.
- Uses the dataset's existing split boundaries, trains logistic regression, and chooses a shared threshold only when each validation source has a false-positive rate at or below 10%.
- Writes \`data/ai-model.json\` and \`data/ai-training-report.json\`, including pooled and per-source metrics.

GitHub Actions runs training on the dedicated \`train/ai-detector-polish-20270102\` branch and commits the resulting small JSON weights. The live Discord bot only loads those weights; no training dataset or paid API is required at runtime.

## Datasets and attribution

- Human ChatGPT Comparison Corpus (HC3), Guo et al. (2023): https://huggingface.co/datasets/Hello-SimpleAI/HC3. Dataset card license: CC BY-SA 4.0; source-specific restrictions apply. The selected subsets are Wikipedia-derived \`wiki_csai\` and ELI5-derived \`reddit_eli5\`.
- ŚMIGIEL: https://huggingface.co/datasets/strebeyko/smigiel. 64,538 Polish human-written and machine-generated texts across multiple domains and eight LLM families. License: CC BY 4.0. Paper: Strebeyko, Wróblewska & Przybyła (2026), LREC 2026, DOI 10.63317/3p7ghe9pfm8v.

## Important limitations

- The Polish corpus substantially improves language relevance but does not represent every Discord style, gaming slang, short message, new generator, or edited human/AI hybrid.
- Pooled and per-source held-out results describe those datasets only; they are not guaranteed real-world Discord accuracy.
- The output is an AI-style score, not a calibrated probability and never proof that a person used AI.
- Short messages are not scored. The current minimum is 35 words and 180 characters.
- The 30 hand-written reference examples remain a secondary style reference only; exact wording is not matched.
