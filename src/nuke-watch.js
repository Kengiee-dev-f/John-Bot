const { Events, AuditLogEvent, PermissionsBitField } = require("discord.js");
const storage = require("./storage");
const { PROTECTED_ACTIONS } = require("./anti-nuke");

const WATCH_DURATION_MS = 15 * 60 * 1000;
const watchUntil = new Map();
const triggerCooldown = new Map();
const HIGH_RISK_PERMISSIONS = [
  "Administrator",
  "ManageGuild",
  "ManageRoles",
  "ManageChannels",
  "ManageWebhooks",
  "BanMembers",
  "KickMembers",
  "ManageMessages",
  "MentionEveryone",
  "ManageThreads",
  "ModerateMembers",
  "ManageEvents",
  "ManageGuildExpressions",
];

function toBigInt(value) {
  try {
    if (typeof value === "bigint") return value;
    if (typeof value === "number") return BigInt(value);
    if (typeof value === "string" && value.length) return BigInt(value);
  } catch {}
  return 0n;
}

function addedPermissionNames(oldValue, newValue) {
  const added = toBigInt(newValue) & ~toBigInt(oldValue);
  if (added === 0n) return [];
  return HIGH_RISK_PERMISSIONS.filter(name => {
    const bit = PermissionsBitField.Flags[name];
    return bit !== undefined && (added & BigInt(bit)) !== 0n;
  });
}

function permissionChanges(entry) {
  const changes = Array.isArray(entry.changes) ? entry.changes : [];
  const found = [];
  for (const change of changes) {
    if (change.key === "permissions") {
      const names = addedPermissionNames(change.old, change.new);
      if (names.length) found.push(...names);
    }
    if (change.key === "allow") {
      const names = addedPermissionNames(change.old, change.new);
      if (names.length) found.push(...names);
    }
  }
  return [...new Set(found)];
}

async function addedRoleNames(entry, guild) {
  const changes = Array.isArray(entry.changes) ? entry.changes : [];
  const addChange = changes.find(change => change.key === "$add");
  if (!Array.isArray(addChange?.new)) return [];
  const names = [];
  for (const roleData of addChange.new) {
    const role = await guild.roles.fetch(roleData.id).catch(() => null);
    if (!role) continue;
    const risky = HIGH_RISK_PERMISSIONS.filter(name => role.permissions.has(PermissionsBitField.Flags[name]));
    if (risky.length) names.push(`${role.name}: ${risky.join(", ")}`);
  }
  return names;
}

async function sendGuildAlert(guild, content) {
  const config = await storage.getGuildConfig(guild.id);
  if (!config.alertChannelId) return;
  const channel = await guild.channels.fetch(config.alertChannelId).catch(() => null);
  if (channel?.isTextBased()) {
    await channel.send({ content, allowedMentions: { parse: [] } }).catch(error => {
      console.error("[Nuke-Watch] Alert failed:", error);
    });
  }
}

async function activateWatch(guild, source, actorId) {
  const now = Date.now();
  const previous = watchUntil.get(guild.id) || 0;
  watchUntil.set(guild.id, Math.max(previous, now + WATCH_DURATION_MS));
  const remaining = Math.ceil((watchUntil.get(guild.id) - now) / 60000);
  const cooldownKey = guild.id;
  const lastTrigger = triggerCooldown.get(cooldownKey) || 0;
  if (now - lastTrigger < 10_000) return;
  triggerCooldown.set(cooldownKey, now);
  await sendGuildAlert(
    guild,
    `🚨 **NUKE WATCH: HIGHEST ALERT**\nTrigger: ${source}\nTriggered by: ${actorId ? `<@${actorId}> (${actorId})` : "unknown"}\nEnhanced monitoring active for at least ${remaining} minute(s). This trigger does not itself issue a ban.`
  );
  console.warn(`[Nuke-Watch] Highest alert activated in guild ${guild.id} by ${actorId || "unknown"}`);
}

async function inspectAuditEntry(entry, guild) {
  if (!PROTECTED_ACTIONS.has(entry.action)) return;
  const executorId = entry.executorId;
  const config = await storage.getGuildConfig(guild.id);
  const trusted = !executorId || executorId === guild.ownerId ||
    executorId === guild.client.user.id || config.trustedUserIds.includes(executorId);

  let escalations = permissionChanges(entry);
  if (entry.action === AuditLogEvent.RoleCreate || entry.action === AuditLogEvent.RoleUpdate) {
    const role = entry.targetId ? await guild.roles.fetch(entry.targetId).catch(() => null) : null;
    if (role) {
      const risky = HIGH_RISK_PERMISSIONS.filter(name => role.permissions.has(PermissionsBitField.Flags[name]));
      if (entry.action === AuditLogEvent.RoleCreate || risky.length) {
        escalations = escalations.concat(risky.map(name => `${role.name}: ${name}`));
      }
    }
  }
  if (entry.action === AuditLogEvent.MemberRoleUpdate) {
    escalations = escalations.concat(await addedRoleNames(entry, guild));
  }

  if (escalations.length) {
    await sendGuildAlert(
      guild,
      `⚠️ **PERMISSION ESCALATION DETECTED**\nActor: ${executorId ? `<@${executorId}> (${executorId})` : "unknown"}\nTarget: ${entry.targetId || "unknown"}\nNew high-risk access: ${escalations.join("; ")}\nActor status: ${trusted ? "Trusted / exempt from automatic punishment" : "NOT TRUSTED — Anti-Nuke policy applies"}\nAudit action: ${entry.action}`
    );
  }

  const activeUntil = watchUntil.get(guild.id) || 0;
  if (activeUntil > Date.now()) {
    await sendGuildAlert(
      guild,
      `🔎 **NUKE WATCH EVENT**\nActor: ${executorId || "unknown"}\nAction: ${entry.action}\nTarget: ${entry.targetId || "unknown"}\n${escalations.length ? `Permission escalation: ${escalations.join(", ")}` : "No high-risk permission increase identified."}`
    );
  }
}

function installNukeWatch(client) {
  client.on(Events.MessageCreate, message => {
    if (!message.guild || message.author.bot) return;
    if (/(?:^|\\s)[/?!:]nuke\\b/i.test(message.content)) {
      void activateWatch(message.guild, "message keyword (?Nuke / !Nuke / :Nuke)", message.author.id)
        .catch(error => console.error("[Nuke-Watch] Trigger failed:", error));
    }
  });

  client.on(Events.InteractionCreate, interaction => {
    if (!interaction.inGuild?.() || !interaction.isChatInputCommand?.()) return;
    if (interaction.commandName.toLowerCase() === "nuke") {
      void activateWatch(interaction.guild, "slash command /nuke", interaction.user.id)
        .catch(error => console.error("[Nuke-Watch] Slash trigger failed:", error));
      void interaction.reply({ content: "🚨 Nuke Watch activated. Highest alert monitoring is active for 15 minutes.", ephemeral: true })
        .catch(() => {});
    }
  });

  client.on(Events.GuildAuditLogEntryCreate, (entry, guild) => {
    void inspectAuditEntry(entry, guild).catch(error => {
      console.error("[Nuke-Watch] Audit inspection failed:", error);
    });
  });
}

module.exports = { installNukeWatch };
