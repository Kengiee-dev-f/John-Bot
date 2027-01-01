# John-Bot — Naramo Trail Logger

John-Bot is a Discord moderation-assistance bot. All user-facing commands and reports are in English.

## Features

### Evidence Logger
- Right-click a message and choose **Apps → Save Evidence**.
- Saves message metadata, a discord.js-serialized message object (not the exact raw HTTP payload), embeds where available, message/channel/author IDs, timestamp, message link, and attachment metadata.
- Downloads original attachments immediately and stores them separately.
- Writes a SHA-256 integrity manifest for the saved message JSON and original attachments. Hashes can reveal later file changes; they do not independently prove message authenticity.
- Generates one evidence-card SVG representation for the message. It is not a real Discord screenshot; separate image/video previews per attachment are not implemented yet.
- DMs the saved record to the person who requested it.

### Infraction Logger
- Right-click a message and choose **Apps → Create Infraction Log**.
- Captures the evidence first, then sends a private DM with a button to open the report form.
- The form asks for target user ID, infraction level, punishment issued, and reason.
- Produces a ready-to-review report with the evidence files.
- Does not automatically punish users or infer points from LI/MI/HI/SI. Staff must review the classification and punishment.

### Private retrieval
- `/mylogs` lists your latest saved evidence records.
- `/getlog evidence_id:<ID>` sends one of your saved records to your DMs.
- Users can only retrieve records they personally saved.

## Requirements

- Node.js 20+
- A Discord application and bot token
- The bot installed in each server where it should collect evidence
- The bot needs permission to view the relevant channel and access the selected message/attachments
- The user must allow DMs from the bot for private delivery

## Setup

1. Copy `.env.example` to `.env` and fill in the values.
2. Run `npm install`.
3. Run `npm run register` to register the commands.
4. Run `npm start`.

Set `GUILD_ID` for guild-only command registration while testing. Leave it blank for global commands.

## Environment variables

- `DISCORD_TOKEN` — bot token
- `OWNER_USER_ID` — the only Discord user ID allowed to use any bot command, context menu, button, or modal; startup fails if missing or invalid
- `CLIENT_ID` — Discord application ID
- `GUILD_ID` — optional test server ID
- `EVIDENCE_DIR` — evidence file directory (default: `./data/evidence`)
- `DATABASE_PATH` — SQLite database path (default: `./data/john-bot.sqlite`)

## Storage and deployment

Use a persistent disk/volume for `data/`. Back up both the SQLite database and evidence directory. Evidence may be lost if the host replaces the container without persistent storage.

Never commit `.env`, the database, or evidence files.

## Important limitations

The bot can only save data Discord exposes to the application. It cannot recover deleted messages, hidden content, or unavailable attachment data. Large files or restrictive DM settings may prevent delivery even when local evidence storage succeeded. Generated evidence cards are representations, not authentic Discord screenshots.

## Current status

Initial implementation is committed to GitHub. It has not yet been deployed or tested against a live Discord application. Command registration and runtime configuration are still required.


## Access control and security

- John-Bot is owner-only. Set `OWNER_USER_ID` to the owner's Discord user ID in the host environment; all interactions are rejected unless the caller matches it.
- The owner check covers slash commands, message context menus, buttons, and modal submissions. It is enforced in the interaction handler, not just hidden in Discord command visibility.
- Keep `.env`, the database, and evidence directory off GitHub. `.gitignore` excludes these paths.
- This owner gate restricts bot access; it does not encrypt data at rest or replace host-level firewall, disk protection, and persistent backups. Configure those on the hosting provider before storing sensitive evidence.
