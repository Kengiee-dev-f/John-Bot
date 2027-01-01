const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { AttachmentBuilder, EmbedBuilder } = require("discord.js");
const { insertEvidence } = require("./db");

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
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="420" viewBox="0 0 1000 420">
    <rect width="1000" height="420" rx="24" fill="#313338"/>
    <rect x="28" y="28" width="944" height="364" rx="18" fill="#2b2d31"/>
    <circle cx="92" cy="96" r="36" fill="#5865f2"/>
    <clipPath id="avatarClip"><circle cx="92" cy="96" r="34"/></clipPath>
    <image href="${avatar}" x="58" y="62" width="68" height="68" clip-path="url(#avatarClip)"/>
    <text x="145" y="82" font-family="Arial" font-size="27" font-weight="bold" fill="#f2f3f5">${author}</text>
    <text x="145" y="113" font-family="Arial" font-size="17" fill="#b5bac1">@${tag} • ${timestamp}</text>
    <foreignObject x="58" y="165" width="880" height="150"><div xmlns="http://www.w3.org/1999/xhtml" style="font:22px Arial;color:#dbdee1;white-space:pre-wrap;overflow-wrap:anywhere">${content}</div></foreignObject>
    <text x="58" y="360" font-family="Arial" font-size="16" fill="#949ba4">#${channel} • Evidence ID: ${esc(recordId)}</text>
    <text x="58" y="382" font-family="Arial" font-size="12" fill="#777d86">Generated evidence representation — not an authentic Discord screenshot.</text>
  </svg>`;
}

async function saveEvidence(message, savedById) {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const root = process.env.EVIDENCE_DIR || "./data/evidence";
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
    message_json: JSON.stringify(rawMessage, null, 2),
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
  await fs.writeFile(path.join(directory, "integrity.json"), JSON.stringify(integrity, null, 2), "utf8");
  await fs.writeFile(path.join(directory, "evidence-card.svg"), cardSvg(message, id), "utf8");
  insertEvidence.run(record);

  const embed = new EmbedBuilder()
    .setTitle("Evidence saved")
    .setColor(0x57f287)
    .setDescription(`Evidence ID: \`${id}\`\n[Open original message](${message.url})`)
    .addFields(
      { name: "Author", value: `<@${message.author.id}> (${message.author.id})`, inline: true },
      { name: "Channel", value: `<#${message.channelId}>`, inline: true },
      { name: "Attachments", value: String(attachments.length), inline: true }
    )
    .setTimestamp(new Date(createdAt));

  const files = [
    new AttachmentBuilder(path.join(directory, "message.json")),
    new AttachmentBuilder(path.join(directory, "attachments.json")),
    new AttachmentBuilder(path.join(directory, "evidence-card.svg"))
  ];
  for (const item of attachments) {
    const stored = await findStoredFile(directory, item.stored_name);
    files.push(new AttachmentBuilder(stored));
  }

  return { id, embed, files, attachments };
}

async function findStoredFile(directory, filename) {
  const entries = await fs.readdir(directory);
  const exact = entries.find(entry => entry === filename);
  if (exact) return path.join(directory, exact);
  const prefixed = entries.find(entry => entry.endsWith(`-${filename}`));
  if (prefixed) return path.join(directory, prefixed);
  throw new Error(`Stored attachment not found: ${filename}`);
}

module.exports = { saveEvidence };
