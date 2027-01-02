# John-Bot AI text detector

The detector uses a small, locally executed logistic-regression classifier trained from the English Human ChatGPT Comparison Corpus (HC3). It does not call an AI API.

## Training

Run \`node scripts/train-ai-model.js\` with Node.js 20+ and an internet connection. The script downloads the selected HC3 subsets (\`wiki_csai\` and \`reddit_eli5\`), extracts linguistic/style features, splits by question into training, validation and held-out test sets, trains a logistic-regression classifier, selects a threshold on validation data with a false-positive-rate constraint, and writes:

- \`data/ai-model.json\` — weights used by John-Bot.
- \`data/ai-training-report.json\` — sample counts and held-out evaluation metrics.

GitHub Actions runs this training workflow on the dedicated \`train/ai-detector-v2\` branch and commits the generated model. The live Discord bot only loads the small JSON weights; it does not download the dataset during startup.

## Dataset and attribution

Human ChatGPT Comparison Corpus (HC3), Guo et al. (2023): https://huggingface.co/datasets/Hello-SimpleAI/HC3
Paper: https://arxiv.org/abs/2301.07597
Dataset card license: CC BY-SA 4.0. Source-specific licenses/restrictions apply; this pipeline selects the Wikipedia-derived \`wiki_csai\` and ELI5-derived \`reddit_eli5\` subsets and records source attribution in the model metadata.

## Important limitations

- HC3 is an older, English, question-answering dataset. It does not represent every current AI model, casual chat, gaming chat, Polish writing, or heavily edited text.
- A held-out score measures performance on held-out examples from this dataset, not guaranteed real-world accuracy.
- The output is an AI-style score, not a calibrated probability and never proof that a person used AI.
- Short messages are not scored. The current minimum is 35 words and 180 characters.
- The 30 hand-written reference examples remain a secondary style reference only; exact wording is not matched.
