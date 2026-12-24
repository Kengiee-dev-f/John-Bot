# John-Bot

Discord community management bot with a support ticket system, Anti-Nuke, Anti-Spam and automatic welcome messages.

## Requirements
- Node.js 22+
- Discord bot with Manage Channels, Manage Roles, Manage Messages, View Channels, Send Messages, Read Message History, Attach Files and Embed Links permissions.
- Enable the Message Content intent in the Discord Developer Portal for complete ticket transcripts.
- The bot needs View Audit Log, Kick Members and Ban Members for Anti-Nuke; it also needs Kick Members for Anti-Spam.

## Setup
1. Run `npm install`.
2. Copy `.env.example` to `.env` and fill in the values.
3. Invite the bot with the `bot` and `applications.commands` scopes and the permissions above.
4. Register commands using `npm run register-commands`.
5. Start using `npm start`.

FadeHost: use Node.js 22, install command `npm install`, startup command `npm start`, and add environment values in the host panel. Store the bot token only as `DISCORD_TOKEN`; never commit it.

## Environment
- `DISCORD_TOKEN`, `CLIENT_ID`, `GUILD_ID`: required bot/application/server values.
- `TICKET_CATEGORY_ID`, `TICKET_LOG_CHANNEL_ID`, `TICKET_TRANSCRIPT_CHANNEL_ID`: ticket configuration.
- `TICKET_MODERATOR_ROLE_IDS`: comma-separated support team role IDs.
- `PANEL_ALLOWED_CHANNEL_ID`: optional channel restriction for `/panelset`.
- Anti-Nuke alert channel defaults to `1583967466621501490`.
- Anti-Nuke applies both quarantine roles `1584221211037016224` and `1584647053957533747`; configure both roles to deny access to sensitive channels and dangerous permissions. No FadeHost variables are needed for these IDs.
- `ANTI_NUKE_ALLOWLIST_IDS`: optional comma-separated trusted user IDs.
- `ANTI_SPAM_INVITE_URL`: invitation sent by DM to human members kicked for cross-channel spam.

## Logging system
- Message edits and deletions are logged to `1583967440797180015`, including the message author, channel, timestamp, editor/deleter where Discord exposes that information, and old/new message content.
- Server configuration audit events (channels, roles, server settings, invites, webhooks, emojis, stickers, threads, scheduled events, integrations and similar changes) are logged to `1583967409184968795`.
- Member role additions and removals are logged separately to `1583967466621501490`.
- The bot needs View Audit Log to identify moderators responsible for deletions and member role changes. Discord does not expose a reliable editor identity for message edits; the message author is shown as the editor because only its author can edit it.

## Welcome system
- Automatically welcomes new human members in channel `1583963125290504192` (`arrivals`).
- Sends a short welcome message with verification (`1583963249152630814`), rules (`1583963202612502609`) and support (`1584266372588769443`) channel links.
- Generates a personalized PNG welcome image with the new member's display name and avatar using `@napi-rs/canvas`.
- Requires View Channel, Send Messages, Embed Links and Attach Files permissions in the arrivals channel.

## Ticket features
- `/panelset` publishes the support ticket panel.
- Categories: Discord Issues, Game Issues, Moderation Appeals, Business Inquiries and Other.
- Private channels, description modal (up to 1,000 characters), and one open ticket per user.
- 30-minute cooldown after cancellation.
- Moderator claim, unclaim, transfer, close, reopen and delete controls.
- HTML transcripts are sent to the author by DM and to the configured transcript channel.
- SQLite persistence for ticket state and cooldowns.

## Trusted users\n- Administrators can use `/trusted add user_id:<ID>` to exempt a user from Anti-Nuke and Anti-Spam.\n- `/trusted remove user_id:<ID>` revokes the exemption; `/trusted list` displays the current list.\n- Entries are stored in SQLite per server and survive restarts. Trusted users are not exempt from ordinary moderation commands or logging.\n\n## Anti-Nuke features
- Monitors repeated server-structure and configuration changes: channel create/update/delete, channel permission overwrites, role create/update/delete, invites, webhooks, emojis, stickers, bulk message deletion, threads, stages, scheduled events, integrations, AutoMod rules, onboarding settings, soundboard sounds and application-command permissions.
- Thresholds are evaluated per executor over a rolling 10-second window.
- On the first threshold breach, the bot DMs a rejoin invitation to human members and kicks the offender. If the same account rejoins and triggers Anti-Nuke again, the bot bans that account. The strike count is stored in SQLite and survives restarts.
- Server owner, IDs in `ANTI_NUKE_ALLOWLIST_IDS`, and members holding roles in `ANTI_NUKE_PROTECTED_ROLE_IDS` are exempt. The default protected roles are `1584215825793941524` and `1584218321971052666`.
- Member-targeting actions (bans, kicks, member updates, member role assignments and bot additions) are intentionally not monitored by this Anti-Nuke module.
- A short incident lock prevents multiple audit-log events from one attack from counting as separate offenses. Existing quarantine records and `/unquarantine` remain available for any older quarantines.

## Anti-Spam features
- Detects the same text message sent by one account in 10 different channels within a rolling 10-second window.
- Counts distinct channels, not repeated messages in one channel.
- Kicks the sender after the threshold is reached. Human members receive a DM explaining the action and containing the rejoin invitation before the kick; bot accounts are kicked without a DM.
- Requires the Kick Members permission and a bot role high enough to kick the targeted account.

## Moderation commands
- `/clean amount` — deletes 1-100 messages from the current channel. Requires the Discord **Manage Messages** permission. Messages older than 14 days are deleted individually because Discord does not allow bulk deletion of older messages.
- `/ban user reason`, `/kick user reason`, and `/timeout user duration reason` — member moderation actions.
- `/warn user reason`, `/warnings user`, and `/unwarn id` — persistent warning records stored in SQLite.
- `/lock` and `/unlock` — deny or clear the @everyone Send Messages channel overwrite.
- These moderation commands are restricted to members with Administrator or either configured role: `1584215825793941524` (all tickets) and `1584218632093827102` (Discord Issues tickets). The commands are checked in the bot, not by Discord's built-in permission gate.
- The bot needs Ban Members, Kick Members, Moderate Members, Manage Channels and View Channel permissions for the respective actions. Its highest role must be above members it moderates.
- `/timeout` duration is entered in minutes, up to 28 days. `/warnings` shows up to the 20 most recent warnings. Moderation actions are logged to the configured ticket log channel.

## Military rank commands
- `/milrankup member:<member>` promotes a member by exactly one rank; `/milrankdown member:<member>` demotes them by exactly one rank.
- The hierarchy is General, Lieu. General, Major General, Brigadier General, Colonel, Lieu. Colonel, Major, Capitan, First Lieu., Second Lieu, Chieff Warriant Officer, Warriant Officer, Sergant Major, First Sergant, Master Sergant, Staff Sergant, Sergant, Corporal, Lance Corporal, Private Frist Class, Private and Recruit.
- The commands are restricted to members holding at least one of these roles: `1584219715889537185`, `1584215825793941524`, `1584218976030953502`, `1584220158673813715`, `1584220194866331759`, `1584220231272894644` or `1584220265565659308`. Recruit and other roles not on this allowlist cannot execute them.
- A member must have exactly one role from the military rank hierarchy. The bot refuses to change a member with no military rank or multiple military rank roles.
- General is the highest rank and Recruit is the lowest; the bot will not promote above General or demote below Recruit.
- Executor cooldowns are shared between both commands and persist through restarts. If the executor has multiple applicable roles, the shortest cooldown applies. Roles `1584218632093827102`, `1584215825793941524` and `1584218321971052666` bypass the cooldown. The configured cooldowns are 30 minutes by default, 1 hour, 3 hours, 5 hours, 10 hours and 1 day for the role IDs specified in `src/military-ranks.js`.
- Successful changes are logged to the configured ticket log channel. The bot needs Manage Roles, and its highest role must be above all 22 military rank roles.

## SSU and BSSU
- `/ssu` and `/bssu` toggle the corresponding session: first use posts the startup announcement; the next use ends it by replying to the original announcement and disabling its Co-Host button.
- The announcement identifies the command user as Server Startup Host and starts with Co-Host set to N/A.
- Only members with role `1584623286376075294` can claim the Co-Host button. The first valid claimant is saved and displayed in the original message.
- `/ssu` mentions role `1584221381636391133`; `/bssu` mentions role `1584219340029563012`.
- Active session and Co-Host state are persisted in SQLite.

## Faction and notification roles
- Administrators with Manage Server can run `/reactionroleset` to publish both role panels in channel `1583963471186497546`.
- The faction panel presents the approved Great War introduction and a warning that faction selection is locked for 15 days.
- Germany Side grants roles `1584220886817439794` and `1584221068917350611`; French Side grants roles `1584220886817439794` and `1584221100399788235`.
- The selected faction and lock expiry are stored in SQLite, so the 15-day lock survives bot restarts. After the lock expires, a member may choose the other side.
- The notification panel has toggle buttons for Announcements (`1584221273104326746`), Development (`1584221314271412345`), Tryouts (`1584221345464590336`), SSU (`1584221381636391133`), Polls (`1584221413273903154`) and Random Stuff (`1584221447004487791`). Clicking again removes the selected notification role.
- Role button clicks have a 10-second per-member cooldown. Discord button styles have fixed platform colors, so they cannot exactly reproduce both national flags.

## Important setup notes
- Enable the `Server Members Intent` and `Guild Moderation` intent where applicable in the Discord Developer Portal; the bot also needs View Audit Log and Manage Roles.
- Give the bot Kick Members and Ban Members permissions, and place its highest role above the members it must kick or ban.
- Test on a private test server before enabling on a production server. Audit-log delivery can be delayed, and no Anti-Nuke system can guarantee prevention of every destructive action.


## Idiot Sandwich counter
- Tracks messages from Discord user `1267791371427643444` only.
- Counts each occurrence of either `idiot sandwich` or `idiotic sandwich`, case-insensitively.
- Posts the celebratory `CONGRATULATIONS NEW RECORD` message with the running total in the channel where the phrase was used.
- The total is stored in SQLite and survives bot restarts.


## Server backups
- The bot owner only can run `/server save`.
- `/server restore backup_id` restores the saved roles, channels, categories, permissions, and supported server settings. It does not delete the backup or remove extra roles/channels currently on the server. Deleted roles/channels are recreated with new Discord IDs, so integrations or external references to old IDs may need manual updates. Messages and chat history are not restored.
- Saves server roles (excluding managed integration/bot roles), categories, channels, channel settings, role permissions, channel permission overwrites, and selected guild settings.
- Backups are stored as JSON snapshots in the SQLite database under `data/john-bot.sqlite`; the hosting provider must preserve this file between deployments.
- Messages, chat history, and member role assignments are not included.
- For a one-time restore without using a Discord slash command, set `SERVER_BACKUP_RESTORE_ID` to the backup ID in the hosting environment and restart/redeploy the bot. On startup, the bot restores that backup for its matching server and records successful completion in SQLite so later restarts do not repeat it. Remove the environment variable after the restore has completed.
- Discord-managed roles and some platform-controlled settings cannot be recreated through the bot API.
