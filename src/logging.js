const { AuditLogEvent, AttachmentBuilder, EmbedBuilder, Events, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } = require("discord.js");
const db = require("./database");
const { createCanvas } = require("@napi-rs/canvas");
const config = require("./config");

const COLORS = { message: 0x5865F2, server: 0x2B2D31, member: 0xFEE75C };
const MAX_FIELD = 1024;
db.exec(`
  CREATE TABLE IF NOT EXISTS log_translation_snapshots (
    message_id TEXT PRIMARY KEY, guild_id TEXT NOT NULL, embed_json TEXT NOT NULL, created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS log_translation_requests (
    message_id TEXT NOT NULL, user_id TEXT NOT NULL, language TEXT NOT NULL, created_at INTEGER NOT NULL,
    PRIMARY KEY (message_id, user_id)
  );
`);
const LANGUAGES = [
  ["pl","Polski"],["de","Deutsch"],["fr","Français"],["uk","Українська"],["ru","Русский"],
  ["zh-CN","中文"],["es","Español"],["pt","Português"],["it","Italiano"],["ja","日本語"],["ko","한국어"],["nl","Nederlands"]
];
const WORDS = {
  pl: {"Server log":"Log serwera","Message log":"Log wiadomości","Message edited":"Edytowano wiadomość","Message deleted":"Usunięto wiadomość","What happened?":"Co się stało?","Who performed it?":"Kto wykonał?","Target":"Obiekt","Technical Log · Event":"Log techniczny · Zdarzenie","Technical Log · Executor ID":"Log techniczny · ID wykonawcy","Technical Log · Target ID":"Log techniczny · ID obiektu","Technical Log · Raw JSON":"Log techniczny · Surowy JSON","Reason":"Powód","Channel":"Kanał","User":"Użytkownik","Before":"Przed","After":"Po","No reason provided.":"No reason provided.","Unknown executor":"Unknown executor","Request Other Language":"Poproś o inny język"},
  de: {"Server log":"Serverprotokoll","Message log":"Nachrichtenprotokoll","Message edited":"Nachricht bearbeitet","Message deleted":"Nachricht gelöscht","What happened?":"Was ist passiert?","Who performed it?":"Wer hat es ausgeführt?","Target":"Ziel","Technical Log · Event":"Technisches Protokoll · Ereignis","Technical Log · Executor ID":"Technisches Protokoll · Ausführer-ID","Technical Log · Target ID":"Technisches Protokoll · Ziel-ID","Technical Log · Raw JSON":"Technisches Protokoll · Rohes JSON","Reason":"Grund","Channel":"Kanal","User":"Benutzer","Before":"Vorher","After":"Nachher","No reason provided.":"Kein Grund angegeben.","Unknown executor":"Unbekannter Ausführer","Request Other Language":"Andere Sprache anfordern"},
  fr: {"Server log":"Journal du serveur","Message log":"Journal des messages","Message edited":"Message modifié","Message deleted":"Message supprimé","What happened?":"Que s’est-il passé ?","Who performed it?":"Qui a effectué l’action ?","Target":"Cible","Technical Log · Event":"Journal technique · Événement","Technical Log · Executor ID":"Journal technique · ID de l’auteur","Technical Log · Target ID":"Journal technique · ID de la cible","Technical Log · Raw JSON":"Journal technique · JSON brut","Reason":"Motif","Channel":"Salon","User":"Utilisateur","Before":"Avant","After":"Après","No reason provided.":"Aucun motif fourni.","Unknown executor":"Auteur inconnu","Request Other Language":"Demander une autre langue"},
  uk: {"Server log":"Журнал сервера","Message log":"Журнал повідомлень","Message edited":"Повідомлення відредаговано","Message deleted":"Повідомлення видалено","What happened?":"Що сталося?","Who performed it?":"Хто виконав дію?","Target":"Об’єкт","Technical Log · Event":"Технічний журнал · Подія","Technical Log · Executor ID":"Технічний журнал · ID виконавця","Technical Log · Target ID":"Технічний журнал · ID об’єкта","Technical Log · Raw JSON":"Технічний журнал · Необроблений JSON","Reason":"Причина","Channel":"Канал","User":"Користувач","Before":"До","After":"Після","No reason provided.":"Причину не вказано.","Unknown executor":"Невідомий виконавець","Request Other Language":"Запросити іншу мову"},
  ru: {"Server log":"Журнал сервера","Message log":"Журнал сообщений","Message edited":"Сообщение изменено","Message deleted":"Сообщение удалено","What happened?":"Что произошло?","Who performed it?":"Кто выполнил действие?","Target":"Объект","Technical Log · Event":"Технический журнал · Событие","Technical Log · Executor ID":"Технический журнал · ID исполнителя","Technical Log · Target ID":"Технический журнал · ID объекта","Technical Log · Raw JSON":"Технический журнал · Исходный JSON","Reason":"Причина","Channel":"Канал","User":"Пользователь","Before":"До","After":"После","No reason provided.":"Причина не указана.","Unknown executor":"Неизвестный исполнитель","Request Other Language":"Запросить другой язык"},
  "zh-CN": {"Server log":"服务器日志","Message log":"消息日志","Message edited":"消息已编辑","Message deleted":"消息已删除","What happened?":"发生了什么？","Who performed it?":"执行者","Target":"目标","Technical Log · Event":"技术日志 · 事件","Technical Log · Executor ID":"技术日志 · 执行者 ID","Technical Log · Target ID":"技术日志 · 目标 ID","Technical Log · Raw JSON":"技术日志 · 原始 JSON","Reason":"原因","Channel":"频道","User":"用户","Before":"之前","After":"之后","No reason provided.":"未提供原因。","Unknown executor":"未知执行者","Request Other Language":"请求其他语言"},
  es: {"Server log":"Registro del servidor","Message log":"Registro de mensajes","Message edited":"Mensaje editado","Message deleted":"Mensaje eliminado","What happened?":"¿Qué ha pasado?","Who performed it?":"¿Quién realizó la acción?","Target":"Objetivo","Technical Log · Event":"Registro técnico · Evento","Technical Log · Executor ID":"Registro técnico · ID del autor","Technical Log · Target ID":"Registro técnico · ID del objetivo","Technical Log · Raw JSON":"Registro técnico · JSON sin procesar","Reason":"Motivo","Channel":"Canal","User":"Usuario","Before":"Antes","After":"Después","No reason provided.":"No se indicó ningún motivo.","Unknown executor":"Autor desconocido","Request Other Language":"Solicitar otro idioma"},
  pt: {"Server log":"Registo do servidor","Message log":"Registo de mensagens","Message edited":"Mensagem editada","Message deleted":"Mensagem eliminada","What happened?":"O que aconteceu?","Who performed it?":"Quem realizou a ação?","Target":"Alvo","Technical Log · Event":"Registo técnico · Evento","Technical Log · Executor ID":"Registo técnico · ID do autor","Technical Log · Target ID":"Registo técnico · ID do alvo","Technical Log · Raw JSON":"Registo técnico · JSON bruto","Reason":"Motivo","Channel":"Canal","User":"Utilizador","Before":"Antes","After":"Depois","No reason provided.":"Nenhum motivo indicado.","Unknown executor":"Autor desconhecido","Request Other Language":"Pedir outro idioma"},
  it: {"Server log":"Registro del server","Message log":"Registro dei messaggi","Message edited":"Messaggio modificato","Message deleted":"Messaggio eliminato","What happened?":"Che cosa è successo?","Who performed it?":"Chi ha eseguito l’azione?","Target":"Obiettivo","Technical Log · Event":"Registro tecnico · Evento","Technical Log · Executor ID":"Registro tecnico · ID esecutore","Technical Log · Target ID":"Registro tecnico · ID obiettivo","Technical Log · Raw JSON":"Registro tecnico · JSON grezzo","Reason":"Motivo","Channel":"Canale","User":"Utente","Before":"Prima","After":"Dopo","No reason provided.":"Nessun motivo indicato.","Unknown executor":"Esecutore sconosciuto","Request Other Language":"Richiedi un’altra lingua"},
  ja: {"Server log":"サーバーログ","Message log":"メッセージログ","Message edited":"メッセージを編集しました","Message deleted":"メッセージを削除しました","What happened?":"何が起きましたか？","Who performed it?":"実行者","Target":"対象","Technical Log · Event":"技術ログ · イベント","Technical Log · Executor ID":"技術ログ · 実行者 ID","Technical Log · Target ID":"技術ログ · 対象 ID","Technical Log · Raw JSON":"技術ログ · 生の JSON","Reason":"理由","Channel":"チャンネル","User":"ユーザー","Before":"変更前","After":"変更後","No reason provided.":"理由は指定されていません。","Unknown executor":"不明な実行者","Request Other Language":"他の言語をリクエスト"},
  ko: {"Server log":"서버 로그","Message log":"메시지 로그","Message edited":"메시지 수정됨","Message deleted":"메시지 삭제됨","What happened?":"무슨 일이 있었나요?","Who performed it?":"실행한 사람","Target":"대상","Technical Log · Event":"기술 로그 · 이벤트","Technical Log · Executor ID":"기술 로그 · 실행자 ID","Technical Log · Target ID":"기술 로그 · 대상 ID","Technical Log · Raw JSON":"기술 로그 · 원시 JSON","Reason":"사유","Channel":"채널","User":"사용자","Before":"이전","After":"이후","No reason provided.":"사유가 제공되지 않았습니다.","Unknown executor":"알 수 없는 실행자","Request Other Language":"다른 언어 요청"},
  nl: {"Server log":"Serverlogboek","Message log":"Berichtenlogboek","Message edited":"Bericht bewerkt","Message deleted":"Bericht verwijderd","What happened?":"Wat is er gebeurd?","Who performed it?":"Wie heeft dit uitgevoerd?","Target":"Doel","Technical Log · Event":"Technisch logboek · Gebeurtenis","Technical Log · Executor ID":"Technisch logboek · Uitvoerder-ID","Technical Log · Target ID":"Technisch logboek · Doel-ID","Technical Log · Raw JSON":"Technisch logboek · Ruwe JSON","Reason":"Reden","Channel":"Kanaal","User":"Gebruiker","Before":"Voor","After":"Na","No reason provided.":"Geen reden opgegeven.","Unknown executor":"Onbekende uitvoerder","Request Other Language":"Andere taal aanvragen"}
};
function localize(value, language) {
  let result = String(value ?? "");
  const dictionary = WORDS[language] || {};
  for (const [english, translated] of Object.entries(dictionary)) result = result.split(english).join(translated);
  return result;
}
async function handleLogTranslationInteraction(interaction) {
  if (interaction.isButton() && interaction.customId.startsWith("loglang:")) {
    const messageId = interaction.customId.slice("loglang:".length);
    const exists = db.prepare("SELECT 1 FROM log_translation_snapshots WHERE message_id = ?").get(messageId);
    if (!exists) { await interaction.reply({ content: "This log is no longer available for translation.", ephemeral: true }); return true; }
    const menu = new StringSelectMenuBuilder().setCustomId("loglangselect:" + messageId).setPlaceholder("Choose a language").addOptions(
      LANGUAGES.map(([value,label]) => ({label,value}))
    );
    await interaction.reply({ content: "Choose the language for this log. You can request one translation per log.", components: [new ActionRowBuilder().addComponents(menu)], ephemeral: true });
    return true;
  }
  if (interaction.isStringSelectMenu() && interaction.customId.startsWith("loglangselect:")) {
    const messageId = interaction.customId.slice("loglangselect:".length);
    const language = interaction.values[0];
    const prior = db.prepare("SELECT language FROM log_translation_requests WHERE message_id = ? AND user_id = ?").get(messageId, interaction.user.id);
    if (prior) {
      const previous = LANGUAGES.find(([code]) => code === prior.language)?.[1] || prior.language;
      await interaction.update({ content: "You have already requested this log in **" + previous + "**. Each person can request one language per log.", components: [] });
      return true;
    }
    const snapshot = db.prepare("SELECT embed_json FROM log_translation_snapshots WHERE message_id = ?").get(messageId);
    if (!snapshot) { await interaction.update({ content: "This log is no longer available for translation.", components: [] }); return true; }
    db.prepare("INSERT INTO log_translation_requests (message_id,user_id,language,created_at) VALUES (?,?,?,?)").run(messageId, interaction.user.id, language, Date.now());
    const raw = JSON.parse(snapshot.embed_json);
    const translated = new EmbedBuilder()
      .setColor(raw.color ?? COLORS.server)
      .setTitle(localize(raw.title, language))
      .setDescription(localize(raw.description, language))
      .setTimestamp(raw.timestamp ? new Date(raw.timestamp) : new Date());
    for (const field of (raw.fields || [])) translated.addFields({ name: localize(field.name, language), value: localize(field.value, language), inline: Boolean(field.inline) });
    if (raw.footer?.text) translated.setFooter({ text: localize(raw.footer.text, language) });
    await interaction.update({ content: "Translated log · " + (LANGUAGES.find(([code]) => code === language)?.[1] || language), embeds: [translated], components: [] });
    return true;
  }
  return false;
}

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
  const sent = await channel.send({
    embeds: [embed],
    files,
    components: [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("loglang:PENDING").setLabel("Request Other Language").setStyle(ButtonStyle.Secondary)
    )],
    allowedMentions: { parse: [] },
  }).catch(error => {
    console.error("Logging delivery failed:", error);
    return null;
  });
  if (!sent) return;
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("loglang:" + sent.id).setLabel("Request Other Language").setStyle(ButtonStyle.Secondary)
  );
  await sent.edit({ components: [row] }).catch(error => console.error("Could not attach translation button:", error));
  db.prepare("INSERT OR REPLACE INTO log_translation_snapshots (message_id,guild_id,embed_json,created_at) VALUES (?,?,?,?)")
    .run(sent.id, guild.id, JSON.stringify(embed.toJSON()), Date.now());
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

  const embed = baseEmbed("✏️ Message Edited", COLORS.message)
    .setDescription("**What happened?** The message author edited their message.")
    .addFields(
      { name: "Technical Log · Event", value: "MESSAGE_UPDATE", inline: true },
      { name: "Technical Log · User ID", value: after.author?.id || "Unknown", inline: true },
      { name: "Technical Log · Message ID", value: after.id || "Unknown", inline: true },
      { name: "User", value: after.author ? "<@" + after.author.id + ">" : "Unknown", inline: true },
      { name: "Channel", value: "<#" + after.channelId + ">", inline: true },
      { name: "Content Before Edit", value: clip(before.content) },
      { name: "Content After Edit", value: clip(after.content) },
    );
  await sendEmbed(after.guild, config.messageLogChannelId, embed);
}

async function logMessageDelete(message) {
  if (!message.guild) return;
  let resolved = message;
  if (resolved.partial) resolved = await resolved.fetch().catch(() => resolved);
  await new Promise(resolve => setTimeout(resolve, 1200));
  const executor = await findMessageDeleteExecutor(message.guild, resolved);
  const authorText = resolved.author ? "<@" + resolved.author.id + ">" : "unknown author";
  const deletedBy = executor ? "<@" + executor.id + ">" : "Could not determine (the author may have deleted it)";
  const embed = baseEmbed("🗑️ Message Deleted", COLORS.message)
    .setDescription("**What happened?** The message from " + authorText + " was deleted.")
    .addFields(
      { name: "Technical Log · Event", value: "MESSAGE_DELETE", inline: true },
      { name: "Technical Log · Executor ID", value: executor?.id || "Unknown", inline: true },
      { name: "Technical Log · Message ID", value: resolved.id || "Unknown", inline: true },
      { name: "Deleted By", value: deletedBy, inline: true },
      { name: "Message Author", value: authorText, inline: true },
      { name: "Channel", value: "<#" + resolved.channelId + ">", inline: true },
      { name: "Message Content", value: clip(resolved.content || (resolved.attachments?.size ? "[Attachment or embed; content unavailable]" : "[Content unavailable]")) },
    );
  await sendEmbed(message.guild, config.messageLogChannelId, embed);
}

const CHANGE_LABELS = {
  name: "Name",
  color: "Color",
  hoist: "Display Separately",
  mentionable: "Mentionable",
  permissions: "Permissions",
  position: "Position",
  topic: "Topic",
  nsfw: "NSFW",
  bitrate: "Bitrate",
  user_limit: "User Limit",
  rate_limit_per_user: "Slowmode",
  parent_id: "Category",
  icon: "Icon",
  nick: "Nickname",
  mute: "Muted",
  deaf: "Deafened",
  allow: "Allowed Permissions",
  deny: "Denied Permissions",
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
  if (value === undefined || value === null) return "none";
  if (key === "color") return colorHex(value) || String(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return clip(typeof value === "object" ? safeJson(value) : value, 350);
}

function buildHumanSummary(actionName, changes) {
  if (!changes?.length) {
    const descriptions = {
      GuildUpdate: "Server settings were updated.",
      ChannelCreate: "A new channel was created.",
      ChannelDelete: "A channel was deleted.",
      RoleCreate: "A new role was created.",
      RoleDelete: "A role was deleted.",
      MemberKick: "A member was kicked from the server.",
      MemberBanAdd: "A member was banned.",
      MemberBanRemove: "A member was unbanned.",
      WebhookCreate: "A webhook was created.",
      WebhookDelete: "A webhook was deleted.",
      InviteCreate: "An invite was created.",
      InviteDelete: "An invite was deleted.",
    };
    return descriptions[actionName] || "Action performed: " + actionName + ".";
  }
  return changes.slice(0, 8).map(change => {
    const key = String(change.key || "change");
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
    ctx.fillText(hex || "NOT SET", x, 215);
  }

  swatch(35, "BEFORE", oldHex);
  swatch(405, "AFTER", newHex);
  return new AttachmentBuilder(canvas.toBuffer("image/png"), { name: "role-color-preview.png" });
}

async function logAuditEntry(entry, guild) {
  if (!guild || !entry) return;
  const memberRoleUpdate = entry.action === AuditLogEvent.MemberRoleUpdate;
  const channelId = memberRoleUpdate ? config.memberRoleLogChannelId : config.serverLogChannelId;
  const actionName = Object.entries(AuditLogEvent).find(([, value]) => value === entry.action)?.[0] || "AuditAction_" + entry.action;
  const target = entry.target;
  const targetName = target?.tag || target?.name || target?.username || "Unknown target";
  const changes = entry.changes || [];
  const preview = createColorPreview(changes);
  const embed = baseEmbed(memberRoleUpdate ? "👤 Member Role Update" : "🛠️ " + actionName, memberRoleUpdate ? COLORS.member : COLORS.server)
    .setDescription(
      "**What happened?**\n" + buildHumanSummary(actionName, changes) +
      "\n\n**Who performed it?** " + (entry.executor ? "<@" + entry.executor.id + ">" : "Unknown executor") +
      "\n**Target:** " + targetName
    )
    .addFields(
      { name: "Technical Log · Event", value: actionName, inline: true },
      { name: "Technical Log · Executor ID", value: entry.executor?.id || "Unknown", inline: true },
      { name: "Technical Log · Target ID", value: target?.id || entry.targetId || "Unknown", inline: true },
      { name: "Technical Log · Raw JSON", value: buildTechnicalLog(entry, actionName) },
      { name: "Reason", value: clip(entry.reason || "No reason provided.", 500) },
    );
  if (entry.extra?.channel?.id) embed.addFields({ name: "Channel", value: "<#" + entry.extra.channel.id + ">", inline: true });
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

module.exports = { attachLogging, handleLogTranslationInteraction };
