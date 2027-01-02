# John-Bot — Naramo Trail Logger

John-Bot is a private, user-installed Discord application for evidence capture and infraction report preparation. All user-facing commands and reports are in English.

## How the app is installed and used

- John-Bot is designed for **User Install**, not as a bot that must be added to each server.
- Once you add the app to your Discord account, its global commands can be used in servers where you have access.
- The app is visible to the authorizing user only. The owner check in the code also rejects interactions from every other Discord account.
- User-installed apps are limited to command interactions. John-Bot does not passively monitor messages or join server member lists.
- The app does not need server-specific bot permissions for this user-install workflow.

## Features

### Evidence Logger
- Right-click a message and choose **Apps → Save Evidence**.
- Saves message metadata, a discord.js-serialized message object (not the exact raw HTTP payload), embeds where available, message/channel/author IDs, timestamp, message link, and attachment metadata.
- Downloads original attachments immediately and stores them separately.
- Writes a SHA-256 integrity manifest for the saved message JSON and original attachments. Hashes can reveal later file changes; they do not independently prove message authenticity.
- Generates one evidence-card SVG representation for the message. It is not a real Discord screenshot; separate image/video previews per attachment are not implemented yet.
- Sends one dark embed and one `evidence-<ID>.txt` transcript to the owner's DMs. The TXT contains message context, metadata, serialized JSON, attachment links, and SHA-256 hashes; binary attachments remain in persistent storage and are not embedded in TXT. If DMs are unavailable, the same single TXT is returned in the private interaction response.

### Infraction Logger
- Right-click a message and choose **Apps → Create Infraction Log**.
- Captures the evidence first, then displays a private button to open the report form.
- The form asks for target user ID, infraction level, punishment issued, and reason.
- Produces one combined TXT containing the infraction report and full evidence transcript, then sends it to the owner's DMs. If DMs are unavailable, it is returned in the private interaction response. The app does not automatically punish users.
- Does not automatically punish users or infer points from LI/MI/HI/SI. Staff must review the classification and punishment.

### Private retrieval
- `/mylogs` lists your latest saved evidence records privately.
- `/getlog evidence_id:<ID>` sends one TXT transcript for a saved record to your DMs, with a private interaction fallback if DMs are unavailable.
- Users can only retrieve records they personally saved.

## Requirements

- Node.js 20+
- A Discord application and bot token
- User Install enabled for the application in the Discord Developer Portal
- A persistent storage directory for the evidence and SQLite database

## Discord Developer Portal setup

1. Open your application in the Discord Developer Portal and go to **Installation**.
2. Under **Installation Contexts**, enable **User Install**. Guild Install is not needed for this private user-installed setup.
3. Under **Default Install Settings → User Install**, select the `applications.commands` scope.
4. Do not add the `bot` scope for User Install. The app should be added to your account using **Add to my apps**.
5. Save the settings. The app can then be authorized to your Discord account rather than added to each server.

## Runtime setup

1. Copy `.env.example` to `.env` and fill in `DISCORD_TOKEN` and `CLIENT_ID`.
2. Run `npm install`.
3. Run `npm start`. The `prestart` script automatically registers the global User Install commands before the bot starts. On FadeHost, use `npm start` as the startup command.

Commands are registered globally and explicitly use `USER_INSTALL` with the `GUILD` and `PRIVATE_CHANNEL` interaction contexts. Do not set a `GUILD_ID`; guild-scoped commands are not used in this setup.

## Environment variables

- `DISCORD_TOKEN` — Discord bot token used by the app's runtime connection
- `CLIENT_ID` — Discord application ID
- `EVIDENCE_DIR` — evidence file directory (default: `/data/evidence`)
- `DATABASE_PATH` — SQLite database path (default: `/data/john-bot.sqlite`)

## Storage and deployment

Use a persistent disk/volume for `data/`. Back up both the SQLite database and evidence directory. Evidence may be lost if the host replaces the container without persistent storage.

Never commit `.env`, the database, or evidence files.

## Important limitations

The app can only save data Discord exposes in the message context-menu interaction. Discord provides the message content for the message on which a message context-menu command is invoked, so the Message Content privileged intent is not required for that specific capture flow. John-Bot cannot passively scan channels, recover deleted messages, hidden content, or unavailable attachment data. Large files or unavailable attachment URLs can still prevent a successful capture. Generated evidence cards are representations, not authentic Discord screenshots.

## Current status

The user-install command registration, private interaction-response fallback, and DM delivery flow are implemented. The global commands are registered automatically by `npm start` through the `prestart` script. The Discord Developer Portal must have User Install enabled, and the deployed app still needs a live end-to-end test with the owner's user-installed account.

## Access control and security

- John-Bot is owner-only. The owner Discord user ID is hard-coded in `src/index.js`; every interaction is rejected unless the caller matches it.
- The owner check covers slash commands, message context menus, buttons, and modal submissions. It is enforced in the interaction handler, not just hidden in Discord command visibility.
- Keep `.env`, the database, and evidence directory off GitHub. `.gitignore` excludes these paths.
- Hard-coding the owner ID does not make the source impossible to edit: repository administrators or anyone with deployed-file access can still change the code.
- Evidence is not encrypted at rest yet. This owner gate does not replace host-level firewall, disk protection, and persistent backups.
