const { AuditLogEvent, Events } = require("discord.js");
const storage = require("./storage");

const OWNER_USER_ID = "1191814686644117537";
const PROTECTED_ACTIONS = new Set([
  AuditLogEvent.ChannelCreate,
  AuditLogEvent.ChannelUpdate,
  AuditLogEvent.ChannelDelete,
]);
const TEN_MINUTES = 10 * 60 * 1000;
const activePunishments = new Set();
const unbanTimers = new Map();
const seenAuditEntries = new Set();

function actionName(action) {
  if (action === AuditLogEvent.ChannelCreate) return "channel/category creation";
  if (action === AuditLogEvent.ChannelUpdate) return "channel/category edit";
  if (action === AuditLogEvent.ChannelDelete) return "channel/category deletion";
  return "protected channel action";
}

async function sendAlert(guild, config, content) {
  if (!config.alertChannelId) return;
  const channel = await guild.channels.fetch(config.alertChannelId).catch(() => null);
  if (channel?.isTextBased()) {
    await channel.send({ content }).catch(error => console.error("[Anti-Nuke] Alert failed:", error));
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
    await sendAlert(guild, config, `The 10-minute ban for <@${record.userId}> expired; unban processed.`);
  } catch (error) {
    console.error(`[Anti-Nuke] Unban failed for ${record.userId}:`, error);
    const config = await storage.getGuildConfig(record.guildId);
    await sendAlert(guild, config, `⚠️ Automatic unban failed for <@${record.userId}>. Check permissions and role hierarchy.`);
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
    await sendAlert(guild, config, `🚨 Permanent ban: <@${executorId}>. ${reason}`);
    return;
  }

  record.occurrences = 1;
  record.unbanAt = Date.now() + TEN_MINUTES;
  record.lastReason = reason;
  await storage.saveIncident(guild.id, executorId, record);
  await guild.members.ban(executorId, {
    reason: `John-Bot Anti-Nuke: first incident, 10-minute ban. ${reason}`,
    deleteMessageSeconds: 0,
  });
  scheduleUnban(guild.client, record);
  await sendAlert(guild, config, `🛡️ <@${executorId}> received a 10-minute ban. ${reason}`.replace("<@$", "<@"));
}

async function onAuditLogEntry(entry, guild) {
  await storage.ensureReady();
  if (!PROTECTED_ACTIONS.has(entry.action)) return;
  if (seenAuditEntries.has(entry.id)) return;
  seenAuditEntries.add(entry.id);
  if (seenAuditEntries.size > 5000) seenAuditEntries.clear();

  const executorId = entry.executorId;
  if (!executorId || executorId === guild.client.user.id || executorId === OWNER_USER_ID || executorId === guild.ownerId) return;

  const config = await storage.getGuildConfig(guild.id);
  if (!config.antiNukeEnabled || config.trustedUserIds.includes(executorId)) return;

  // Audit-log events arrive after Discord applies the underlying action.
  const key = `${guild.id}:${executorId}`;
  if (activePunishments.has(key)) return;
  activePunishments.add(key);
  try {
    await punish(guild, executorId, entry, config);
  } catch (error) {
    console.error("[Anti-Nuke] Immediate response failed:", error);
    await sendAlert(guild, config, `⚠️ Response failed for <@${executorId}>. Check bot permissions and role hierarchy.`);
  } finally {
    activePunishments.delete(key);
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

module.exports = { installAntiNuke };
