# John-Bot

Discord community management bot. The first module is the support ticket system.

## Requirements
- Node.js 22+
- Discord bot with Manage Channels, View Channels, Send Messages, Read Message History, Attach Files and Embed Links permissions.
- Enable the Message Content intent in the Discord Developer Portal for complete message transcripts.

## Setup
1. Run `npm install`.
2. Copy `.env.example` to `.env` and fill in the values.
3. Invite the bot with the `bot` and `applications.commands` scopes and the permissions above.
4. Register the command using `npm run register-commands`.
5. Start using `npm start`.

FadeHost: use Node.js 22, install command `npm install`, startup command `npm start`, and add the environment values in the host panel. Never commit your real `.env` or bot token.

## Environment
- `DISCORD_TOKEN`, `CLIENT_ID`, `GUILD_ID`: required bot/application/server values.
- `TICKET_CATEGORY_ID`: optional parent category for new ticket channels.
- `TICKET_LOG_CHANNEL_ID`: optional action-log channel.
- `TICKET_TRANSCRIPT_CHANNEL_ID`: channel where HTML transcripts are sent.
- `TICKET_MODERATOR_ROLE_IDS`: comma-separated moderator role IDs.
- `PANEL_ALLOWED_CHANNEL_ID`: optional channel restriction for `/panelset`.

## Ticket features
- `/panelset` publishes the support panel.
- Categories: Discord Issues, Game Issues, Moderation Action Appeals, Business Inquiries.
- Private channels, description modal (up to 1,000 characters), and one open ticket per user.
- 30-minute cooldown after cancellation.
- Moderator claim, unclaim, transfer, close, reopen and delete controls.
- Closing removes the author's access while keeping the channel available to moderators.
- HTML transcripts are sent to the author by DM and to the configured transcript channel.
- Deletion requires a reason and saves the transcript before deleting the channel.
- SQLite persistence for ticket state and cooldowns.
