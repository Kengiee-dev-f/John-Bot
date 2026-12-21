const { AuditLogEvent, EmbedBuilder, Events } = require("discord.js");
const config = require("./config");

const COLORS = { message: 0x5865F2, server: 0x2B2D31, member: 0xFEE75C };
const MAX_FIELD = 1024;

function clip(value, limit = MAX_FIELD) {
  const text = String(value ?? "");
  if (!text) return "(empty)";
  return text.length > limit ? `${text.slice(0, limit - 18)}… [truncated]` : text;
}

async function sendEmbed(guild, channelId, embed) {
  if (!channelId) return;
  const channel = await guild.channels.fetch(channelId).catch(() => null);
  if (!channel?.isTextBased() || !channel.send) return;
  await channel.send({ embeds: [embed], allowedMentions: { parse: [] } }).catch(error => {
    console.error("Logging delivery failed:", error);
  });
}

function baseEmbed(title, color) {
  return new EmbedBuilder().setColor(color).setTitle(title).setTimestamp();
}

async function findMessageDeleteExecutor(guild, message) {
  try {
    const logs = await guild.fetchAuditLogs({ type: AuditLogEvent.MessageDelete, limit: 6 });
    const match = logs.entries.find(entry =>
      entry.target?.id === message.author?.id &&
      entry.extra?.channel?.id === message.channelId &&
      Date.now() - entry.createdTimestamp < 12_000
    );
    return match?.executor || null;
  } catch {
    return null;
  }
}

async function logMessageUpdate(oldMessage, newMessage) {
  if (!newMessage.guild || newMessage.author?.bot) return;
  let before = oldMessage;
  let after = newMessage;
  if (before.partial) before = await before.fetch().catch(() => before);
  if (after.partial) after = await after.fetch().catch(() => after);
  const oldContent = before.content;
  const newContent = after.content;
  if (oldContent === newContent) return;

  const embed = baseEmbed("✏️ Message Edited", COLORS.message)
    .addFields(
      { name: "Edited by", value: after.author ? `<@${after.author.id}> (${after.author.id})` : "Unknown", inline: true },
      { name: "Channel", value: ` <#${after.channelId}> `, inline: true },
      { name: "Message ID", value: after.id, inline: true },
      { name: "Before", value: clip(oldContent) },
      { name: "After", value: clip(newContent) },
    );
  await sendEmbed(after.guild, config.messageLogChannelId, embed);
}

async function logMessageDelete(message) {
  if (!message.guild) return;
  let resolved = message;
  if (resolved.partial) resolved = await resolved.fetch().catch(() => resolved);
  await new Promise(resolve => setTimeout(resolve, 1200));
  const executor = await findMessageDeleteExecutor(message.guild, resolved);
  const embed = baseEmbed("🗑️ Message Deleted", COLORS.message)
    .addFields(
      { name: "Deleted by", value: executor ? `<@${executor.id}> (${executor.id})` : "Unknown / author deleted their own message", inline: true },
      { name: "Message author", value: resolved.author ? `<@${resolved.author.id}> (${resolved.author.id})` : "Unknown", inline: true },
      { name: "Channel", value: `<#${resolved.channelId}>`, inline: true },
      { name: "Message ID", value: resolved.id || "Unknown", inline: true },
      { name: "Content before deletion", value: clip(resolved.content || (resolved.attachments?.size ? "[Attachment or embed; text unavailable]" : "[Content unavailable]")) },
    );
  await sendEmbed(message.guild, config.messageLogChannelId, embed);
}

function auditChanges(entry) {
  if (!entry.changes?.length) return "No detailed changes provided by Discord.";
  return entry.changes.slice(0, 12).map(change => {
    const key = String(change.key || "change");
    const before = change.old !== undefined ? JSON.stringify(change.old) : "—";
    const after = change.new !== undefined ? JSON.stringify(change.new) : "—";
    return `**${key}**\nBefore: ${clip(before, 350)}\nAfter: ${clip(after, 350)}`;
  }).join("\n\n");
}

async function logAuditEntry(entry, guild) {
  if (!guild || !entry) return;
  const memberRoleUpdate = entry.action === AuditLogEvent.MemberRoleUpdate;
  const channelId = memberRoleUpdate ? config.memberRoleLogChannelId : config.serverLogChannelId;
  const actionName = Object.entries(AuditLogEvent).find(([, value]) => value === entry.action)?.[0] || `Audit action ${entry.action}`;
  const target = entry.target;
  const embed = baseEmbed(memberRoleUpdate ? "👤 Member Roles Updated" : `🛠️ Server Log: ${actionName}`, memberRoleUpdate ? COLORS.member : COLORS.server)
    .addFields(
      { name: "Action", value: actionName, inline: true },
      { name: "Performed by", value: entry.executor ? `<@${entry.executor.id}> (${entry.executor.id})` : "Unknown", inline: true },
      { name: "Target", value: target ? `${target.tag || target.name || target.username || "Target"} (${target.id})` : entry.targetId || "Unknown", inline: true },
      { name: "Reason", value: clip(entry.reason || "No reason provided.", 500) },
      { name: "Changes", value: clip(auditChanges(entry), 4000) },
    );
  if (entry.extra?.channel?.id) embed.addFields({ name: "Channel", value: ` <#${entry.extra.channel.id}> `, inline: true });
  await sendEmbed(guild, channelId, embed);
}

function attachLogging(client) {
  client.on(Events.MessageUpdate, (oldMessage, newMessage) => {
    logMessageUpdate(oldMessage, newMessage).catch(error => console.error("Message edit logging error:", error));
  });
  client.on(Events.MessageDelete, message => {
    logMessageDelete(message).catch(error => console.error("Message delete logging error:", error));
  });
  client.on(Events.GuildAuditLogEntryCreate, (entry, guild) => {
    logAuditEntry(entry, guild).catch(error => console.error("Server logging error:", error));
  });
  console.log("Message and server logging loaded.");
}

module.exports = { attachLogging };
