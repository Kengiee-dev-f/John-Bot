const { ChannelType } = require("discord.js");
const fs = require("node:fs/promises");
const path = require("node:path");

const STATE_DIR = path.join(process.cwd(), "data");
const STATE_FILE = path.join(STATE_DIR, "server-setup-state.json");

// Only channels declared here are managed. Nothing is deleted, and roles or
// permission overwrites are not changed unless a later explicit policy is added.
const CATEGORIES = [
  { name: "Public", channels: [
    ["│〔👋〕┆arrivals", "text"], ["│〔📜〕┆rules", "text"],
    ["│〔✅〕┆verification", "text"], ["│〔🎭〕┆reaction-roles", "text"],
  ]},
  { name: "Important", channels: [
    ["│〔🌍〕┆global-news", "announcement"], ["│〔📰〕┆local-news", "announcement"],
    ["│〔📊〕┆polls", "announcement"], ["│〔📝〕┆tryouts", "announcement"],
    ["│〔📡〕┆frontline-telegram", "announcement"],
    ["│〔🏆〕┆hall-of-heroes", "text"], ["│〔💀〕┆hall-of-shame", "text"],
  ]},
  { name: "Public Chat", channels: [
    ["│〔💬〕┆chat", "text"], ["│〔💡〕┆suggestions", "forum"],
    ["│〔🐛〕┆bug-reports", "forum"],
  ]},
  { name: "Server Status", channels: [
    ["│〔🟢〕┆server-status", "announcement"], ["│〔🗳️〕┆ssu-poll", "text"],
    ["│〔🙏〕┆ssu-beg", "text"], ["│〔🚀〕┆deployments", "text"],
  ]},
  { name: "French Side", voiceTeam: "french", channels: [
    ["│〔🇫🇷〕┆french-trenches", "text"],
    ["│〔⚔️〕┆commander-orders", "announcement"],
  ]},
  { name: "Germany Side", voiceTeam: "germany", channels: [
    ["│〔🇩🇪〕┆german-trenches", "text"],
    ["│〔⚔️〕┆commander-orders", "announcement"],
  ]},
  { name: "Requests", channels: [
    ["│〔🛡️〕┆mod-request", "forum"], ["│〔🎖️〕┆rank-request", "forum"],
    ["│〔📨〕┆other-requests", "forum"],
  ]},
  { name: "Support", channels: [["│〔🆘〕┆support", "text"]]},
  { name: "Applications", channels: [
    ["│〔📨〕┆applications", "text"], ["│〔📋〕┆results", "announcement"],
  ]},
  { name: "Factions", channels: [
    ["│〔📣〕┆faction-announcements", "announcement"],
    ["│〔📢〕┆faction-advertisements", "announcement"],
  ]},
  { name: "Voice Channells", channels: [
    ["│〔🔇〕┆no-mic", "voice"],
    ["│〔🔊〕┆general-voice-chat-1", "voice"],
    ["│〔🔊〕┆general-voice-chat-2", "voice"],
    ["│〔🔊〕┆general-voice-chat-3", "voice"],
    ["│〔🔊〕┆general-voice-chat-4", "voice"],
    ["│〔🔊〕┆general-voice-chat-5", "voice"],
  ]},
  { name: "Staff Team", voiceTeam: "staff", channels: [
    ["│〔🔔〕┆staff-notices", "announcement"], ["│〔💬〕┆staff-chat", "text"],
    ["│〔🧊〕┆chat-but-chill", "text"], ["│〔📈〕┆promotions-infractions", "text"],
    ["│〔📁〕┆staff-documents", "text"], ["│〔⚠️〕┆infractions", "text"],
  ]},
  { name: "Game Moderation Team", voiceTeam: "gmt", channels: [
    ["│〔🌐〕┆gmt-chat", "text"], ["│〔📢〕┆gmt-announcements", "announcement"],
    ["│〔📋〕┆gmt-shift-logs", "text"],
  ]},
  { name: "Discord Moderation Team", voiceTeam: "dmt", channels: [
    ["│〔💬〕┆dmt-chat", "text"], ["│〔📢〕┆dmt-notices", "announcement"],
    ["│〔📋〕┆dmt-logging", "text"],
  ]},
  { name: "Management", voiceTeam: "management", channels: [
    ["│〔💬〕┆management-chat", "text"],
    ["│〔📢〕┆management-notices", "announcement"],
    ["│〔⭐〕┆management-important", "text"],
  ]},
  { name: "Anti Abuse Team", voiceTeam: "aat", channels: [
    ["│〔💬〕┆aat-chat", "text"], ["│〔📢〕┆aat-announcements", "announcement"],
    ["│〔📋〕┆aat-shift-logs", "text"],
  ]},
  { name: "Development Team", voiceTeam: "dev", channels: [
    ["│〔💬〕┆dev-chat", "text"], ["│〔📤〕┆dev-posting", "text"],
    ["│〔📢〕┆dev-announcements", "announcement"],
    ["│〔📋〕┆dev-shift-logs", "text"], ["│〔📖〕┆dev-handbook", "text"],
  ]},
  { name: "Military High Command", voiceTeam: "hcom", channels: [
    ["│〔💬〕┆hcom-chat", "text"], ["│〔🧊〕┆hcom-chat-but-chill", "text"],
    ["│〔📢〕┆hcom-notices", "announcement"], ["│〔⭐〕┆hcom-importants", "text"],
  ]},
  { name: "Anti Coruption Team", voiceTeam: "act", channels: [
    ["│〔💬〕┆act-chat", "text"], ["│〔📢〕┆act-notices", "announcement"],
    ["│〔📖〕┆act-handbook", "text"], ["│〔📣〕┆act-announcements", "announcement"],
    ["│〔⭐〕┆act-important", "text"],
  ]},
];

function channelType(kind) {
  if (kind === "voice") return ChannelType.GuildVoice;
  if (kind === "announcement") return ChannelType.GuildAnnouncement;
  if (kind === "forum") return ChannelType.GuildForum;
  return ChannelType.GuildText;
}

function typeLabel(kind) {
  return ({ voice: "voice", announcement: "announcement", forum: "forum", text: "text" })[kind];
}

async function readState() {
  try {
    return JSON.parse(await fs.readFile(STATE_FILE, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return { guilds: {} };
  }
}

async function writeState(state) {
  await fs.mkdir(STATE_DIR, { recursive: true });
  const temp = STATE_FILE + ".tmp";
  await fs.writeFile(temp, JSON.stringify(state, null, 2), "utf8");
  await fs.rename(temp, STATE_FILE);
}

async function ensureCategory(guild, name) {
  let category = guild.channels.cache.find(c => c.type === ChannelType.GuildCategory && c.name === name);
  if (!category) {
    category = await guild.channels.create({ name, type: ChannelType.GuildCategory, reason: "John-Bot Server Setup" });
    console.log(`[ServerSetup] Created category "${name}" in ${guild.name}`);
  }
  return category;
}

async function ensureChannel(guild, category, [name, kind]) {
  const expectedType = channelType(kind);
  const matches = guild.channels.cache.filter(c => c.name === name && c.type !== ChannelType.GuildCategory);
  let channel = matches.find(c => c.parentId === category.id) || (matches.size === 1 ? matches.first() : null);

  if (channel && channel.type !== expectedType) {
    console.error(`[ServerSetup] "${name}" already exists as type ${channel.type}; Discord does not support converting it to ${typeLabel(kind)}. Leaving it untouched.`);
    return { status: "type-mismatch", name };
  }

  if (!channel) {
    channel = await guild.channels.create({
      name,
      type: expectedType,
      parent: category.id,
      reason: "John-Bot Server Setup",
    });
    console.log(`[ServerSetup] Created ${typeLabel(kind)} channel "${name}" in ${guild.name}`);
    return { status: "created", name };
  }

  const changes = {};
  if (channel.parentId !== category.id) changes.parent = category.id;
  if (channel.name !== name) changes.name = name;
  if (Object.keys(changes).length) {
    await channel.edit({ ...changes, reason: "John-Bot Server Setup sync" });
    console.log(`[ServerSetup] Updated "${name}" in ${guild.name}`);
    return { status: "updated", name };
  }
  return { status: "unchanged", name };
}

async function ensureVoiceChannels(guild, category, prefix) {
  const results = [];
  for (let i = 1; i <= 3; i++) {
    results.push(await ensureChannel(guild, category, [`│〔🎙️〕┆${prefix}-voice-${i}`, "voice"]));
  }
  return results;
}

async function setupGuild(guild) {
  const me = await guild.members.fetchMe();
  if (!me.permissions.has("Administrator") && !me.permissions.has("ManageChannels")) {
    console.warn(`[ServerSetup] Missing Manage Channels in ${guild.name}; skipping setup.`);
    return;
  }

  const state = await readState();
  state.guilds[guild.id] ||= { managedCategories: {}, lastRun: null };
  const summary = { created: 0, updated: 0, unchanged: 0, typeMismatch: 0, errors: 0 };

  for (const definition of CATEGORIES) {
    try {
      const category = await ensureCategory(guild, definition.name);
      state.guilds[guild.id].managedCategories[definition.name] = category.id;

      for (const channelDefinition of definition.channels) {
        try {
          const result = await ensureChannel(guild, category, channelDefinition);
          if (result.status === "created") summary.created++;
          else if (result.status === "updated") summary.updated++;
          else if (result.status === "type-mismatch") summary.typeMismatch++;
          else summary.unchanged++;
        } catch (error) {
          summary.errors++;
          console.error(`[ServerSetup] Failed channel "${channelDefinition[0]}" in ${guild.name}:`, error);
        }
      }

      if (definition.voiceTeam) {
        const voices = await ensureVoiceChannels(guild, category, definition.voiceTeam);
        for (const result of voices) {
          if (result.status === "created") summary.created++;
          else if (result.status === "updated") summary.updated++;
          else if (result.status === "type-mismatch") summary.typeMismatch++;
          else summary.unchanged++;
        }
      }
    } catch (error) {
      summary.errors++;
      console.error(`[ServerSetup] Failed category "${definition.name}" in ${guild.name}:`, error);
    }
  }

  state.guilds[guild.id].lastRun = new Date().toISOString();
  await writeState(state);
  console.log(`[ServerSetup] Finished ${guild.name}: ${summary.created} created, ${summary.updated} updated, ${summary.unchanged} unchanged, ${summary.typeMismatch} type mismatches, ${summary.errors} errors.`);
  return summary;
}

function installServerSetup(client) {
  client.once("ready", async () => {
    for (const guild of client.guilds.cache.values()) {
      try { await setupGuild(guild); }
      catch (error) { console.error(`[ServerSetup] Setup failed for ${guild.name}:`, error); }
    }
  });
  client.on("guildCreate", guild => {
    void setupGuild(guild).catch(error => console.error(`[ServerSetup] Setup failed for new guild ${guild.name}:`, error));
  });
}

module.exports = { installServerSetup, setupGuild };
