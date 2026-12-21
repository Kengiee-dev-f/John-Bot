const { AuditLogEvent, AttachmentBuilder, EmbedBuilder, Events } = require("discord.js");
const { createCanvas } = require("@napi-rs/canvas");
const config = require("./config");

const COLORS = { message: 0x5865F2, server: 0x2B2D31, member: 0xFEE75C };
const MAX_FIELD = 1024;

function clip(value, limit = MAX_FIELD) {
  const text = String(value ?? "");
  if (!text) return "(empty)";
  return text.length > limit ? text.slice(0, limit - 18) + "… [truncated]" : text;
}

function safeJson(value) {
  try {
    return JSON.stringify(value, (_key, item) => typeof item === "bigint" ? item.toString() : item) ?? String(value);
  } catch {
    return String(value);
  }
}

async function sendEmbed(guild, channelId, embed, files = []) {
  if (!channelId) return;
  const channel = await guild.channels.fetch(channelId).catch(() => null);
  if (!channel?.isTextBased() || !channel.send) return;
  await channel.send({ embeds: [embed], files, allowedMentions: { parse: [] } }).catch(error => {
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
  if (before.content === after.content) return;

  const embed = baseEmbed("✏️ Edycja wiadomości", COLORS.message)
    .setDescription("**Co się stało?** Autor edytował swoją wiadomość.")
    .addFields(
      { name: "Technical Log · Event", value: "MESSAGE_UPDATE", inline: true },
      { name: "Technical Log · User ID", value: after.author?.id || "Unknown", inline: true },
      { name: "Technical Log · Message ID", value: after.id || "Unknown", inline: true },
      { name: "Użytkownik", value: after.author ? "<@" + after.author.id + ">" : "Nieznany", inline: true },
      { name: "Kanał", value: "<#" + after.channelId + ">", inline: true },
      { name: "Treść przed zmianą", value: clip(before.content) },
      { name: "Treść po zmianie", value: clip(after.content) },
    );
  await sendEmbed(after.guild, config.messageLogChannelId, embed);
}

async function logMessageDelete(message) {
  if (!message.guild) return;
  let resolved = message;
  if (resolved.partial) resolved = await resolved.fetch().catch(() => resolved);
  await new Promise(resolve => setTimeout(resolve, 1200));
  const executor = await findMessageDeleteExecutor(message.guild, resolved);
  const authorText = resolved.author ? "<@" + resolved.author.id + ">" : "nieznanego autora";
  const deletedBy = executor ? "<@" + executor.id + ">" : "Nie udało się ustalić (możliwe, że autor usunął sam)";
  const embed = baseEmbed("🗑️ Usunięcie wiadomości", COLORS.message)
    .setDescription("**Co się stało?** Wiadomość użytkownika " + authorText + " została usunięta.")
    .addFields(
      { name: "Technical Log · Event", value: "MESSAGE_DELETE", inline: true },
      { name: "Technical Log · Executor ID", value: executor?.id || "Unknown", inline: true },
      { name: "Technical Log · Message ID", value: resolved.id || "Unknown", inline: true },
      { name: "Usunął", value: deletedBy, inline: true },
      { name: "Autor wiadomości", value: authorText, inline: true },
      { name: "Kanał", value: "<#" + resolved.channelId + ">", inline: true },
      { name: "Treść przed usunięciem", value: clip(resolved.content || (resolved.attachments?.size ? "[Załącznik lub embed; treść niedostępna]" : "[Treść niedostępna]")) },
    );
  await sendEmbed(message.guild, config.messageLogChannelId, embed);
}

const CHANGE_LABELS = {
  name: "Nazwa",
  color: "Kolor",
  hoist: "Wyświetlanie osobno na liście",
  mentionable: "Możliwość oznaczania",
  permissions: "Uprawnienia",
  position: "Pozycja",
  topic: "Temat",
  nsfw: "Oznaczenie NSFW",
  bitrate: "Bitrate",
  user_limit: "Limit użytkowników",
  rate_limit_per_user: "Slowmode",
  parent_id: "Kategoria",
  icon: "Ikona",
  nick: "Pseudonim",
  mute: "Wyciszenie",
  deaf: "Ogłuszenie",
  allow: "Dozwolone uprawnienia",
  deny: "Zablokowane uprawnienia",
};

function colorHex(value) {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 0xFFFFFF) {
    return "#" + value.toString(16).padStart(6, "0").toUpperCase();
  }
  if (typeof value === "string" && /^#?[0-9a-f]{6}$/i.test(value)) {
    return "#" + value.replace("#", "").toUpperCase();
  }
  return null;
}

function readableValue(key, value) {
  if (value === undefined || value === null) return "brak";
  if (key === "color") return colorHex(value) || String(value);
  if (typeof value === "boolean") return value ? "Tak" : "Nie";
  return clip(typeof value === "object" ? safeJson(value) : value, 350);
}

function buildHumanSummary(actionName, changes) {
  if (!changes?.length) {
    const descriptions = {
      GuildUpdate: "Zmieniono ustawienia serwera.",
      ChannelCreate: "Utworzono nowy kanał.",
      ChannelDelete: "Usunięto kanał.",
      RoleCreate: "Utworzono nową rolę.",
      RoleDelete: "Usunięto rolę.",
      MemberKick: "Wyrzucono użytkownika z serwera.",
      MemberBanAdd: "Zbanowano użytkownika.",
      MemberBanRemove: "Zdjęto bana użytkownikowi.",
      WebhookCreate: "Utworzono webhook.",
      WebhookDelete: "Usunięto webhook.",
      InviteCreate: "Utworzono zaproszenie.",
      InviteDelete: "Usunięto zaproszenie.",
    };
    return descriptions[actionName] || "Wykonano działanie: " + actionName + ".";
  }
  return changes.slice(0, 8).map(change => {
    const key = String(change.key || "zmiana");
    const label = CHANGE_LABELS[key] || key.replaceAll("_", " ");
    return "• **" + label + ":** " + readableValue(key, change.old) + " → " + readableValue(key, change.new);
  }).join("\n");
}

function buildTechnicalLog(entry, actionName) {
  const details = {
    event: actionName,
    audit_log_id: entry.id,
    executor_id: entry.executor?.id || null,
    target_id: entry.target?.id || entry.targetId || null,
    reason: entry.reason || null,
    changes: (entry.changes || []).map(change => ({
      key: change.key,
      old: change.old,
      new: change.new,
    })),
  };
  const fence = String.fromCharCode(96).repeat(3);
  return clip(fence + "json\n" + JSON.stringify(details, (_key, value) =>
    typeof value === "bigint" ? value.toString() : value, 2) + "\n" + fence, 1000);
}

function createColorPreview(changes) {
  const change = changes?.find(item => item.key === "color");
  if (!change) return null;
  const oldHex = colorHex(change.old);
  const newHex = colorHex(change.new);
  if (!oldHex && !newHex) return null;

  const canvas = createCanvas(760, 230);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#202225";
  ctx.fillRect(0, 0, 760, 230);

  function swatch(x, label, hex) {
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "bold 25px Arial";
    ctx.fillText(label, x, 38);
    ctx.fillStyle = "#2F3136";
    ctx.fillRect(x, 55, 320, 125);
    ctx.fillStyle = hex || "#777777";
    ctx.fillRect(x + 8, 63, 304, 109);
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 8, 63, 304, 109);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "bold 20px Arial";
    ctx.fillText(hex || "BRAK / NIEUSTAWIONY", x, 215);
  }

  swatch(35, "PRZED ZMIANĄ", oldHex);
  swatch(405, "PO ZMIANIE", newHex);
  return new AttachmentBuilder(canvas.toBuffer("image/png"), { name: "role-color-preview.png" });
}

async function logAuditEntry(entry, guild) {
  if (!guild || !entry) return;
  const memberRoleUpdate = entry.action === AuditLogEvent.MemberRoleUpdate;
  const channelId = memberRoleUpdate ? config.memberRoleLogChannelId : config.serverLogChannelId;
  const actionName = Object.entries(AuditLogEvent).find(([, value]) => value === entry.action)?.[0] || "AuditAction_" + entry.action;
  const target = entry.target;
  const targetName = target?.tag || target?.name || target?.username || "Nieznany obiekt";
  const changes = entry.changes || [];
  const preview = createColorPreview(changes);
  const embed = baseEmbed(memberRoleUpdate ? "👤 Zmiana ról użytkownika" : "🛠️ " + actionName, memberRoleUpdate ? COLORS.member : COLORS.server)
    .setDescription(
      "**Co się stało?**\n" + buildHumanSummary(actionName, changes) +
      "\n\n**Kto wykonał?** " + (entry.executor ? "<@" + entry.executor.id + ">" : "Nieznany wykonawca") +
      "\n**Czego dotyczy?** " + targetName
    )
    .addFields(
      { name: "Technical Log · Event", value: actionName, inline: true },
      { name: "Technical Log · Executor ID", value: entry.executor?.id || "Unknown", inline: true },
      { name: "Technical Log · Target ID", value: target?.id || entry.targetId || "Unknown", inline: true },
      { name: "Technical Log · Raw JSON", value: buildTechnicalLog(entry, actionName) },
      { name: "Powód", value: clip(entry.reason || "Nie podano powodu.", 500) },
    );
  if (entry.extra?.channel?.id) embed.addFields({ name: "Kanał", value: "<#" + entry.extra.channel.id + ">", inline: true });
  const files = preview ? [preview] : [];
  if (preview) embed.setImage("attachment://role-color-preview.png");
  await sendEmbed(guild, channelId, embed, files);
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
