const {
  AuditLogEvent, EmbedBuilder, SlashCommandBuilder, PermissionFlagsBits,
} = require("discord.js");
const config = require("./config");
const db = require("./database");

// Permanent bot owner protection.
const OWNER_ID = "1191814686644117537";

const WINDOW_MS = 10_000;
// Structural/server-configuration actions only. Member-targeting audit events
// (bans, kicks, member updates, member role changes, bot adds, etc.) are excluded.
const LIMITS = {
  [AuditLogEvent.GuildUpdate]: 2,

  [AuditLogEvent.ChannelCreate]: 5,
  [AuditLogEvent.ChannelUpdate]: 3,
  [AuditLogEvent.ChannelDelete]: 2,
  [AuditLogEvent.ChannelOverwriteCreate]: 4,
  [AuditLogEvent.ChannelOverwriteUpdate]: 3,
  [AuditLogEvent.ChannelOverwriteDelete]: 3,

  [AuditLogEvent.RoleCreate]: 4,
  [AuditLogEvent.RoleUpdate]: 2,
  [AuditLogEvent.RoleDelete]: 2,

  [AuditLogEvent.InviteCreate]: 8,
  [AuditLogEvent.InviteUpdate]: 5,
  [AuditLogEvent.InviteDelete]: 8,

  [AuditLogEvent.WebhookCreate]: 2,
  [AuditLogEvent.WebhookDelete]: 2,
  [AuditLogEvent.WebhookUpdate]: 3,

  [AuditLogEvent.EmojiCreate]: 5,
  [AuditLogEvent.EmojiUpdate]: 3,
  [AuditLogEvent.EmojiDelete]: 3,
  [AuditLogEvent.StickerCreate]: 4,
  [AuditLogEvent.StickerUpdate]: 3,
  [AuditLogEvent.StickerDelete]: 2,

  [AuditLogEvent.MessageBulkDelete]: 2,

  [AuditLogEvent.StageInstanceCreate]: 4,
  [AuditLogEvent.StageInstanceUpdate]: 3,
  [AuditLogEvent.StageInstanceDelete]: 3,
  [AuditLogEvent.GuildScheduledEventCreate]: 5,
  [AuditLogEvent.GuildScheduledEventUpdate]: 3,
  [AuditLogEvent.GuildScheduledEventDelete]: 3,

  [AuditLogEvent.ThreadCreate]: 6,
  [AuditLogEvent.ThreadUpdate]: 4,
  [AuditLogEvent.ThreadDelete]: 3,

  [AuditLogEvent.AutoModerationRuleCreate]: 3,
  [AuditLogEvent.AutoModerationRuleUpdate]: 2,
  [AuditLogEvent.AutoModerationRuleDelete]: 2,

  [AuditLogEvent.ApplicationCommandPermissionUpdate]: 2,
  [AuditLogEvent.OnboardingCreate]: 2,
  [AuditLogEvent.OnboardingUpdate]: 2,
  [AuditLogEvent.OnboardingPromptCreate]: 3,
  [AuditLogEvent.OnboardingPromptUpdate]: 2,
  [AuditLogEvent.OnboardingPromptDelete]: 2,

  [AuditLogEvent.SoundboardSoundCreate]: 4,
  [AuditLogEvent.SoundboardSoundUpdate]: 3,
  [AuditLogEvent.SoundboardSoundDelete]: 2,

  [AuditLogEvent.IntegrationCreate]: 2,
  [AuditLogEvent.IntegrationUpdate]: 2,
  [AuditLogEvent.IntegrationDelete]: 2,
};

db.exec(`
CREATE TABLE IF NOT EXISTS anti_nuke_strikes (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  strikes INTEGER NOT NULL DEFAULT 0,
  last_incident_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id)
);
CREATE TABLE IF NOT EXISTS anti_nuke_quarantines (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  original_roles TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id)
);
`);

const activity = new Map();
const punishmentLocks = new Map();
const allowlisted = new Set(config.antiNukeAllowlist || []);

async function isProtected(actor, guild) {
  if (!actor || actor.id === guild.client.user.id || actor.id === OWNER_ID || allowlisted.has(actor.id)) return true;
  if (db.prepare("SELECT 1 FROM trusted_users WHERE guild_id = ? AND user_id = ?").get(guild.id, actor.id)) return true;

  // Protect members who hold the configured administrator role.
  const adminRoleIds = config.antiNukeProtectedRoleIds || [];
  if (!adminRoleIds.length) return false;
  const member = await guild.members.fetch(actor.id).catch(() => null);
  return Boolean(member && adminRoleIds.some(roleId => member.roles.cache.has(roleId)));
}

async function sendAlert(guild, actor, action, count, reason) {
  if (!config.antiNukeAlertChannelId) return;
  const channel = await guild.channels.fetch(config.antiNukeAlertChannelId).catch(() => null);
  if (!channel?.isTextBased()) return;
  const embed = new EmbedBuilder()
    .setColor(0xED4245)
    .setTitle("🚨 Anti-Nuke Alert")
    .setDescription("Suspicious destructive activity detected. Review the enforcement result and audit log immediately.")
    .addFields(
      { name: "Executor", value: actor ? `<@${actor.id}> (${actor.tag || actor.id})` : "Unknown", inline: true },
      { name: "Action", value: String(action), inline: true },
      { name: "Detections", value: String(count), inline: true },
      { name: "Reason", value: reason.slice(0, 1000) },
    )
    .setTimestamp();
  await channel.send({ embeds: [embed], allowedMentions: { users: [] } }).catch(console.error);
}

async function punishNuker(guild, actor, reason) {
  if (!actor || actor.id === OWNER_ID || allowlisted.has(actor.id)) return { success: false, action: "Skipped" };
  if (db.prepare("SELECT 1 FROM trusted_users WHERE guild_id = ? AND user_id = ?").get(guild.id, actor.id)) {
    return { success: false, action: "Trusted exemption" };
  }
  if (actor.id === guild.ownerId || actor.id === guild.client.user.id) return { success: false, action: "Protected" };

  const member = await guild.members.fetch(actor.id).catch(() => null);
  const previous = db.prepare("SELECT strikes FROM anti_nuke_strikes WHERE guild_id = ? AND user_id = ?")
    .get(guild.id, actor.id);
  const strikes = (previous?.strikes || 0) + 1;

  try {
    if (strikes >= 2) {
      await guild.members.ban(actor.id, { reason: `Anti-Nuke: second destructive incident. ${reason}` });
      db.prepare(`INSERT INTO anti_nuke_strikes (guild_id, user_id, strikes, last_incident_at)
        VALUES (?, ?, ?, ?) ON CONFLICT(guild_id, user_id) DO UPDATE SET strikes = excluded.strikes, last_incident_at = excluded.last_incident_at`)
        .run(guild.id, actor.id, strikes, Date.now());
      return { success: true, action: "Banned (second incident)" };
    }

    if (!member) return { success: false, action: "Member already left" };

    if (!member.user.bot) {
      await member.send({
        content: `You were removed from **${guild.name}** by the Anti-Nuke system because your account performed repeated destructive server actions. If you believe this was a mistake, you may rejoin using this invitation: ${config.antiSpamInviteUrl}`,
        allowedMentions: { parse: [] },
      }).catch(error => console.warn("Anti-Nuke: could not DM kicked member:", error.message));
    }

    await member.kick(`Anti-Nuke: first destructive incident. ${reason}`);
    db.prepare(`INSERT INTO anti_nuke_strikes (guild_id, user_id, strikes, last_incident_at)
      VALUES (?, ?, 1, ?) ON CONFLICT(guild_id, user_id) DO UPDATE SET strikes = 1, last_incident_at = excluded.last_incident_at`)
      .run(guild.id, actor.id, Date.now());
    return { success: true, action: "Kicked (first incident)" };
  } catch (error) {
    console.error("Anti-Nuke punishment failed:", error);
    return { success: false, action: "Punishment failed" };
  }
}

async function handleAuditEntry(entry, guild) {
  const limit = LIMITS[entry.action];
  if (!limit || !guild || !entry.executor || await isProtected(entry.executor, guild)) return;

  const key = `${guild.id}:${entry.executor.id}:${entry.action}`;
  const now = Date.now();
  const recent = (activity.get(key) || []).filter(time => now - time <= WINDOW_MS);
  recent.push(now);
  activity.set(key, recent);

  if (recent.length < limit) return;
  activity.delete(key);

  const label = Object.entries(AuditLogEvent).find(([, value]) => value === entry.action)?.[0] || String(entry.action);
  const reason = `Threshold reached: ${recent.length} ${label} actions within ${WINDOW_MS / 1000} seconds.`;
  const punishmentKey = `${guild.id}:${entry.executor.id}`;
  const lastPunished = punishmentLocks.get(punishmentKey) || 0;
  if (Date.now() - lastPunished < 60_000) return;
  punishmentLocks.set(punishmentKey, Date.now());

  const result = await punishNuker(guild, entry.executor, reason);
  await sendAlert(guild, entry.executor, label, recent.length,
    result.success ? `${reason} Result: ${result.action}.` : `${reason} Result: ${result.action}. Check bot permissions and role hierarchy.`);
}

// Manual recovery command. Only administrators can restore a quarantined member.
async function handleAntiNukeInteraction(interaction) {
  if (!interaction.isChatInputCommand() || interaction.commandName !== "unquarantine") return false;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
    await interaction.reply({ content: "You need Administrator permission to use this command.", ephemeral: true });
    return true;
  }

  const target = interaction.options.getUser("user", true);
  const row = db.prepare("SELECT * FROM anti_nuke_quarantines WHERE guild_id = ? AND user_id = ?")
    .get(interaction.guildId, target.id);
  if (!row) {
    await interaction.reply({ content: "This user is not recorded as quarantined.", ephemeral: true });
    return true;
  }

  const member = await interaction.guild.members.fetch(target.id).catch(() => null);
  const quarantineRoleIds = config.antiNukeQuarantineRoleIds || [];
  const quarantineRoles = await Promise.all(quarantineRoleIds.map(id => interaction.guild.roles.fetch(id).catch(() => null)));
  if (!member || !quarantineRoleIds.length || quarantineRoles.some(role => !role)) {
    await interaction.reply({ content: "Could not find the member or quarantine role.", ephemeral: true });
    return true;
  }

  const roles = JSON.parse(row.original_roles).filter(id => {
    const role = interaction.guild.roles.cache.get(id);
    return role && role.editable && !role.managed;
  });
  try {
    await member.roles.remove(quarantineRoleIds, "Anti-Nuke quarantine lifted");
    if (roles.length) await member.roles.add(roles, "Anti-Nuke quarantine lifted");
    db.prepare("DELETE FROM anti_nuke_quarantines WHERE guild_id = ? AND user_id = ?")
      .run(interaction.guildId, target.id);
    await interaction.reply({ content: `Quarantine lifted for <@${target.id}>. Restored ${roles.length} role(s).`, ephemeral: true });
  } catch (error) {
    console.error("Unquarantine failed:", error);
    await interaction.reply({ content: "Could not restore roles. Check the bot's role hierarchy and permissions.", ephemeral: true });
  }
  return true;
}

const unquarantineCommand = new SlashCommandBuilder()
  .setName("unquarantine")
  .setDescription("Restore a member's roles after Anti-Nuke quarantine.")
  .addUserOption(option => option.setName("user").setDescription("Member to release").setRequired(true))
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .toJSON();

function attachAntiNuke(client) {
  client.on("guildAuditLogEntryCreate", (entry, guild) => {
    handleAuditEntry(entry, guild).catch(error => console.error("Anti-Nuke error:", error));
  });
  console.log("Anti-Nuke protection loaded.");
}

module.exports = { attachAntiNuke, handleAntiNukeInteraction, unquarantineCommand };
