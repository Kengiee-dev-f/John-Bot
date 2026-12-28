const fs = require("node:fs/promises");
const path = require("node:path");
const { AuditLogEvent, Events } = require("discord.js");

const PROTECTED_ACTIONS = new Set([
  AuditLogEvent.ChannelCreate,
  AuditLogEvent.ChannelUpdate,
  AuditLogEvent.ChannelDelete,
]);
const DATA_DIR = path.join(process.cwd(), "data");
const STATE_FILE = path.join(DATA_DIR, "anti-nuke-state.json");
const TEN_MINUTES = 10 * 60 * 1000;

let state = { users: {} };
let writeQueue = Promise.resolve();
let stateReady;
const activePunishments = new Set();
const unbanTimers = new Map();

async function persist() {
  writeQueue = writeQueue.then(async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const temporary = `${STATE_FILE}.tmp`;
    await fs.writeFile(temporary, JSON.stringify(state, null, 2), "utf8");
    await fs.rename(temporary, STATE_FILE);
  });
  return writeQueue;
}

async function loadState() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    const parsed = JSON.parse(await fs.readFile(STATE_FILE, "utf8"));
    if (parsed && typeof parsed === "object" && parsed.users) state = parsed;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

function trustedIds() {
  return new Set((process.env.TRUSTED_USER_IDS || "")
    .split(",").map(value => value.trim()).filter(Boolean));
}

function actionName(action) {
  if (action === AuditLogEvent.ChannelCreate) return "channel/category creation";
  if (action === AuditLogEvent.ChannelUpdate) return "channel/category edit";
  if (action === AuditLogEvent.ChannelDelete) return "channel/category deletion";
  return "protected channel action";
}

async function sendAlert(guild, content) {
  const channelId = process.env.ANTI_NUKE_ALERT_CHANNEL_ID;
  if (!channelId) return;
  const channel = await guild.channels.fetch(channelId).catch(() => null);
  if (channel?.isTextBased()) {
    await channel.send({ content }).catch(error => console.error("[Anti-Nuke] Alert failed:", error));
  }
}

async function processUnban(guild, userId, record) {
  if (!record.unbanAt || record.unbanAt > Date.now()) return;
  try {
    await guild.bans.remove(userId, "John-Bot Anti-Nuke: 10-minute temporary ban expired");
    record.unbanAt = null;
    await persist();

    const inviteUrl = process.env.ANTI_NUKE_INVITE_URL;
    if (inviteUrl) {
      const user = await guild.client.users.fetch(userId).catch(() => null);
      await user?.send(`Your 10-minute temporary ban from **${guild.name}** has expired. Rejoin: ${inviteUrl}`).catch(() => null);
    }
    await sendAlert(guild, `The 10-minute ban for ${userId} expired; unban processed.`);
  } catch (error) {
    console.error(`[Anti-Nuke] Unban failed for ${userId}:`, error);
    await sendAlert(guild, `⚠️ Automatic unban failed for ${userId}. Check permissions and role hierarchy.`);
  }
}

function scheduleUnban(client, userId, record) {
  const oldTimer = unbanTimers.get(userId);
  if (oldTimer) clearTimeout(oldTimer);
  if (!record.unbanAt) return;
  const delay = Math.max(0, record.unbanAt - Date.now());
  const timer = setTimeout(() => {
    const guild = client.guilds.cache.get(record.guildId);
    if (guild) void processUnban(guild, userId, record);
  }, Math.min(delay, 2_147_000_000));
  timer.unref?.();
  unbanTimers.set(userId, timer);
}

async function resumePendingUnbans(client) {
  for (const [userId, record] of Object.entries(state.users)) {
    if (!record.unbanAt) continue;
    if (record.unbanAt <= Date.now()) {
      const guild = client.guilds.cache.get(record.guildId);
      if (guild) await processUnban(guild, userId, record);
    } else {
      scheduleUnban(client, userId, record);
    }
  }
}

async function punish(guild, executorId, entry) {
  const record = state.users[executorId] || { occurrences: 0, unbanAt: null };
  const reason = `Untrusted executor performed ${actionName(entry.action)} (audit entry ${entry.id}).`;

  if (record.occurrences >= 1) {
    await guild.members.ban(executorId, {
      reason: `John-Bot Anti-Nuke: repeated incident. ${reason}`,
      deleteMessageSeconds: 0,
    });
    record.occurrences = 2;
    record.unbanAt = null;
    record.lastReason = reason;
    record.guildId = guild.id;
    state.users[executorId] = record;
    await persist();
    await sendAlert(guild, `🚨 Permanent ban: <@${executorId}>. ${reason}`);
    return;
  }

  record.occurrences = 1;
  record.unbanAt = Date.now() + TEN_MINUTES;
  record.lastReason = reason;
  record.guildId = guild.id;
  state.users[executorId] = record;
  await persist();

  await guild.members.ban(executorId, {
    reason: `John-Bot Anti-Nuke: first incident, 10-minute ban. ${reason}`,
    deleteMessageSeconds: 0,
  });
  scheduleUnban(guild.client, executorId, record);
  await sendAlert(guild, `🛡️ <@${executorId}> received a 10-minute ban. ${reason}`);
}

async function onAuditLogEntry(entry, guild) {
  await stateReady;
  if (process.env.ANTI_NUKE_ENABLED !== "true") return;
  if (!PROTECTED_ACTIONS.has(entry.action)) return;

  const executorId = entry.executorId;
  if (!executorId || executorId === guild.client.user.id) return;
  if (executorId === guild.ownerId || trustedIds().has(executorId)) return;

  // Discord sends this audit-log event after the underlying action; the bot cannot
  // guarantee prevention before Discord applies the original change.
  const key = `${guild.id}:${executorId}`;
  if (activePunishments.has(key)) return;
  activePunishments.add(key);
  try {
    await punish(guild, executorId, entry);
  } catch (error) {
    console.error("[Anti-Nuke] Immediate response failed:", error);
    await sendAlert(guild, `⚠️ Response failed for ${executorId}. Check bot permissions and role hierarchy.`);
  } finally {
    activePunishments.delete(key);
  }
}

function installAntiNuke(client) {
  stateReady = loadState();
  stateReady.catch(error => console.error("[Anti-Nuke] State initialization failed:", error));

  client.once(Events.ClientReady, () => {
    void stateReady.then(() => resumePendingUnbans(client));
  });
  client.on(Events.GuildAuditLogEntryCreate, (entry, guild) => {
    void onAuditLogEntry(entry, guild);
  });
}

module.exports = { installAntiNuke };
