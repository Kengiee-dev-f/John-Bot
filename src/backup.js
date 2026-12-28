const fs = require("node:fs/promises");
const path = require("node:path");
const { ChannelType, Events } = require("discord.js");
const storage = require("./storage");

const BACKUP_DIR = path.join(process.cwd(), "data", "backups");
const BACKUP_INTERVAL_MS = 30 * 60 * 1000;
const FORMAT_VERSION = 1;
const restoreLocks = new Map();
const createQueues = new Map();
const schedulerTimers = new Map();

function safeFilePart(value) {
  return String(value).replace(/[^a-zA-Z0-9_-]/g, "_");
}

function backupPath(guildId, number) {
  return path.join(BACKUP_DIR, safeFilePart(guildId), String(number) + ".json");
}

async function ensureBackupDir(guildId) {
  await fs.mkdir(path.join(BACKUP_DIR, safeFilePart(guildId)), { recursive: true });
}

async function listBackups(guildId) {
  await ensureBackupDir(guildId);
  const dir = path.join(BACKUP_DIR, safeFilePart(guildId));
  const names = await fs.readdir(dir);
  const backups = [];
  for (const name of names) {
    if (!/^\d+\.json$/.test(name)) continue;
    try {
      const parsed = JSON.parse(await fs.readFile(path.join(dir, name), "utf8"));
      backups.push({
        number: parsed.number,
        createdAt: parsed.createdAt,
        automatic: Boolean(parsed.automatic),
        reason: parsed.reason || "unknown",
        summary: parsed.summary || {},
      });
    } catch (error) {
      console.error("[Backup] Could not read snapshot metadata:", name, error);
    }
  }
  return backups.sort((a, b) => b.number - a.number);
}

async function readBackup(guildId, number) {
  const parsed = JSON.parse(await fs.readFile(backupPath(guildId, number), "utf8"));
  if (parsed.guildId !== guildId || parsed.formatVersion !== FORMAT_VERSION) {
    throw new Error("Backup belongs to another server or uses an unsupported format.");
  }
  return parsed;
}

function serializeOverwrite(overwrite) {
  return {
    id: overwrite.id,
    type: overwrite.type,
    allow: overwrite.allow.bitfield.toString(),
    deny: overwrite.deny.bitfield.toString(),
  };
}

function serializeChannel(channel) {
  if (channel.isThread?.()) return null;
  const data = {
    id: channel.id,
    name: channel.name,
    type: channel.type,
    parentId: channel.parentId || null,
    position: channel.position ?? 0,
    permissionOverwrites: channel.permissionOverwrites?.cache
      ? [...channel.permissionOverwrites.cache.values()].map(serializeOverwrite)
      : [],
  };
  const fields = [
    "topic", "nsfw", "rateLimitPerUser", "bitrate", "userLimit",
    "rtcRegion", "videoQualityMode", "defaultAutoArchiveDuration",
    "defaultThreadRateLimitPerUser", "defaultSortOrder", "defaultForumLayout",
  ];
  for (const field of fields) {
    if (channel[field] !== undefined && channel[field] !== null) data[field] = channel[field];
  }
  if (Array.isArray(channel.availableTags)) {
    data.availableTags = channel.availableTags.map(tag => ({
      name: tag.name, moderated: tag.moderated,
      emojiId: tag.emojiId || null, emojiName: tag.emojiName || null,
    }));
  }
  if (channel.defaultReactionEmoji) {
    data.defaultReactionEmoji = {
      emojiId: channel.defaultReactionEmoji.emojiId || null,
      emojiName: channel.defaultReactionEmoji.emojiName || null,
    };
  }
  return data;
}

function serializeRole(role) {
  return {
    id: role.id, name: role.name, color: role.color, hoist: role.hoist,
    permissions: role.permissions.bitfield.toString(), mentionable: role.mentionable,
    position: role.position, managed: role.managed, unicodeEmoji: role.unicodeEmoji || null,
  };
}

function serializeGuildSettings(guild) {
  const result = {};
  for (const field of [
    "name", "verificationLevel", "defaultMessageNotifications",
    "explicitContentFilter", "afkTimeout", "preferredLocale",
    "description", "premiumProgressBarEnabled",
    "afkChannelId", "systemChannelId", "rulesChannelId",
    "publicUpdatesChannelId", "safetyAlertsChannelId",
  ]) {
    if (guild[field] !== undefined && guild[field] !== null) result[field] = guild[field];
  }
  return result;
}

async function captureGuild(guild, number, automatic = false, reason = "manual") {
  await guild.roles.fetch();
  await guild.channels.fetch();
  const roles = [...guild.roles.cache.values()]
    .map(serializeRole).sort((a, b) => a.position - b.position);
  const channels = [...guild.channels.cache.values()]
    .map(serializeChannel).filter(Boolean)
    .sort((a, b) => a.type === ChannelType.GuildCategory ? -1 :
      b.type === ChannelType.GuildCategory ? 1 : a.position - b.position);
  return {
    formatVersion: FORMAT_VERSION, guildId: guild.id, guildName: guild.name,
    number, createdAt: new Date().toISOString(), automatic, reason,
    guildSettings: serializeGuildSettings(guild), roles, channels,
    summary: {
      roles: roles.length, channels: channels.length,
      categories: channels.filter(c => c.type === ChannelType.GuildCategory).length,
      permissionOverwrites: channels.reduce((sum, c) => sum + c.permissionOverwrites.length, 0),
    },
  };
}

async function createBackupUnlocked(guild, options = {}) {
  const existing = await listBackups(guild.id);
  const number = existing.reduce((max, item) => Math.max(max, item.number || 0), 0) + 1;
  const snapshot = await captureGuild(guild, number, Boolean(options.automatic), options.reason || "manual");
  await ensureBackupDir(guild.id);
  const file = backupPath(guild.id, number);
  const temp = file + ".tmp";
  await fs.writeFile(temp, JSON.stringify(snapshot, null, 2), "utf8");
  await fs.rename(temp, file);
  console.log("[Backup] Saved guild " + guild.id + " snapshot #" + number +
    " (" + snapshot.summary.channels + " channels, " + snapshot.summary.roles + " roles).");
  return snapshot;
}

async function createBackup(guild, options = {}) {
  if (restoreLocks.has(guild.id) && !options.allowDuringRestore) {
    throw new Error("A restore is already running for this server; backup creation was skipped.");
  }
  const previous = createQueues.get(guild.id) || Promise.resolve();
  const current = previous.catch(() => {}).then(() => createBackupUnlocked(guild, options));
  createQueues.set(guild.id, current);
  try {
    return await current;
  } finally {
    if (createQueues.get(guild.id) === current) createQueues.delete(guild.id);
  }
}

function buildOverwritePayload(overwrites, roleMap) {
  return overwrites.map(item => ({
    id: roleMap.get(item.id) || item.id,
    type: item.type, allow: BigInt(item.allow), deny: BigInt(item.deny),
  }));
}

function channelCreateOptions(data, roleMap, channelMap) {
  const options = {
    name: data.name, type: data.type,
    permissionOverwrites: buildOverwritePayload(data.permissionOverwrites || [], roleMap),
  };
  if (data.parentId) options.parent = channelMap.get(data.parentId) || data.parentId;
  for (const field of [
    "topic", "nsfw", "rateLimitPerUser", "bitrate", "userLimit",
    "rtcRegion", "videoQualityMode", "defaultAutoArchiveDuration",
    "defaultThreadRateLimitPerUser", "defaultSortOrder", "defaultForumLayout",
    "availableTags", "defaultReactionEmoji",
  ]) if (data[field] !== undefined) options[field] = data[field];
  return options;
}

async function restoreGuildSettings(guild, snapshot, channelMap) {
  const settings = { ...snapshot.guildSettings };
  for (const field of ["afkChannelId", "systemChannelId", "rulesChannelId", "publicUpdatesChannelId", "safetyAlertsChannelId"]) {
    if (settings[field]) settings[field] = channelMap.get(settings[field]) || settings[field];
  }
  await guild.edit(settings, "John-Bot: restore server settings from backup");
}

async function restoreBackup(guild, number, options = {}) {
  const active = restoreLocks.get(guild.id);
  if (active) return active;
  const task = (async () => {
    const snapshot = await readBackup(guild.id, number);
    const pendingCreate = createQueues.get(guild.id);
    if (pendingCreate) await pendingCreate.catch(() => {});
    const botMember = await guild.members.fetchMe();
    if (!botMember.permissions.has("Administrator") &&
        (!botMember.permissions.has("ManageChannels") ||
         !botMember.permissions.has("ManageRoles") ||
         !botMember.permissions.has("ManageGuild"))) {
      throw new Error("Bot needs Administrator, or Manage Channels + Manage Roles + Manage Server, to restore this backup.");
    }
    if (!options.skipSafetySnapshot) {
      await createBackup(guild, { automatic: true, allowDuringRestore: true, reason: "pre-restore safety snapshot before restoring #" + number });
    }

    await guild.roles.fetch();
    await guild.channels.fetch();
    const roleMap = new Map([[guild.id, guild.id]]);
    const channelMap = new Map();
    const desiredRoleIds = new Set(snapshot.roles.map(role => role.id));

    // Recreate missing roles before rebuilding channel overwrites.
    for (const saved of snapshot.roles) {
      if (saved.id === guild.id) continue;
      let role = guild.roles.cache.get(saved.id);
      if (!role && !saved.managed) {
        role = await guild.roles.create({
          name: saved.name, color: saved.color, hoist: saved.hoist,
          permissions: BigInt(saved.permissions), mentionable: saved.mentionable,
          unicodeEmoji: saved.unicodeEmoji || undefined,
          reason: "John-Bot: restore backup #" + number,
        });
      }
      if (role) roleMap.set(saved.id, role.id);
    }

    const everyone = snapshot.roles.find(role => role.id === guild.id);
    if (everyone) {
      await guild.roles.everyone.edit({
        permissions: BigInt(everyone.permissions),
      }, "John-Bot: restore @everyone from backup");
    }

    const orderedChannels = [
      ...snapshot.channels.filter(c => c.type === ChannelType.GuildCategory),
      ...snapshot.channels.filter(c => c.type !== ChannelType.GuildCategory),
    ];
    for (const saved of orderedChannels) {
      let channel = guild.channels.cache.get(saved.id);
      const createOptions = channelCreateOptions(saved, roleMap, channelMap);
      if (!channel) {
        channel = await guild.channels.create(createOptions);
      } else {
        const editable = { ...createOptions };
        delete editable.type;
        delete editable.parent;
        delete editable.permissionOverwrites;
        await channel.edit(editable, "John-Bot: restore channel from backup");
      }
      channelMap.set(saved.id, channel.id);
    }

    for (const saved of orderedChannels) {
      const channel = guild.channels.cache.get(channelMap.get(saved.id));
      if (!channel) continue;
      const parentId = saved.parentId ? (channelMap.get(saved.parentId) || saved.parentId) : null;
      await channel.permissionOverwrites.set(
        buildOverwritePayload(saved.permissionOverwrites || [], roleMap),
        "John-Bot: restore permission overwrites"
      );
      await channel.setPosition(saved.position).catch(error => {
        console.warn("[Backup] Could not restore channel position:", saved.name, error.message);
      });
      if (saved.type !== ChannelType.GuildCategory && channel.parentId !== parentId) {
        await channel.setParent(parentId, { lockPermissions: false }).catch(error => {
          console.warn("[Backup] Could not restore parent:", saved.name, error.message);
        });
      }
    }

    // Delete every post-snapshot non-thread channel, including legitimate changes.
    const restoredChannelIds = new Set([...channelMap.values()]);
    for (const channel of [...guild.channels.cache.values()]) {
      if (channel.isThread?.() || restoredChannelIds.has(channel.id)) continue;
      await channel.delete("John-Bot: remove channel absent from selected backup").catch(error => {
        console.warn("[Backup] Could not delete post-backup channel:", channel.name, error.message);
      });
    }

    for (const saved of snapshot.roles) {
      if (saved.id === guild.id || saved.managed) continue;
      const roleId = roleMap.get(saved.id);
      const role = roleId ? await guild.roles.fetch(roleId).catch(() => null) : null;
      if (!role) continue;
      await role.edit({
        name: saved.name, color: saved.color, hoist: saved.hoist,
        permissions: BigInt(saved.permissions), mentionable: saved.mentionable,
        unicodeEmoji: saved.unicodeEmoji || null,
      }, "John-Bot: restore role from backup").catch(error => {
        console.warn("[Backup] Could not restore role:", saved.name, error.message);
      });
    }
    const positions = snapshot.roles
      .filter(r => r.id !== guild.id && roleMap.has(r.id) && !r.managed)
      .map(r => ({ role: roleMap.get(r.id), position: r.position }));
    if (positions.length) {
      await guild.roles.setPositions(positions).catch(error => {
        console.warn("[Backup] Could not restore role positions:", error.message);
      });
    }
    const mappedRoleIds = new Set([...roleMap.values()]);
    for (const role of [...guild.roles.cache.values()]) {
      if (role.id === guild.id || role.managed || desiredRoleIds.has(role.id) || mappedRoleIds.has(role.id)) continue;
      await role.delete("John-Bot: remove role absent from selected backup").catch(error => {
        console.warn("[Backup] Could not delete post-backup role:", role.name, error.message);
      });
    }

    await restoreGuildSettings(guild, snapshot, channelMap);

    // Keep John-Bot configuration references valid if deleted Discord objects
    // had to be recreated with new IDs during rollback.
    const botConfig = await storage.getGuildConfig(guild.id);
    for (const field of ["quarantineRoleId", "trustedRoleId", "staffRoleId", "trustedDelegateRoleId"]) {
      if (botConfig[field] && roleMap.has(botConfig[field])) botConfig[field] = roleMap.get(botConfig[field]);
    }
    if (botConfig.alertChannelId && channelMap.has(botConfig.alertChannelId)) {
      botConfig.alertChannelId = channelMap.get(botConfig.alertChannelId);
    }
    await storage.saveGuildConfig(guild.id, botConfig);

    await storage.recordBackupRestore(guild.id, {
      backupNumber: number, restoredAt: new Date().toISOString(),
      automatic: Boolean(options.automatic), reason: options.reason || "manual restore",
    });
    console.log("[Backup] Restored guild " + guild.id + " from snapshot #" + number + ".");
    return snapshot;
  })();

  restoreLocks.set(guild.id, task);
  try { return await task; }
  finally { if (restoreLocks.get(guild.id) === task) restoreLocks.delete(guild.id); }
}

async function restoreLatestBackup(guild, reason = "automatic Nuke detection") {
  const backups = await listBackups(guild.id);
  if (!backups.length) throw new Error("No backup exists for this server. Create one with /backup create.");
  const latest = backups.find(item => !String(item.reason).startsWith("pre-restore safety snapshot"));
  if (!latest) throw new Error("No usable pre-incident backup exists for this server.");
  return restoreBackup(guild, latest.number, { automatic: true, reason });
}

function startBackupScheduler(client) {
  client.once(Events.ClientReady, async () => {
    for (const guild of client.guilds.cache.values()) {
      try {
        const backups = await listBackups(guild.id);
        if (!backups.length) await createBackup(guild, { automatic: true, reason: "initial startup backup" });
      } catch (error) {
        console.error("[Backup] Initial backup failed for " + guild.id + ":", error);
      }
      const timer = setInterval(() => {
        void createBackup(guild, { automatic: true, reason: "30-minute scheduled backup" })
          .catch(error => console.error("[Backup] Scheduled backup failed for " + guild.id + ":", error));
      }, BACKUP_INTERVAL_MS);
      timer.unref?.();
      schedulerTimers.set(guild.id, timer);
    }
  });
  client.on(Events.GuildCreate, guild => {
    void createBackup(guild, { automatic: true, reason: "bot joined server" })
      .catch(error => console.error("[Backup] New-server backup failed for " + guild.id + ":", error));
    if (!schedulerTimers.has(guild.id)) {
      const timer = setInterval(() => {
        void createBackup(guild, { automatic: true, reason: "30-minute scheduled backup" })
          .catch(error => console.error("[Backup] Scheduled backup failed for " + guild.id + ":", error));
      }, BACKUP_INTERVAL_MS);
      timer.unref?.();
      schedulerTimers.set(guild.id, timer);
    }
  });
}

module.exports = {
  createBackup, listBackups, readBackup, restoreBackup,
  restoreLatestBackup, startBackupScheduler,
};
