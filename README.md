# John-Bot 2.0

Clean-slate Discord bot. The first feature is defensive Anti-Nuke protection.

## Requirements

- Node.js 22+
- Discord bot application and token
- Bot permissions: View Audit Log, Ban Members, and permission to send messages in the configured alert channel
- Enable the Server Members / Guild Moderation gateway intent as required by the Discord application configuration

## Setup

1. Run `npm install`.
2. Copy `.env.example` to `.env`.
3. Set `DISCORD_TOKEN` and `CLIENT_ID`.
4. Add trusted Discord user IDs, comma-separated, to `TRUSTED_USER_IDS`.
5. Set `ANTI_NUKE_ALERT_CHANNEL_ID` and a valid `ANTI_NUKE_INVITE_URL`.
6. Test on a private server, then set `ANTI_NUKE_ENABLED=true`.
7. Start with `npm start`.

## Current Anti-Nuke scope

- Monitors channel/category creation, edits, and deletion through Discord audit-log events.
- Ignores the server owner, the bot itself, and IDs explicitly listed in `TRUSTED_USER_IDS`.
- First confirmed event: 10-minute ban, automatic unban, then DM with the configured invite.
- A later protected event by the same user/bot: permanent ban.
- Incident state is stored in `data/anti-nuke-state.json` and survives process restarts when the host preserves the `data/` directory.

## Important limitations

Discord audit-log events are delivered after the underlying action. This is a rapid response mechanism, not a way to prevent the original API request before Discord applies it. Discord permissions and role hierarchy can prevent bans or other actions. The bot cannot make itself impossible to remove, and local data can be lost if the hosting provider uses ephemeral storage.

The current module does not yet include slash-command management for Trusted users, automated configuration backups, or rollback. Those are separate implementation steps.

Never commit `.env` or publish the bot token.
