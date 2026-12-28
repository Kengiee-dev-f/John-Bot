const { AuditLogEvent, Events, PermissionsBitField } = require("discord.js");
const storage = require("./storage");

const OWNER_USER_ID = "1191814686644117537";

// These actions represent server structure, permissions, access, integrations,
// moderation authority, and other high-impact changes.
const ACTION_NAMES = new Map([
  [AuditLogEvent.GuildUpdate, "server settings change"],
  [AuditLogEvent.ChannelCreate, "channel/category creation"],
  [AuditLogEvent.ChannelUpdate, "channel/category edit"],
  [AuditLogEvent.ChannelDelete, "channel/category deletion"],
  [AuditLogEvent.ChannelOverwriteCreate, "channel permission overwrite creation"],
  [AuditLogEvent.ChannelOverwriteUpdate, "channel permission overwrite edit"],
  [AuditLogEvent.ChannelOverwriteDelete, "channel permission overwrite deletion"],
  [AuditLogEvent.RoleCreate, "role creation"],
  [AuditLogEvent.RoleUpdate, "role edit / permission change"],
  [AuditLogEvent.RoleDelete, "role deletion"],
  [AuditLogEvent.MemberRoleUpdate, "member role assignment/removal"],
  [AuditLogEvent.WebhookCreate, "webhook creation"],
  [AuditLogEvent.WebhookUpdate, "webhook edit"],
  [AuditLogEvent.WebhookDelete, "webhook deletion"],
  [AuditLogEvent.InviteCreate, "invite creation"],
  [AuditLogEvent.InviteUpdate, "invite edit"],
  [AuditLogEvent.InviteDelete, "invite deletion"],
  [AuditLogEvent.MemberKick, "member kick"],
  [AuditLogEvent.MemberPrune, "member prune"],
  [AuditLogEvent.MemberBanAdd, "member ban"],
  [AuditLogEvent.MemberBanRemove, "member unban"],
  [AuditLogEvent.BotAdd, "bot addition"],
  [AuditLogEvent.MessageBulkDelete, "bulk message deletion"],
  [AuditLogEvent.EmojiCreate, "emoji creation"],
  [AuditLogEvent.EmojiUpdate, "emoji edit"],
  [AuditLogEvent.EmojiDelete, "emoji deletion"],
  [AuditLogEvent.StickerCreate, "sticker creation"],
  [AuditLogEvent.StickerUpdate, "sticker edit"],
  [AuditLogEvent.StickerDelete, "sticker deletion"],
  [AuditLogEvent.IntegrationCreate, "integration creation"],
  [AuditLogEvent.IntegrationUpdate, "integration edit"],
  [AuditLogEvent.IntegrationDelete, "integration deletion"],
  [AuditLogEvent.GuildScheduledEventCreate, "scheduled event creation"],
  [AuditLogEvent.GuildScheduledEventUpdate, "scheduled event edit"],
  [AuditLogEvent.GuildScheduledEventDelete, "scheduled event deletion"],
  [AuditLogEvent.ThreadCreate, "thread creation"],
  [AuditLogEvent.ThreadUpdate, "thread edit"],
  [AuditLogEvent.ThreadDelete, "thread deletion"],
  [AuditLogEvent.StageInstanceCreate, "stage instance creation"],
  [AuditLogEvent.StageInstanceUpdate, "stage instance edit"],
  [AuditLogEvent.StageInstanceDelete, "stage instance deletion"],
  [AuditLogEvent.AutoModerationRuleCreate, "AutoMod rule creation"],
  [AuditLogEvent.AutoModerationRuleUpdate, "AutoMod rule edit"],
  [AuditLogEvent.AutoModerationRuleDelete, "AutoMod rule deletion"],
  [AuditLogEvent.OnboardingCreate, "server onboarding creation"],
  [AuditLogEvent.OnboardingUpdate, "server onboarding edit"],
  [AuditLogEvent.OnboardingPromptCreate, "onboarding prompt creation"],
  [AuditLogEvent.OnboardingPromptUpdate, "onboarding prompt edit"],
  [AuditLogEvent.OnboardingPromptDelete, "onboarding prompt deletion"],
  [AuditLogEvent.SoundboardSoundCreate, "soundboard sound creation"],
  [AuditLogEvent.SoundboardSoundUpdate, "soundboard sound edit"],
  [AuditLogEvent.SoundboardSoundDelete, "soundboard sound deletion"],
]);

const PROTECTED_ACTIONS = new Set([...ACTION_NAMES.keys()].filter(value => value !== undefined));
const TEN_MINUTES = 10 * 60 * 1000;
const punishmentQueues = new Map();
const unbanTimers = new Map();
const seenAuditEntries = new Set();
const actionWindows = new Map();

function resolveAction(value) {
  if (!value) return null;
  const normalized = String(value).trim().toLowerCase();
  for (const [name, action] of Object.entries(AuditLogEvent)) {
    if (name.toLowerCase() === normalized || String(action) === normalized) {
      const numeric = Number(action);
      if (PROTECTED_ACTIONS.has(numeric)) return numeric;
    }
  }
  return null;
}

function actionName(action) {
  return ACTION_NAMES.get(action) || "protected server action";
}

async function sendAlert(guild, config, content) {
  if (!config.alertChannelId) return;
  const channel = await guild.channels.fetch(config.alertChannelId).catch(() => null);
  if (channel?.isTextBased()) {
    await channel.send({ content, allowedMentions: { parse: [] } })
      .catch(error => console.error("[Anti-Nuke] Alert failed:", error));
  }
}

async function processUnban(guild, record) {
  if (!record.unbanAt || record.unbanAt > Date.now()) return;
  try {
    await guild.bans.remove(record.userId, "John-Bot Anti-Nuke: 10-minute temporary ban expired");
    record.unbanAt = null;
    await storage.saveIncident(record.guildId, record.userId, record);
    const config = await storage.getGuildConfig(record.guildId);
    if (config.inviteUrl) {
      const user = await guild.client.users.fetch(record.userId).catch(() => null);
      await user?.send(`Your 10-minute temporary ban from **${guild.name}** has expired. Rejoin: ${config.inviteUrl}`).catch(() => null);
    }
    await sendAlert(guild, config, `The 10-minute ban for ${record.userId} expired; unban processed.`);
  } catch (error) {
    console.error(`[Anti-Nuke] Unban failed for ${record.userId}:`, error);
    const config = await storage.getGuildConfig(record.guildId);
    if (error.code === 10026) {
      // The member was already unbanned manually; close the pending incident timer.
      record.unbanAt = null;
      await storage.saveIncident(record.guildId, record.userId, record);
      await sendAlert(guild, config, `The temporary ban for ${record.userId} was already lifted; pending unban cleared.`);
    } else {
      // Keep retrying transient Discord/API failures instead of silently losing the unban.
      record.unbanAt = Date.now() + 60_000;
      await storage.saveIncident(record.guildId, record.userId, record);
      scheduleUnban(guild.client, record);
      await sendAlert(guild, config, `⚠️ Automatic unban failed for ${record.userId}; retry scheduled in 60 seconds. Check permissions and role hierarchy.`);
    }
  } finally {
    const key = `${record.guildId}:${record.userId}`;
    if (!record.unbanAt || record.unbanAt <= Date.now()) unbanTimers.delete(key);
  }
}

function scheduleUnban(client, record) {
  const key = `${record.guildId}:${record.userId}`;
  const oldTimer = unbanTimers.get(key);
  if (oldTimer) clearTimeout(oldTimer);
  if (!record.unbanAt) return;
  const delay = Math.max(0, record.unbanAt - Date.now());
  const timer = setTimeout(() => {
    const guild = client.guilds.cache.get(record.guildId);
    if (guild) void processUnban(guild, record);
  }, Math.min(delay, 2_147_000_000));
  timer.unref?.();
  unbanTimers.set(key, timer);
}

async function resumePendingUnbans(client) {
  const pending = await storage.getPendingIncidents();
  for (const record of pending) {
    const guild = client.guilds.cache.get(record.guildId);
    if (!guild) continue;
    if (record.unbanAt <= Date.now()) await processUnban(guild, record);
    else scheduleUnban(client, record);
  }
}

const QUARANTINE_ONLY_PERMISSIONS = [
  "Administrator", "ManageGuild", "ManageRoles", "ManageChannels",
  "ManageWebhooks", "BanMembers", "KickMembers", "ManageMessages",
  "MentionEveryone", "ManageThreads", "ModerateMembers", "ManageEvents",
  "ManageGuildExpressions",
];

function permissionMask(value) {
  try {
    if (typeof value === "bigint") return value;
    if (typeof value === "number" || (typeof value === "string" && value)) return BigInt(value);
  } catch {}
  return 0n;
}

function addedHighRiskPermissions(oldValue, newValue) {
  const added = permissionMask(newValue) & ~permissionMask(oldValue);
  return QUARANTINE_ONLY_PERMISSIONS.filter(name => {
    const flag = PermissionsBitField.Flags[name];
    return flag !== undefined && (added & BigInt(flag)) !== 0n;
  });
}

// Nuke Watch handles privilege escalation and bot sabotage through quarantine.
function overwriteReducesHighRiskAccess(entry) {
  const changes = Array.isArray(entry.changes) ? entry.changes : [];
  for (const change of changes) {
    if (change.key === "allow") {
      const removed = permissionMask(change.old) & ~permissionMask(change.new);
      if (QUARANTINE_ONLY_PERMISSIONS.some(name => {
        const flag = PermissionsBitField.Flags[name];
        return flag !== undefined && (removed & BigInt(flag)) !== 0n;
      })) return true;
    }
    if (change.key === "deny") {
      const added = permissionMask(change.new) & ~permissionMask(change.old);
      if (QUARANTINE_ONLY_PERMISSIONS.some(name => {
        const flag = PermissionsBitField.Flags[name];
        return flag !== undefined && (added & BigInt(flag)) !== 0n;
      })) return true;
    }
  }
  return false;
}

async function isQuarantineOnlyAction(entry, guild) {
  const changes = Array.isArray(entry.changes) ? entry.changes : [];

  if (entry.action === AuditLogEvent.RoleCreate || entry.action === AuditLogEvent.RoleUpdate) {
    const permissions = changes.find(change => change.key === "permissions");
    if (permissions && addedHighRiskPermissions(permissions.old, permissions.new).length) return true;
    if (entry.action === AuditLogEvent.RoleUpdate && permissions) {
      const botMember = guild.members.cache.get(guild.client.user.id);
      if (botMember?.roles.cache.has(entry.targetId)) {
        const removed = permissionMask(permissions.old) & ~permissionMask(permissions.new);
        if (QUARANTINE_ONLY_PERMISSIONS.some(name => {
          const flag = PermissionsBitField.Flags[name];
          return flag !== undefined && (removed & BigInt(flag)) !== 0n;
        })) return true;
      }
    }
  }

  if ([AuditLogEvent.ChannelOverwriteCreate, AuditLogEvent.ChannelOverwriteUpdate, AuditLogEvent.ChannelOverwriteDelete].includes(entry.action)) {
    const botMember = guild.members.cache.get(guild.client.user.id);
    const overwriteId = entry.extra?.id || changes.find(change => change.key === "id")?.new;
    const affectsBot = overwriteId === guild.client.user.id || Boolean(botMember?.roles.cache.has(overwriteId));
    if (affectsBot && overwriteReducesHighRiskAccess(entry)) return true;
  }

  if (entry.action === AuditLogEvent.MemberRoleUpdate) {
    const additions = changes.find(change => change.key === "$add");
    if (Array.isArray(additions?.new)) {
      for (const roleData of additions.new) {
        const role = await guild.roles.fetch(roleData.id).catch(() => null);
        if (role && QUARANTINE_ONLY_PERMISSIONS.some(name =>
          role.permissions.has(PermissionsBitField.Flags[name]))) return true;
      }
    }
    if (entry.targetId === guild.client.user.id &&
        changes.some(change => change.key === "$remove" && Array.isArray(change.new) && change.new.length)) return true;
  }

  if (entry.action === AuditLogEvent.RoleDelete) {
    const botMember = guild.members.cache.get(guild.client.user.id);
    if (botMember?.roles.cache.has(entry.targetId)) return true;
  }

  if ([AuditLogEvent.MemberKick, AuditLogEvent.MemberBanAdd].includes(entry.action) &&
      entry.targetId === guild.client.user.id) return true;

  return false;
}

async function punish(guild, executorId, entry, config) {
  const record = await storage.getIncident(guild.id, executorId);
  const reason = `Untrusted executor performed ${actionName(entry.action)} (audit entry ${entry.id}).`;

  if (record.occurrences >= 1) {
    await guild.members.ban(executorId, {
      reason: `John-Bot Anti-Nuke: repeated incident. ${reason}`,
      deleteMessageSeconds: 0,
    });
    record.occurrences = 2;
    record.unbanAt = null;
    record.lastReason = reason;
    await storage.saveIncident(guild.id, executorId, record);
    scheduleUnban(guild.client, record); // Clears any timer left from the first temporary ban.
    await sendAlert(guild, config, `🚨 Permanent ban: ${executorId}. ${reason}`);
    return;
  }

  // Save the intended expiry before the API call so a restart can recover it.
  // If the ban request fails, clear the expiry and do not leave a false pending unban.
  record.occurrences = 1;
  record.unbanAt = Date.now() + TEN_MINUTES;
  record.lastReason = reason;
  await storage.saveIncident(guild.id, executorId, record);

  try {
    await guild.members.ban(executorId, {
      reason: `John-Bot Anti-Nuke: first incident, 10-minute ban. ${reason}`,
      deleteMessageSeconds: 0,
    });
  } catch (error) {
    record.unbanAt = null;
    record.occurrences = 0;
    await storage.saveIncident(guild.id, executorId, record);
    throw error;
  }

  scheduleUnban(guild.client, record);
  await sendAlert(guild, config, `🛡️ ${executorId} received a 10-minute ban. ${reason}`);
}

async function onAuditLogEntry(entry, guild) {
  await storage.ensureReady();
  if (!PROTECTED_ACTIONS.has(entry.action)) return;
  if (!entry.id || seenAuditEntries.has(entry.id)) return;
  seenAuditEntries.add(entry.id);
  if (seenAuditEntries.size > 10000) {
    const oldest = seenAuditEntries.values().next().value;
    if (oldest) seenAuditEntries.delete(oldest);
  }

  const executorId = entry.executorId;
  if (!executorId || executorId === guild.client.user.id ||
      executorId === OWNER_USER_ID || executorId === guild.ownerId) return;

  const config = await storage.getGuildConfig(guild.id);
  if (!config.antiNukeEnabled) return;
  const executor = await guild.members.fetch(executorId).catch(() => null);
  const isTrusted = config.trustedUserIds.includes(executorId) ||
    Boolean(config.trustedRoleId && executor?.roles.cache.has(config.trustedRoleId));
  if (isTrusted) return;
  if (await isQuarantineOnlyAction(entry, guild)) return;

  // Staff bypasses the ordinary Anti punishment system entirely.
  // Nuke Watch has its own audit listener, so Staff still count toward automatic
  // multi-action Nuke detection and remain subject to escalation/sabotage quarantine.
  const isStaff = config.staffUserIds.includes(executorId) ||
    Boolean(config.staffRoleId && executor?.roles.cache.has(config.staffRoleId));
  if (isStaff) return;
  const configuredLimit = config.antiLimits?.[String(entry.action)];
  if (configuredLimit && Number.isInteger(configuredLimit.limit) && configuredLimit.limit > 0) {
    const windowMs = Math.max(1, Number(configuredLimit.windowSeconds) || 60) * 1000;
    const windowKey = `${guild.id}:${executorId}:${entry.action}`;
    const now = Date.now();
    const bucket = actionWindows.get(windowKey) || { timestamps: [], punishedUntil: 0 };
    bucket.timestamps = bucket.timestamps.filter(timestamp => now - timestamp < windowMs);
    if (bucket.punishedUntil > now) {
      actionWindows.set(windowKey, bucket);
      return;
    }
    bucket.timestamps.push(now);
    if (bucket.timestamps.length <= configuredLimit.limit) {
      actionWindows.set(windowKey, bucket);
      return;
    }
    bucket.punishedUntil = now + windowMs;
    bucket.timestamps = [];
    actionWindows.set(windowKey, bucket);
  }

  const key = `${guild.id}:${executorId}`;
  const previous = punishmentQueues.get(key) || Promise.resolve();
  const current = previous.catch(() => {}).then(() => punish(guild, executorId, entry, config));
  punishmentQueues.set(key, current);
  try {
    await current;
  } catch (error) {
    console.error("[Anti-Nuke] Immediate response failed:", error);
    await sendAlert(guild, config, `⚠️ Response failed for ${executorId}. Check bot permissions, role hierarchy, and audit-log access.`);
  } finally {
    if (punishmentQueues.get(key) === current) punishmentQueues.delete(key);
  }
}

function installAntiNuke(client) {
  client.once(Events.ClientReady, () => {
    void resumePendingUnbans(client).catch(error => console.error("[Anti-Nuke] Resume failed:", error));
  });
  client.on(Events.GuildAuditLogEntryCreate, (entry, guild) => {
    void onAuditLogEntry(entry, guild).catch(error => console.error("[Anti-Nuke] Handler failed:", error));
  });
}

module.exports = { installAntiNuke, PROTECTED_ACTIONS, resolveAction, actionName };
