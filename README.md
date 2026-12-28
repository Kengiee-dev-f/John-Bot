# John-Bot 2.0

Multi-server Discord bot. One running bot instance can protect multiple servers at the same time. Each server has its own settings stored automatically in `data/guild-config.json`; incident history is separated by server in `data/anti-nuke-state.json`.

## Requirements

- Node.js 22+
- Discord bot application and token
- Bot permissions: View Audit Log, Ban Members, and Send Messages in the configured alert channel
- The bot must have a role high enough to ban the relevant members
- Keep the hosting provider's `data/` directory persistent; backup snapshots are stored under `data/backups/<guild-id>/`.
- Bot needs Administrator for the most reliable full restore, or at minimum Manage Channels and Manage Roles plus access to server settings. Role hierarchy and Discord-managed objects can still limit restoration.

## Setup

1. Set only `DISCORD_TOKEN` in the hosting environment.
2. Invite the same bot application to both the test server and the main server, with the permissions above.
3. Start the bot. Global slash commands register automatically; global command propagation can take some time.
4. On each server, run `/setup`.
5. Run `/alertchannel set` and choose that server's alert channel.
6. Run `/trusted add` for users exempt from both Anti and Anti-Nuke, or `/trusted role` to trust everyone with a designated role.
7. Optionally configure Staff with `/staff add` or `/staff role`; Staff bypasses configurable Anti thresholds but remains subject to Anti-Nuke.
8. Optionally configure Trusted-add delegates with `/trusteddd add` or `/trusteddd role`; delegates may only use `/trusted add`.
7. Optionally run `/invite set` to configure the invite sent after a temporary ban.
8. Test carefully, then run `/antinuke enable` separately on the server where protection should be active.

The bot owner ID is configured in source as the project owner. The server owner is also automatically exempt. Server-specific settings are managed through slash commands, not environment variables.

## Slash commands

- `/setup`
- `/alertchannel set channel:#channel`
- `/alertchannel show`
- `/trusted add user:@user`
- `/trusted remove user:@user`
- `/trusted list`
- `/trusted role role:@role` — members with this role bypass Anti and Anti-Nuke
- `/trusteddd add|remove|list|role` — delegate/revoke permission to use `/trusted add`
- `/staff add|remove|list|role` — bypass Anti thresholds only, not Anti-Nuke
- `/antinuke enable`
- `/antinuke disable`
- `/antinuke status`
- `/anti set action:ChannelCreate limit:3 window:60`
- `/anti add action:ChannelCreate amount:2`
- `/anti remove action:ChannelCreate`
- `/anti list`
- `/anti status`
- `/invite set url:https://...`
- `/invite show`
- `/backup create` — create a manual full configuration snapshot
- `/backup list` — list numbered backups
- `/backup inspect number:<number>` — inspect a snapshot
- `/backup restore number:<number>` — restore a selected snapshot; creates a safety snapshot first
- `/server save` — owner-only manual snapshot command
- `/help`
- `/nuke` — activate highest-alert monitoring for 15 minutes
- `/quarantinerole add|remove|list` — configure the quarantine role
- `/botinfo`

Commands that change settings require Administrator permission. Settings are isolated by server.

## Current Anti-Nuke scope

- Monitors server setting changes; channel/category creation, edits, deletion and permission overwrites; role creation, edits, deletion and member role changes; webhook and invite changes; kicks, prunes, bans and unbans; bot additions; bulk message deletion; emoji/sticker changes; integrations; scheduled events; threads; stages; AutoMod rules; onboarding; and soundboard changes through Discord audit-log events.
- Ignores the server owner, configured bot owner, the bot itself, and that server's Trusted users/role.
- Staff users/role bypass ordinary Anti punishment entirely, including immediate and per-action-limit bans. They are still counted by automatic Nuke burst detection and can be quarantined for privilege escalation or bot sabotage.
- Trusted users/role bypass both Anti and Anti-Nuke.
- Trusted-add delegates can only use `/trusted add`; delegation itself does not grant protection.
- Ordinary protected operations performed by an untrusted non-Staff user (for example, creating/editing/deleting channels, categories or roles) trigger the configured Anti policy: immediate punishment when no custom limit exists, or punishment after exceeding a configured limit. The first punishment is a 10-minute ban, automatic unban, then a DM with that server's configured invite.
- A later ordinary protected operation by the same user on the same server triggers a permanent ban.
- High-risk permission escalation and detected bot-permission sabotage are handled by the quarantine role instead of an ordinary ban. The `/nuke` trigger also assigns quarantine as configured.
- A person's incident history on one server does not affect their status on another server.

## Per-action Anti thresholds and automatic Nuke burst detection

- `/anti set action:ChannelCreate limit:3 window:60` allows up to 3 operations of that action in a rolling 60-second window; the next one triggers the existing temporary-ban / repeat permanent-ban flow.
- `/anti add action:ChannelCreate amount:2` increases that action's configured allowance. A newly configured action starts at the added amount with a 60-second window.
- `/anti remove action:ChannelCreate` removes the custom threshold and restores the previous immediate Anti-Nuke behavior for that action.
- `/anti list` and `/anti status` show configured limits and protection state. Action names are Discord AuditLogEvent names such as `ChannelCreate`, `RoleDelete`, and `MemberBanAdd`.
- Unconfigured actions retain the existing immediate punishment behavior, so adding this feature does not silently weaken existing protection.
- Independently, 5 protected audit actions by the same untrusted actor within 10 seconds activate automatic highest-alert Nuke Watch and attempt quarantine. Different protected action types are counted together.
- Automatic burst detection runs while Anti-Nuke is enabled; the server owner and Trusted users are exempt.

## Server configuration backups and rollback

- The bot creates an initial snapshot when it first starts on a server, then creates a new automatic snapshot every 30 minutes. A new server also receives an initial snapshot when the bot joins.
- Backups are numbered per server, timestamped, and stored as JSON under the persistent `data/backups/<guild-id>/` directory. They are separate for each server.
- Each snapshot includes server settings supported by the backup module, roles and role permissions/order, channels and categories, channel types and supported channel settings, parent/category relationships, and channel/category permission overwrites.
- Messages and chat history are never saved.
- `/backup create`, `/backup list`, `/backup inspect`, and `/backup restore` manage snapshots. `/server save` is restricted to the configured bot owner.
- On automatic Nuke burst detection (5 protected audit actions by one untrusted actor within 10 seconds), Nuke Watch activates and immediately attempts to restore the newest pre-incident backup without asking for confirmation. It reverts supported configuration changes made after that snapshot, including legitimate changes.
- A safety snapshot of the live server is saved before every restore. Safety snapshots are excluded from automatic Nuke restore selection so a damaged post-attack state does not become the next automatic restore target.
- Discord-managed/integration roles, threads, messages, some advanced server features and objects Discord does not permit the bot to recreate may not be recoverable. If a deleted role or channel must be recreated, Discord assigns a new ID; John-Bot updates its own saved role/channel references where possible.
- A restore is destructive: channels and roles absent from the selected snapshot are deleted. This intentionally removes post-backup legitimate changes too. Run manual restores only when you intend to return the server to that exact snapshot.
- Backups require persistent host storage. If FadeHost's `data/` directory is ephemeral or wiped on redeploy, local snapshots are lost. Keep persistent storage enabled and verify backups with `/backup list`.

## Nuke Watch and permission escalation monitoring

- The message triggers `?Nuke`, `!Nuke`, `:Nuke`, and `/Nuke` activate the highest-alert watch for 15 minutes. The slash command is `/nuke` because Discord command names are lowercase.
- The trigger itself does not ban anyone; it raises an alert and enables additional audit-event alerts. Repeated triggers extend the watch window.
- Permission monitoring checks role creation/edits, member role grants, and channel permission overwrite changes for high-risk permissions such as Administrator, Manage Roles, Manage Channels, Ban Members, and Manage Webhooks.
- Permission escalation alerts are sent even when Nuke Watch is not active. Untrusted high-risk privilege escalation and verified attempts to reduce John-Bot's permissions are routed to quarantine, not to the ordinary ban flow.
- Message keyword detection requires the privileged Message Content intent to be enabled in the Discord Developer Portal, as well as `Guild Messages` and `Message Content` intents in the bot code. Without it, slash `/nuke` and audit-log monitoring still work.

## Quarantine role

- Configure a dedicated role with `/quarantinerole add`. The role must have no dangerous permissions and must be below the bot's highest role. The bot needs Manage Roles.
- The role is assigned to users who trigger `?Nuke`, `!Nuke`, `:Nuke`, or `/nuke`, users who attempt high-risk permission escalation, and users whose audit-log actions indicate an attempt to remove/kick/ban John-Bot or remove its permissions.
- A keyword trigger is not proof of malicious intent. Because the requested policy quarantines the trigger author, ordinary discussion containing one of these exact commands can also assign the role.
- Discord does not let the bot assign a role to someone after the bot has already been kicked or banned from the server. It can only make a best-effort attempt when the audit event arrives while the bot still has access.

## Important limitations

Discord audit-log events are delivered after the underlying action. This is a rapid response mechanism, not prevention before Discord applies the original change. Discord permissions and role hierarchy can prevent bans or other actions. The bot cannot make itself impossible to remove. Local data can be lost if the hosting provider uses ephemeral storage.

Automatic configuration backups and rollback are implemented for the supported server settings listed above. They are not a substitute for checking persistent host storage and testing a restore on a separate server. Do not treat Anti-Nuke as a substitute for backups.
Never commit `.env` or publish the bot token.
