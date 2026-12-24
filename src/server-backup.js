const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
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
`);

const serverCommand = new SlashCommandBuilder()
  .setName("server")
  .setDescription("Server backup management.")
  .addSubcommand(subcommand =>
    subcommand
      .setName("save")
      .setDescription("Save a backup of this server's structure and permissions.")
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

async function handleServerBackupCommand(interaction) {
  if (!interaction.isChatInputCommand() || interaction.commandName !== "server") return false;

  if (interaction.user.id !== OWNER_ID) {
    await interaction.reply({
      content: "You are not allowed to use server backup commands.",
      ephemeral: true,
    });
    return true;
  }

  if (interaction.options.getSubcommand() !== "save") return false;
  if (!interaction.guild) {
    await interaction.reply({ content: "This command can only be used inside a server.", ephemeral: true });
    return true;
  }

  await interaction.deferReply({ ephemeral: true });

  try {
    const guild = interaction.guild;
    await Promise.all([
      guild.roles.fetch(),
      guild.channels.fetch(),
    ]);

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
        { name: "Categories", value: String(channels.filter(channel => channel.type === 4).length), inline: true },
      )
      .setFooter({ text: "Messages and chat history are not included." })
      .setTimestamp(new Date());

    await interaction.editReply({ embeds: [embed] });
    console.log(`Server backup ${result.lastInsertRowid} saved for guild ${guild.id} by owner ${interaction.user.id}.`);
  } catch (error) {
    console.error("Server backup failed:", error);
    await interaction.editReply("The backup could not be completed. Check the bot logs for details.");
  }

  return true;
}

module.exports = { serverCommand, handleServerBackupCommand };
