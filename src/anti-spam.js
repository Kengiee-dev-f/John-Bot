const crypto = require("node:crypto");
const config = require("./config");
const db = require("./database");

// Permanent bot owner protection.
const OWNER_ID = "1191814686644117537";

const WINDOW_MS = 10_000;
const CHANNEL_THRESHOLD = 10;
const spamActivity = new Map();
const enforcementInProgress = new Set();

function messageFingerprint(content) {
  return crypto.createHash("sha256").update(content.trim().replace(/\r\n/g, "\n")).digest("hex");
}

async function enforceKick(message, member, fingerprint, channelCount) {
  const key = `${message.guild.id}:${member.id}:${fingerprint}`;
  if (enforcementInProgress.has(key)) return;
  enforcementInProgress.add(key);

  const invite = config.antiSpamInviteUrl;
  const reason = `Anti-Spam: same message sent in ${channelCount} different channels within 10 seconds.`;

  try {
    if (!member.user.bot) {
      await member.send(
        `You were kicked from **${message.guild.name}** because you sent the same message in ${channelCount} different channels within 10 seconds.\n\nThis action was taken automatically by the server's Anti-Spam system. If you are not a bot and want to rejoin, you may use this invitation: ${invite}`
      ).catch(error => console.warn(`Anti-Spam: could not DM ${member.id} before kick:`, error.message));
    }

    await member.kick(reason);
    console.warn(`Anti-Spam: kicked ${member.user.tag} (${member.id}) in ${message.guild.name}. ${reason}`);
  } catch (error) {
    console.error(`Anti-Spam: failed to kick ${member.id}:`, error);
  } finally {
    spamActivity.delete(key);
    enforcementInProgress.delete(key);
  }
}

async function handleMessage(message) {
  if (!message.guild || !message.author || message.author.id === message.client.user.id || message.author.id === OWNER_ID) return;
  if (db.prepare("SELECT 1 FROM trusted_users WHERE guild_id = ? AND user_id = ?").get(message.guild.id, message.author.id)) return;
  if (message.webhookId) return;

  const content = message.content?.trim();
  if (!content) return;

  const fingerprint = messageFingerprint(content);
  const key = `${message.guild.id}:${message.author.id}:${fingerprint}`;
  const now = Date.now();

  // Keep only channel sightings from the rolling 10-second window.
  const channelTimes = spamActivity.get(key) || new Map();
  for (const [channelId, timestamp] of channelTimes) {
    if (now - timestamp > WINDOW_MS) channelTimes.delete(channelId);
  }
  channelTimes.set(message.channelId, now);
  spamActivity.set(key, channelTimes);

  if (channelTimes.size < CHANNEL_THRESHOLD) return;

  const member = message.member || await message.guild.members.fetch(message.author.id).catch(() => null);
  if (!member || member.id === message.guild.ownerId) {
    spamActivity.delete(key);
    return;
  }

  await enforceKick(message, member, fingerprint, channelTimes.size);
}

function attachAntiSpam(client) {
  client.on("messageCreate", message => {
    handleMessage(message).catch(error => console.error("Anti-Spam error:", error));
  });
  console.log("Anti-Spam protection loaded.");
}

module.exports = { attachAntiSpam };
