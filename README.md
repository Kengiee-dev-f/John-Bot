# John-Bot — Naramo Trail Logger

A Discord moderation-assistance bot with two private workflows:

- **Evidence Logger** — save a selected message, its available metadata, and original attachments.
- **Infraction Logger** — prepare a moderation report for staff review. The bot never issues punishments automatically.

## Requirements

- Node.js 20+
- A Discord application and bot token
- Message Context Menu commands enabled for the application
- The bot installed in each server where it should collect evidence
- The bot needs access to the selected message and permission to send DMs to the user saving it

## Setup

1. Copy `.env.example` to `.env` and fill in the values.
2. Run `npm install`.
3. Run `npm run register` to register the message context-menu commands.
4. Run `npm start`.

For guild-only testing, set `GUILD_ID`. Leave it blank to register global commands.

## Storage

Evidence metadata is stored in SQLite. Original attachments are downloaded immediately into `EVIDENCE_DIR`, because Discord CDN URLs may expire. Back up both the SQLite database and evidence directory.

The bot records the message data exposed by Discord; it cannot recover deleted content, hidden data, or information the bot/API is not allowed to access. Generated evidence cards are representations, not authentic Discord screenshots.

## Deployment

Use a persistent disk/volume for `data/`. Without persistent storage, evidence may be lost when the host rebuilds or replaces the container. Never commit `.env` or the database/evidence directory.

## Current status

Initial project scaffold. Evidence capture and report workflows are being implemented incrementally.
