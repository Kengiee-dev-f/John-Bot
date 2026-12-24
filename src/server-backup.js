const { SlashCommandBuilder, EmbedBuilder, ChannelType } = require("discord.js");
const db = require("./database");

const OWNER_ID = "1191814686644117537";

db.exec(`
  CREATE TABLE IF NOT EXISTS server_backups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    created_by TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    snapshot_json TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_server_backups_guild_created
    ON server_backups(guild_id, created_at DESC);
  CREATE TABLE IF NOT EXISTS server_backup_restore_jobs (
    backup_id INTEGER NOT NULL,
    guild_id TEXT NOT NULL,
    completed_at INTEGER NOT NULL,
    PRIMARY KEY (backup_id, guild_id)
  );
`);

const serverCommand = new SlashCommandBuilder()
  .setName("server")
  .setDescription("Server backup management.")
  .addSubcommand(subcommand =>
    subcommand
      .setName("save")
      .setDescription("Save a backup of this server's structure and permissions.")
  )
  .addSubcommand(subcommand =>
    subcommand
      .setName("restore")
      .setDescription("Restore server structure and permissions from a backup without deleting the backup.")
      .addIntegerOption(option =>
        option.setName("backup_id")
          .setDescription("The backup ID shown when the backup was saved.")
          .setRequired(true)
          .setMinValue(1)
      )
  )
  .toJSON();

function serializeRole(role) {
  return {
    id: role.id,
    name: role.name,
    color: role.color,
    hoist: role.hoist,
    icon: role.icon,
    unicodeEmoji: role.unicodeEmoji,
    mentionable: role.mentionable,
    permissions: role.permissions.bitfield.toString(),
    position: role.position,
    managed: role.managed,
  };
}

function serializeChannel(channel) {
  const snapshot = {
    id: channel.id,
    name: channel.name,
    type: channel.type,
    parentId: channel.parentId ?? null,
    position: channel.position,
    permissionOverwrites: channel.permissionOverwrites.cache.map(overwrite => ({
      id: overwrite.id,
      type: overwrite.type,
      allow: overwrite.allow.bitfield.toString(),
      deny: overwrite.deny.bitfield.toString(),
    })),
  };

  if ("topic" in channel) snapshot.topic = channel.topic;
  if ("nsfw" in channel) snapshot.nsfw = channel.nsfw;
  if ("rateLimitPerUser" in channel) snapshot.rateLimitPerUser = channel.rateLimitPerUser;
  if ("bitrate" in channel) snapshot.bitrate = channel.bitrate;
  if ("userLimit" in channel) snapshot.userLimit = channel.userLimit;
  if ("rtcRegion" in channel) snapshot.rtcRegion = channel.rtcRegion;
  if ("videoQualityMode" in channel) snapshot.videoQualityMode = channel.videoQualityMode;
  if ("defaultAutoArchiveDuration" in channel) snapshot.defaultAutoArchiveDuration = channel.defaultAutoArchiveDuration;
  if ("defaultThreadRateLimitPerUser" in channel) snapshot.defaultThreadRateLimitPerUser = channel.defaultThreadRateLimitPerUser;
  if ("availableTags" in channel) {
    snapshot.availableTags = channel.availableTags.map(tag => ({
      name: tag.name,
      moderated: tag.moderated,
      emojiId: tag.emojiId,
      emojiName: tag.emojiName,
    }));
  }
  if ("defaultReactionEmoji" in channel) snapshot.defaultReactionEmoji = channel.defaultReactionEmoji;
  if ("defaultSortOrder" in channel) snapshot.defaultSortOrder = channel.defaultSortOrder;
  if ("defaultForumLayout" in channel) snapshot.defaultForumLayout = channel.defaultForumLayout;
  return snapshot;
}

function permissionOverwritesForRestore(overwrites, roleMap, guildId) {
  return (overwrites || []).map(overwrite => ({
    id: overwrite.type === 0
      ? (roleMap.get(overwrite.id) || (overwrite.id === guildId ? guildId : overwrite.id))
      : overwrite.id,
    type: overwrite.type,
    allow: BigInt(overwrite.allow),
    deny: BigInt(overwrite.deny),
  }));
}

async function restoreBackup(guild, snapshot) {
  const roleMap = new Map([[guild.id, guild.id]]);
  const channelMap = new Map();
  const warnings = [];
  await Promise.all([guild.roles.fetch(), guild.channels.fetch()]);

  // Recreate missing roles and restore editable roles. Managed integration roles are never touched.
  for (const savedRole of snapshot.roles || []) {
    if (savedRole.id === guild.id) {
      roleMap.set(savedRole.id, guild.id);
      continue;
    }
    let role = guild.roles.cache.get(savedRole.id);
    if (role?.managed) {
      warnings.push(`Skipped managed role: ${savedRole.name}`);
      continue;
    }
    const roleData = {
      name: savedRole.name,
      color: savedRole.color,
      hoist: savedRole.hoist,
      mentionable: savedRole.mentionable,
      permissions: BigInt(savedRole.permissions),
    };
    if (savedRole.unicodeEmoji) roleData.unicodeEmoji = savedRole.unicodeEmoji;
    if (role) {
      await role.edit(roleData, "Restore from John-Bot server backup");
    } else {
      role = await guild.roles.create({
        ...roleData,
        reason: "Restore from John-Bot server backup",
      });
    }
    roleMap.set(savedRole.id, role.id);
  }

  // Restore role order after all roles exist.
  const rolePositions = (snapshot.roles || [])
    .filter(role => role.id !== guild.id && roleMap.has(role.id))
    .map(role => ({ role: roleMap.get(role.id), position: role.position }));
  if (rolePositions.length) {
    await guild.roles.setPositions(rolePositions).catch(error => {
      warnings.push(`Some role positions could not be restored: ${error.message}`);
    });
  }

  const savedChannels = [...(snapshot.channels || [])];
  const orderedChannels = [
    ...savedChannels.filter(channel => channel.type === ChannelType.GuildCategory),
    ...savedChannels.filter(channel => channel.type !== ChannelType.GuildCategory),
  ];

  for (const saved of orderedChannels) {
    const parent = saved.parentId ? channelMap.get(saved.parentId) || saved.parentId : null;
    const permissionOverwrites = permissionOverwritesForRestore(
      saved.permissionOverwrites, roleMap, guild.id
    );
    const options = {
      name: saved.name,
      type: saved.type,
      permissionOverwrites,
      reason: "Restore from John-Bot server backup",
    };
    if (parent) options.parent = parent;
    if (saved.topic !== undefined) options.topic = saved.topic;
    if (saved.nsfw !== undefined) options.nsfw = saved.nsfw;
    if (saved.rateLimitPerUser !== undefined) options.rateLimitPerUser = saved.rateLimitPerUser;
    if (saved.bitrate !== undefined) options.bitrate = saved.bitrate;
    if (saved.userLimit !== undefined) options.userLimit = saved.userLimit;
    if (saved.rtcRegion !== undefined) options.rtcRegion = saved.rtcRegion;
    if (saved.videoQualityMode !== undefined) options.videoQualityMode = saved.videoQualityMode;
    if (saved.defaultAutoArchiveDuration !== undefined) options.defaultAutoArchiveDuration = saved.defaultAutoArchiveDuration;
    if (saved.defaultThreadRateLimitPerUser !== undefined) options.defaultThreadRateLimitPerUser = saved.defaultThreadRateLimitPerUser;
    if (saved.availableTags !== undefined) options.availableTags = saved.availableTags;
    if (saved.defaultReactionEmoji !== undefined) options.defaultReactionEmoji = saved.defaultReactionEmoji;
    if (saved.defaultSortOrder !== undefined) options.defaultSortOrder = saved.defaultSortOrder;
    if (saved.defaultForumLayout !== undefined) options.defaultForumLayout = saved.defaultForumLayout;

    let channel = guild.channels.cache.get(saved.id);
    if (channel && channel.type !== saved.type) {
      warnings.push(`Channel type differs; created a restored copy: ${saved.name}`);
      channel = null;
    }
    if (channel) {
      await channel.edit(options);
      await channel.permissionOverwrites.set(permissionOverwrites, "Restore permissions from server backup");
    } else {
      channel = await guild.channels.create(options);
    }
    channelMap.set(saved.id, channel.id);
    if (typeof channel.setPosition === "function") {
      await channel.setPosition(saved.position).catch(error => {
        warnings.push(`Could not restore channel position for ${saved.name}: ${error.message}`);
      });
    }
  }

  // Restore selected server settings, remapping channel IDs where Discord assigned new IDs.
  const savedGuild = snapshot.guild || {};
  const guildSettings = {};
  for (const key of [
    "verificationLevel",
    "explicitContentFilter",
    "defaultMessageNotifications",
    "afkTimeout",
    "preferredLocale",
    "description",
    "premiumProgressBarEnabled",
  ]) {
    if (savedGuild[key] !== undefined && savedGuild[key] !== null) guildSettings[key] = savedGuild[key];
  }
  for (const key of ["afkChannelId", "systemChannelId", "rulesChannelId", "publicUpdatesChannelId"]) {
    if (savedGuild[key]) {
      const mapped = channelMap.get(savedGuild[key]) || savedGuild[key];
      if (guild.channels.cache.has(mapped)) guildSettings[key] = mapped;
    } else if (savedGuild[key] === null) {
      guildSettings[key] = null;
    }
  }
  if (Object.keys(guildSettings).length) {
    await guild.edit(guildSettings, "Restore server settings from John-Bot backup");
  }

  return {
    rolesRestored: roleMap.size - 1,
    channelsRestored: channelMap.size,
    warnings,
  };
}

async function handleServerBackupCommand(interaction) {
  if (!interaction.isChatInputCommand() || interaction.commandName !== "server") return false;

  if (interaction.user.id !== OWNER_ID) {
    await interaction.reply({
      content: "You are not allowed to use server backup commands.",
      ephemeral: true,
    });
    return true;
  }

  if (!interaction.guild) {
    await interaction.reply({ content: "This command can only be used inside a server.", ephemeral: true });
    return true;
  }

  const subcommand = interaction.options.getSubcommand();
  await interaction.deferReply({ ephemeral: true });

  try {
    const guild = interaction.guild;

    if (subcommand === "save") {
      await Promise.all([guild.roles.fetch(), guild.channels.fetch()]);
      const roles = guild.roles.cache
        .filter(role => !role.managed)
        .map(serializeRole)
        .sort((a, b) => a.position - b.position);
      const channels = guild.channels.cache
        .filter(channel => channel && typeof channel.permissionOverwrites !== "undefined")
        .map(serializeChannel)
        .sort((a, b) => a.position - b.position);
      const snapshot = {
        schemaVersion: 1,
        guild: {
          id: guild.id,
          name: guild.name,
          verificationLevel: guild.verificationLevel,
          explicitContentFilter: guild.explicitContentFilter,
          defaultMessageNotifications: guild.defaultMessageNotifications,
          afkTimeout: guild.afkTimeout,
          afkChannelId: guild.afkChannelId,
          systemChannelId: guild.systemChannelId,
          rulesChannelId: guild.rulesChannelId,
          publicUpdatesChannelId: guild.publicUpdatesChannelId,
          preferredLocale: guild.preferredLocale,
          description: guild.description,
          premiumProgressBarEnabled: guild.premiumProgressBarEnabled,
        },
        roles,
        channels,
      };
      const result = db.prepare(`
        INSERT INTO server_backups (guild_id, created_by, created_at, snapshot_json)
        VALUES (?, ?, ?, ?)
      `).run(guild.id, interaction.user.id, Date.now(), JSON.stringify(snapshot));

      const embed = new EmbedBuilder()
        .setColor(0x2ecc71)
        .setTitle("Server backup saved")
        .setDescription("The server structure and permissions have been saved to the bot's persistent database.")
        .addFields(
          { name: "Backup ID", value: String(result.lastInsertRowid), inline: true },
          { name: "Roles", value: String(roles.length), inline: true },
          { name: "Channels", value: String(channels.length), inline: true },
          { name: "Categories", value: String(channels.filter(channel => channel.type === ChannelType.GuildCategory).length), inline: true },
        )
        .setFooter({ text: "Messages and chat history are not included." })
        .setTimestamp(new Date());
      await interaction.editReply({ embeds: [embed] });
      console.log(`Server backup ${result.lastInsertRowid} saved for guild ${guild.id} by owner ${interaction.user.id}.`);
      return true;
    }

    if (subcommand === "restore") {
      const backupId = interaction.options.getInteger("backup_id", true);
      const backup = db.prepare(
        "SELECT * FROM server_backups WHERE id = ? AND guild_id = ?"
      ).get(backupId, guild.id);
      if (!backup) {
        await interaction.editReply("Backup not found for this server. The backup ID may be incorrect.");
        return true;
      }
      const snapshot = JSON.parse(backup.snapshot_json);
      if (snapshot.schemaVersion !== 1) {
        await interaction.editReply("This backup version is not supported by the restore system.");
        return true;
      }
      const result = await restoreBackup(guild, snapshot);
      const embed = new EmbedBuilder()
        .setColor(result.warnings.length ? 0xF1C40F : 0x2ECC71)
        .setTitle("Server restore completed")
        .setDescription("The backup was restored without deleting the backup or removing any current roles or channels.")
        .addFields(
          { name: "Backup ID", value: String(backupId), inline: true },
          { name: "Roles restored", value: String(result.rolesRestored), inline: true },
          { name: "Channels restored", value: String(result.channelsRestored), inline: true },
        )
        .setFooter({ text: "Existing extra roles and channels were left untouched. Messages are not restored." })
        .setTimestamp(new Date());
      if (result.warnings.length) {
        embed.addFields({ name: "Warnings", value: result.warnings.slice(0, 8).map(item => `• ${item}`).join("\n").slice(0, 1000) });
      }
      await interaction.editReply({ embeds: [embed] });
      console.log(`Server backup ${backupId} restored for guild ${guild.id} by owner ${interaction.user.id}.`);
      return true;
    }

    await interaction.editReply("Unknown server backup command.");
  } catch (error) {
    console.error("Server backup operation failed:", error);
    await interaction.editReply("The server backup operation failed. Check bot permissions, role hierarchy, and bot logs.");
  }
  return true;
}


async function runStartupBackupRestore(client) {
  const rawBackupId = process.env.SERVER_BACKUP_RESTORE_ID;
  if (!rawBackupId) return;

  const backupId = Number(rawBackupId);
  if (!Number.isSafeInteger(backupId) || backupId < 1) {
    console.error("SERVER_BACKUP_RESTORE_ID must be a positive integer.");
    return;
  }

  const backup = db.prepare("SELECT * FROM server_backups WHERE id = ?").get(backupId);
  if (!backup) {
    console.error(`Startup restore skipped: backup ${backupId} was not found in the local database.`);
    return;
  }

  const alreadyCompleted = db.prepare(
    "SELECT 1 FROM server_backup_restore_jobs WHERE backup_id = ? AND guild_id = ?"
  ).get(backupId, backup.guild_id);
  if (alreadyCompleted) {
    console.log(`Startup restore skipped: backup ${backupId} has already been restored successfully.`);
    return;
  }

  const guild = client.guilds.cache.get(backup.guild_id)
    || await client.guilds.fetch(backup.guild_id).catch(() => null);
  if (!guild) {
    console.error(`Startup restore failed: bot is not available in backup server ${backup.guild_id}.`);
    return;
  }

  try {
    const snapshot = JSON.parse(backup.snapshot_json);
    if (snapshot.schemaVersion !== 1) {
      throw new Error("Unsupported backup schema version.");
    }
    const result = await restoreBackup(guild, snapshot);
    db.prepare(
      "INSERT OR REPLACE INTO server_backup_restore_jobs (backup_id, guild_id, completed_at) VALUES (?, ?, ?)"
    ).run(backupId, backup.guild_id, Date.now());
    console.log(
      `Startup restore completed for backup ${backupId} on guild ${guild.id}. ` +
      `Roles: ${result.rolesRestored}; channels: ${result.channelsRestored}; warnings: ${result.warnings.length}.`
    );
    for (const warning of result.warnings) console.warn("Startup restore warning:", warning);
  } catch (error) {
    console.error(`Startup restore failed for backup ${backupId}:`, error);
  }
}

module.exports = { serverCommand, handleServerBackupCommand, runStartupBackupRestore };
