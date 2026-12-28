const { Events, AuditLogEvent, PermissionsBitField } = require("discord.js");
const storage = require("./storage");
const { PROTECTED_ACTIONS } = require("./anti-nuke");
const backup = require("./backup");

const WATCH_DURATION_MS = 15 * 60 * 1000;
const watchUntil = new Map();
const triggerCooldown = new Map();
const burstWindows = new Map();
const automaticRestoreCooldown = new Map();
const NUKE_BURST_THRESHOLD = 5;
const NUKE_BURST_WINDOW_MS = 10_000;
const OWNER_USER_ID = "1191814686644117537";
const HIGH_RISK_PERMISSIONS = [
  "Administrator", "ManageGuild", "ManageRoles", "ManageChannels",
  "ManageWebhooks", "BanMembers", "KickMembers", "ManageMessages",
  "MentionEveryone", "ManageThreads", "ModerateMembers", "ManageEvents",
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

function permissionNames(mask) {
  const bits = toBigInt(mask);
  return HIGH_RISK_PERMISSIONS.filter(name => {
    const bit = PermissionsBitField.Flags[name];
    return bit !== undefined && (bits & BigInt(bit)) !== 0n;
  });
}

function addedPermissionNames(oldValue, newValue) {
  return permissionNames(toBigInt(newValue) & ~toBigInt(oldValue));
}

function removedPermissionNames(oldValue, newValue) {
  return permissionNames(toBigInt(oldValue) & ~toBigInt(newValue));
}

function overwriteReducesBotAccess(entry) {
  const changes = Array.isArray(entry.changes) ? entry.changes : [];
  for (const change of changes) {
    if (change.key === "allow" && removedPermissionNames(change.old, change.new).length) return true;
    if (change.key === "deny" && addedPermissionNames(change.old, change.new).length) return true;
  }
  return false;
}

function permissionChanges(entry) {
  const found = [];
  for (const change of Array.isArray(entry.changes) ? entry.changes : []) {
    if (change.key === "permissions" || change.key === "allow") {
      found.push(...addedPermissionNames(change.old, change.new));
    }
  }
  return [...new Set(found)];
}

async function addedRoleNames(entry, guild) {
  const addChange = (entry.changes || []).find(change => change.key === "$add");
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

async function quarantineMember(guild, userId, reason) {
  if (!userId || userId === guild.client.user.id) return false;
  const config = await storage.getGuildConfig(guild.id);
  if (!config.quarantineRoleId) {
    await sendGuildAlert(guild, `⚠️ Quarantine role is not configured. Could not assign quarantine to ${userId}. Reason: ${reason}`);
    return false;
  }

  const role = await guild.roles.fetch(config.quarantineRoleId).catch(() => null);
  if (!role) {
    await sendGuildAlert(guild, "⚠️ Configured quarantine role no longer exists. Run /quarantinerole add again.");
    return false;
  }
  const riskyRolePerms = HIGH_RISK_PERMISSIONS.filter(name => role.permissions.has(PermissionsBitField.Flags[name]));
  if (riskyRolePerms.length) {
    await sendGuildAlert(guild, `⛔ Quarantine role **${role.name}** has dangerous permissions (${riskyRolePerms.join(", ")}). It was NOT assigned. Remove those permissions first.`);
    return false;
  }

  const botMember = await guild.members.fetchMe().catch(() => null);
  if (!botMember?.permissions.has(PermissionsBitField.Flags.ManageRoles) ||
      botMember.roles.highest.comparePositionTo(role) <= 0) {
    await sendGuildAlert(guild, "⚠️ Cannot assign quarantine role: bot needs Manage Roles and its highest role must be above the quarantine role.");
    return false;
  }

  const member = await guild.members.fetch(userId).catch(() => null);
  if (!member || member.id === guild.ownerId) {
    await sendGuildAlert(guild, `⚠️ Could not quarantine ${userId}; member is unavailable or is the server owner. Reason: ${reason}`);
    return false;
  }
  if (member.roles.cache.has(role.id)) return true;

  await member.roles.add(role, `John-Bot Quarantine: ${reason}`);
  await sendGuildAlert(guild, `🔒 **QUARANTINE ROLE ASSIGNED**\nMember: <@${userId}> (${userId})\nRole: <@&${role.id}>\nReason: ${reason}`);
  return true;
}

async function activateWatch(guild, source, actorId) {
  const now = Date.now();
  watchUntil.set(guild.id, Math.max(watchUntil.get(guild.id) || 0, now + WATCH_DURATION_MS));
  await quarantineMember(guild, actorId, `Triggered highest-alert Nuke Watch: ${source}`);
  const lastTrigger = triggerCooldown.get(guild.id) || 0;
  if (now - lastTrigger < 10_000) return;
  triggerCooldown.set(guild.id, now);
  await sendGuildAlert(
    guild,
    `🚨 **NUKE WATCH: HIGHEST ALERT**\nTrigger: ${source}\nTriggered by: ${actorId ? `<@${actorId}> (${actorId})` : "unknown"}\nEnhanced monitoring active for 15 minutes. The trigger itself does not issue a ban.`
  );
  console.warn(`[Nuke-Watch] Highest alert activated in guild ${guild.id} by ${actorId || "unknown"}`);
}

async function inspectAuditEntry(entry, guild) {
  if (!PROTECTED_ACTIONS.has(entry.action)) return;
  const executorId = entry.executorId;
  if (!executorId || executorId === guild.client.user.id) return;
  const config = await storage.getGuildConfig(guild.id);
  const executor = await guild.members.fetch(executorId).catch(() => null);
  const trusted = executorId === OWNER_USER_ID || executorId === guild.ownerId ||
    config.trustedUserIds.includes(executorId) ||
    Boolean(config.trustedRoleId && executor?.roles.cache.has(config.trustedRoleId));
  if (!trusted && config.antiNukeEnabled) {
    const key = `${guild.id}:${executorId}`;
    const now = Date.now();
    const recent = (burstWindows.get(key) || []).filter(timestamp => now - timestamp < NUKE_BURST_WINDOW_MS);
    recent.push(now);
    burstWindows.set(key, recent);
    if (recent.length >= NUKE_BURST_THRESHOLD) {
      burstWindows.delete(key);
      const reason = `automatic Nuke burst: ${NUKE_BURST_THRESHOLD} protected actions within 10 seconds`;
      await activateWatch(guild, reason, executorId);
      const lastRestore = automaticRestoreCooldown.get(guild.id) || 0;
      if (Date.now() - lastRestore > 120_000) {
        automaticRestoreCooldown.set(guild.id, Date.now());
        try {
          const restored = await backup.restoreLatestBackup(guild, reason);
          await sendGuildAlert(guild, `🧯 **AUTOMATIC BACKUP RESTORE COMPLETED**\\nRestored snapshot #${restored.number} from ${restored.createdAt}.\\nAll supported server-configuration changes made after that snapshot were reverted, including legitimate changes. Messages and chat history are not restored.`);
        } catch (error) {
          console.error("[Nuke-Watch] Automatic backup restore failed:", error);
          await sendGuildAlert(guild, `🚨 **AUTOMATIC BACKUP RESTORE FAILED**\\nReason: ${error.message}\\nCreate/check backups with /backup list and verify the bot's permissions and persistent data storage.`);
        }
      }
    }
    if (burstWindows.size > 5000) {
      const oldestKey = burstWindows.keys().next().value;
      if (oldestKey) burstWindows.delete(oldestKey);
    }
  }
  const botId = guild.client.user.id;
  const botMember = guild.members.cache.get(botId);
  let escalations = permissionChanges(entry);
  let botSabotage = false;
  let sabotageReason = "";

  if (entry.action === AuditLogEvent.RoleCreate || entry.action === AuditLogEvent.RoleUpdate) {
    const role = entry.targetId ? await guild.roles.fetch(entry.targetId).catch(() => null) : null;
    if (role) {
      const risky = HIGH_RISK_PERMISSIONS.filter(name => role.permissions.has(PermissionsBitField.Flags[name]));
      if (entry.action === AuditLogEvent.RoleCreate) {
        escalations = escalations.concat(risky.map(name => `${role.name}: ${name}`));
      }
      const botHasRole = botMember?.roles.cache.has(role.id);
      if (botHasRole) {
        for (const change of entry.changes || []) {
          if (change.key === "permissions") {
            const removed = removedPermissionNames(change.old, change.new);
            if (removed.length) {
              botSabotage = true;
              sabotageReason = `Reduced permissions on a role held by John-Bot: ${removed.join(", ")}`;
            }
          }
        }
      }
    }
  }

  if ([AuditLogEvent.ChannelOverwriteCreate, AuditLogEvent.ChannelOverwriteUpdate, AuditLogEvent.ChannelOverwriteDelete].includes(entry.action)) {
    const overwriteId = entry.extra?.id || (entry.changes || []).find(change => change.key === "id")?.new;
    const botRoleIds = botMember ? new Set(botMember.roles.cache.keys()) : new Set();
    if ((overwriteId === botId || botRoleIds.has(overwriteId)) && overwriteReducesBotAccess(entry)) {
      botSabotage = true;
      sabotageReason = "Reduced channel permissions affecting John-Bot or one of its roles";
    }
  }

  if (entry.action === AuditLogEvent.MemberRoleUpdate) {
    escalations = escalations.concat(await addedRoleNames(entry, guild));
    if (entry.targetId === botId) {
      const removed = (entry.changes || []).find(change => change.key === "$remove");
      if (Array.isArray(removed?.new) && removed.new.length) {
        botSabotage = true;
        sabotageReason = `Removed role(s) from John-Bot: ${removed.new.map(role => role.name || role.id).join(", ")}`;
      }
    }
  }

  if ((entry.action === AuditLogEvent.MemberKick || entry.action === AuditLogEvent.MemberBanAdd) &&
      entry.targetId === botId) {
    botSabotage = true;
    sabotageReason = entry.action === AuditLogEvent.MemberKick ? "Attempted to kick John-Bot" : "Attempted to ban John-Bot";
  }

  if (entry.action === AuditLogEvent.RoleDelete && botMember?.roles.cache.has(entry.targetId)) {
    botSabotage = true;
    sabotageReason = "Deleted a role currently held by John-Bot";
  }

  if (escalations.length) {
    await sendGuildAlert(
      guild,
      `⚠️ **PERMISSION ESCALATION DETECTED**\nActor: <@${executorId}> (${executorId})\nTarget: ${entry.targetId || "unknown"}\nNew high-risk access: ${escalations.join("; ")}\nActor status: ${trusted ? "Trusted / exempt from automatic Anti-Nuke punishment" : "NOT TRUSTED — Anti-Nuke policy applies"}\nAudit action: ${entry.action}`
    );
    if (!trusted) await quarantineMember(guild, executorId, `Attempted privilege escalation: ${escalations.join(", ")}`);
  }

  if (botSabotage) {
    await sendGuildAlert(guild, `🚨 **BOT SABOTAGE DETECTED**\nActor: <@${executorId}> (${executorId})\nDetails: ${sabotageReason}\nThe bot will attempt to quarantine the actor while it still has access to this server.`);
    await quarantineMember(guild, executorId, sabotageReason);
  }

  if ((watchUntil.get(guild.id) || 0) > Date.now()) {
    await sendGuildAlert(
      guild,
      `🔎 **NUKE WATCH EVENT**\nActor: ${executorId}\nAction: ${entry.action}\nTarget: ${entry.targetId || "unknown"}\n${escalations.length ? `Permission escalation: ${escalations.join(", ")}` : "No high-risk permission increase identified."}`
    );
  }
}

function installNukeWatch(client) {
  client.on(Events.MessageCreate, message => {
    if (!message.guild || message.author.bot) return;
    if (/(?:^|\s)[/?!:]nuke\b/i.test(message.content)) {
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
