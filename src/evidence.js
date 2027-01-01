const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { AttachmentBuilder, EmbedBuilder } = require("discord.js");
const { insertEvidence } = require("./db");
const { icon } = require("./icons");

const MEDIA_WARNING = "⚠️The link may contain inappropriate content or malware or viruses. Click at own risk and only if you trust the link.";

function safeName(name) {
  return path.basename(name).replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 100) || "attachment";
}

async function downloadAttachment(attachment, directory) {
  const response = await fetch(attachment.url);
  if (!response.ok) throw new Error(`Could not download attachment (${response.status})`);
  const buffer = Buffer.from(await response.arrayBuffer());
  const filename = safeName(attachment.name || "attachment");
  let storedName = filename;
  try {
    await fs.writeFile(path.join(directory, storedName), buffer, { flag: "wx" });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    storedName = `${crypto.randomUUID().slice(0, 8)}-${filename}`;
    await fs.writeFile(path.join(directory, storedName), buffer, { flag: "wx" });
  }
  return {
    id: attachment.id,
    original_name: attachment.name,
    stored_name: storedName,
    content_type: attachment.contentType,
    size: attachment.size,
    width: attachment.width ?? null,
    height: attachment.height ?? null,
    url: attachment.url,
    proxy_url: attachment.proxyURL,
    description: attachment.description ?? null,
    sha256: crypto.createHash("sha256").update(buffer).digest("hex")
  };
}

function messageType(attachments) {
  if (!attachments.length) return "Text Message";
  const types = attachments.map(item => item.content_type || "");
  const hasVideo = types.some(type => type.startsWith("video/"));
  const hasImage = types.some(type => type.startsWith("image/"));
  const hasAudio = types.some(type => type.startsWith("audio/"));
  const hasOther = types.some(type => !/^(image|video|audio)\//.test(type));
  const labels = [];
  if (hasImage) labels.push("Photo Message");
  if (hasVideo) labels.push("Video Message");
  if (hasAudio) labels.push("Audio Message");
  if (hasOther) labels.push("File Message");
  return labels.length ? labels.join(" + ") : "Attachment Message";
}

function mediaLinks(attachments) {
  return attachments.map(item => {
    const label = item.original_name || item.stored_name;
    return `${MEDIA_WARNING}\n[${label}](${item.url})`;
  }).join("\n\n");
}

function cardSvg(message, recordId) {
  const esc = value => String(value ?? "").replace(/[&<>"]/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"
  }[char]));
  const content = esc(message.content || "[No text content]");
  const author = esc(message.member?.displayName || message.author.globalName || message.author.username);
  const tag = esc(message.author.tag || message.author.username);
  const timestamp = esc(message.createdAt.toISOString());
  const channel = esc(message.channel?.name || message.channelId);
  const avatar = esc(message.author.displayAvatarURL({ extension: "png", size: 128 }));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="460" viewBox="0 0 1000 460">
    <rect width="1000" height="460" rx="24" fill="#313338"/>
    <rect x="28" y="28" width="944" height="404" rx="18" fill="#2b2d31"/>
    <circle cx="92" cy="96" r="36" fill="#5865f2"/>
    <clipPath id="avatarClip"><circle cx="92" cy="96" r="34"/></clipPath>
    <image href="${avatar}" x="58" y="62" width="68" height="68" clip-path="url(#avatarClip)"/>
    <text x="145" y="82" font-family="Arial" font-size="27" font-weight="bold" fill="#f2f3f5">${author}</text>
    <text x="145" y="113" font-family="Arial" font-size="17" fill="#b5bac1">@${tag} • ${timestamp}</text>
    <foreignObject x="58" y="165" width="880" height="190"><div xmlns="http://www.w3.org/1999/xhtml" style="font:22px Arial;color:#dbdee1;white-space:pre-wrap;overflow-wrap:anywhere">${content}</div></foreignObject>
    <text x="58" y="392" font-family="Arial" font-size="16" fill="#949ba4">#${channel} • Evidence ID: ${esc(recordId)}</text>
    <text x="58" y="414" font-family="Arial" font-size="12" fill="#777d86">Generated evidence representation — not an authentic Discord screenshot.</text>
  </svg>`;
}

function buildEvidenceEmbed(message, savedById, actionTime, id, attachments, messageJson) {
  const displayName = message.member?.displayName || message.author.globalName || message.author.username;
  const content = message.content || "[No text content]";
  const links = mediaLinks(attachments);
  const context = [content, links].filter(Boolean).join("\n\n");
  const evidenceInfo = [
    `Evidence ID: ${id}`,
    `Guild ID: ${message.guildId || "N/A"}`,
    `Channel ID: ${message.channelId}`,
    `Message ID: ${message.id}`,
    `Attachments: ${attachments.length}`,
    ...attachments.map(item => `• ${item.original_name} — SHA-256: ${item.sha256}`)
  ].join("\n");
  const rawExcerpt = messageJson.length > 850 ? `${messageJson.slice(0, 847)}...\n[Truncated; see Full Transcript]` : messageJson;
  const clip = (value, limit = 1024) => value.length > limit ? `${value.slice(0, limit - 24)}\n[See Full Transcript]` : value;
  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle(`${icon("jb_file_text")} MESSAGE EVIDENCE`)
    .setURL(message.url)
    .setDescription(`[Open original Discord message](${message.url})`)
    .addFields(
      { name: `${icon("jb_shield_check")} Action Issuer`, value: `<@!${savedById}> (${savedById})`, inline: false },
      { name: `${icon("jb_clock")} Action Issue Time`, value: `<t:${Math.floor(new Date(actionTime).getTime() / 1000)}:F>`, inline: false },
      { name: `${icon("jb_user_round")} Issuer`, value: `${displayName} (${message.author.id})`, inline: false },
      { name: `${icon("jb_lock")} Action Type`, value: "Message Evidence", inline: true },
      { name: `${icon("jb_file_text")} Message Type`, value: messageType(attachments), inline: true },
      { name: `${icon("jb_file_text")} Message Context`, value: clip(context || "[No text or attachments]"), inline: false },
      { name: `${icon("jb_clock")} Date of Message`, value: `<t:${Math.floor(message.createdTimestamp / 1000)}:F>`, inline: false },
      { name: `${icon("jb_shield_check")} Evidence Info`, value: clip(evidenceInfo), inline: false },
      { name: `${icon("jb_file_text")} Raw JSON`, value: `\`\`\`json\n${rawExcerpt}\n\`\`\``, inline: false },
      { name: `${icon("jb_paperclip")} Full Transcript below.`, value: "The attached TXT file contains the full message context, metadata, raw serialized JSON, attachment details, and integrity hashes.", inline: false }
    )
    .setImage("attachment://evidence-card.svg")
    .setFooter({ text: "John-Bot Evidence Logger • Generated record" })
    .setTimestamp(new Date(actionTime));
  return embed;
}

async function saveEvidence(message, savedById) {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const root = process.env.EVIDENCE_DIR || "/data/evidence";
  const directory = path.join(root, id);
  await fs.mkdir(directory, { recursive: true });

  const attachments = [];
  for (const attachment of message.attachments.values()) {
    attachments.push(await downloadAttachment(attachment, directory));
  }

  const rawMessage = {
    _capture_note: "Serialized by discord.js from the message object; this is not the exact raw Discord HTTP payload.",
    message: message.toJSON()
  };
  const messageJson = JSON.stringify(rawMessage, null, 2);
  const record = {
    id,
    created_at: createdAt,
    saved_by_id: savedById,
    guild_id: message.guildId,
    channel_id: message.channelId,
    message_id: message.id,
    message_url: message.url,
    author_id: message.author.id,
    author_tag: message.author.tag || message.author.username,
    display_name: message.member?.displayName || message.author.globalName || message.author.username,
    content: message.content || "",
    message_json: messageJson,
    attachments_json: JSON.stringify(attachments, null, 2),
    evidence_dir: directory
  };

  await fs.writeFile(path.join(directory, "message.json"), record.message_json, "utf8");
  await fs.writeFile(path.join(directory, "attachments.json"), record.attachments_json, "utf8");
  const integrity = {
    algorithm: "SHA-256",
    message_json_sha256: crypto.createHash("sha256").update(record.message_json).digest("hex"),
    attachments: attachments.map(item => ({
      id: item.id,
      stored_name: item.stored_name,
      sha256: item.sha256
    })),
    note: "Hashes help detect later file changes; they do not independently prove who created or sent the original Discord message."
  };
  const integrityJson = JSON.stringify(integrity, null, 2);
  await fs.writeFile(path.join(directory, "integrity.json"), integrityJson, "utf8");

  const transcript = [
    "JOHN-BOT — FULL EVIDENCE TRANSCRIPT",
    `Evidence ID: ${id}`,
    `Action Issuer: <@${savedById}> (${savedById})`,
    `Action Issue Time: ${createdAt}`,
    `Issuer: ${record.display_name} (${record.author_id})`,
    "Action Type: Message Evidence",
    `Message Type: ${messageType(attachments)}`,
    `Date of Message: ${message.createdAt.toISOString()}`,
    `Original Message URL: ${message.url}`,
    `Guild ID: ${message.guildId || "N/A"}`,
    `Channel ID: ${message.channelId}`,
    `Message ID: ${message.id}`,
    "",
    "MESSAGE CONTEXT",
    record.content || "[No text content]",
    "",
    "ATTACHMENTS",
    attachments.length ? attachments.map(item => `${item.original_name} | ${item.content_type || "unknown"} | ${item.size} bytes | ${item.url} | SHA-256 ${item.sha256}`).join("\n") : "None",
    "",
    "RAW JSON",
    record.message_json,
    "",
    "ATTACHMENT METADATA",
    record.attachments_json,
    "",
    "INTEGRITY INFO",
    integrityJson,
    "",
    "Note: Raw JSON is serialized by discord.js from the available message object, not the exact original Discord HTTP payload."
  ].join("\n");
  const transcriptPath = path.join(directory, "full-transcript.txt");
  await fs.writeFile(transcriptPath, transcript, "utf8");
  const cardPath = path.join(directory, "evidence-card.svg");
  await fs.writeFile(cardPath, cardSvg(message, id), "utf8");
  insertEvidence.run(record);

  const embed = buildEvidenceEmbed(message, savedById, createdAt, id, attachments, messageJson);
  const files = [
    new AttachmentBuilder(transcriptPath, { name: "full-transcript.txt" }),
    new AttachmentBuilder(cardPath, { name: "evidence-card.svg" }),
    new AttachmentBuilder(path.join(directory, "message.json"), { name: "message.json" }),
    new AttachmentBuilder(path.join(directory, "attachments.json"), { name: "attachments.json" }),
    new AttachmentBuilder(path.join(directory, "integrity.json"), { name: "integrity.json" })
  ];
  for (const item of attachments) {
    files.push(new AttachmentBuilder(path.join(directory, item.stored_name), { name: item.original_name || item.stored_name }));
  }

  return { id, embed, files, attachments, transcriptPath, cardPath };
}

module.exports = { saveEvidence, messageType, buildEvidenceEmbed, MEDIA_WARNING };
