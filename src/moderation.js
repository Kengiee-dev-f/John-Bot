const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  ChannelType,
} = require("discord.js");
const db = require("./database");
const config = require("./config");

const MODERATOR_ROLE_IDS = ["1584215825793941524", "1584218632093827102"];
const MAX_TIMEOUT_MS = 28 * 24 * 60 * 60 * 1000;

db.exec(`
CREATE TABLE IF NOT EXISTS moderation_warnings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  moderator_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_moderation_warnings_user
ON moderation_warnings(guild_id, user_id, created_at);
`);

const commands = [
  new SlashCommandBuilder().setName("ban").setDescription("Ban a member from the server.")
    .addUserOption(o => o.setName("user").setDescription("Member to ban").setRequired(true))
    .addStringOption(o => o.setName("reason").setDescription("Reason for the ban").setMaxLength(500)),
  new SlashCommandBuilder().setName("kick").setDescription("Kick a member from the server.")
    .addUserOption(o => o.setName("user").setDescription("Member to kick").setRequired(true))
    .addStringOption(o => o.setName("reason").setDescription("Reason for the kick").setMaxLength(500)),
  new SlashCommandBuilder().setName("timeout").setDescription("Temporarily prevent a member from interacting.")
    .addUserOption(o => o.setName("user").setDescription("Member to timeout").setRequired(true))
    .addIntegerOption(o => o.setName("duration").setDescription("Duration in minutes (1-40320)").setMinValue(1).setMaxValue(40320).setRequired(true))
    .addStringOption(o => o.setName("reason").setDescription("Reason for the timeout").setMaxLength(500)),
  new SlashCommandBuilder().setName("warn").setDescription("Give a member a recorded warning.")
    .addUserOption(o => o.setName("user").setDescription("Member to warn").setRequired(true))
    .addStringOption(o => o.setName("reason").setDescription("Reason for the warning").setMaxLength(500).setRequired(true)),
  new SlashCommandBuilder().setName("warnings").setDescription("Show a member's warning history.")
    .addUserOption(o => o.setName("user").setDescription("Member whose warnings to show").setRequired(true)),
  new SlashCommandBuilder().setName("unwarn").setDescription("Remove a warning by its ID.")
    .addIntegerOption(o => o.setName("id").setDescription("Warning ID to remove").setMinValue(1).setRequired(true)),
  new SlashCommandBuilder().setName("lock").setDescription("Prevent @everyone from sending messages in this channel."),
  new SlashCommandBuilder().setName("unlock").setDescription("Allow @everyone to send messages in this channel again."),
].map(command => command.toJSON());

function isAuthorized(member) {
  return Boolean(member && (
    member.permissions.has(PermissionFlagsBits.Administrator) ||
    MODERATOR_ROLE_IDS.some(roleId => member.roles.cache.has(roleId))
  ));
}

function safeReason(value, fallback) {
  return (value || fallback).trim().slice(0, 500);
}

async function logModeration(guild, title, description, color = 0x5865F2) {
  if (!config.ticketLogChannelId) return;
  const channel = await guild.channels.fetch(config.ticketLogChannelId).catch(() => null);
  if (channel?.isTextBased()) {
    await channel.send({ embeds: [new EmbedBuilder().setColor(color).setTitle(title).setDescription(description).setTimestamp()] }).catch(() => {});
  }
}

async function getTarget(interaction, optionName = "user") {
  const user = interaction.options.getUser(optionName, true);
  const member = await interaction.guild.members.fetch(user.id).catch(() => null);
  if (!member) throw new Error("That user is not a member of this server.");
  if (user.id === interaction.user.id) throw new Error("You cannot use this command on yourself.");
  if (user.id === interaction.guild.ownerId) throw new Error("You cannot use this command on the server owner.");
  if (member.id === interaction.client.user.id) throw new Error("You cannot use this command on the bot itself.");
  const actor = await interaction.guild.members.fetch(interaction.user.id);
  if (interaction.user.id !== interaction.guild.ownerId && actor.roles.highest.comparePositionTo(member.roles.highest) <= 0) {
    throw new Error("Your highest role must be above the target member's highest role.");
  }
  return { user, member };
}

async function handleModerationCommand(interaction) {
  if (!interaction.isChatInputCommand() || !commands.some(command => command.name === interaction.commandName)) return false;

  if (!isAuthorized(interaction.member)) {
    await interaction.reply({ content: "You do not have permission to use moderation commands.", ephemeral: true });
    return true;
  }

  const name = interaction.commandName;
  const guild = interaction.guild;
  if (!guild) {
    await interaction.reply({ content: "This command can only be used in a server.", ephemeral: true });
    return true;
  }

  try {
    if (name === "lock" || name === "unlock") {
      const channel = interaction.channel;
      if (!channel || !channel.isTextBased() || !channel.permissionOverwrites) {
        await interaction.reply({ content: "This channel cannot be locked or unlocked.", ephemeral: true });
        return true;
      }
      await interaction.deferReply({ ephemeral: true });
      const everyoneId = guild.roles.everyone.id;
      await channel.permissionOverwrites.edit(everyoneId, {
        SendMessages: name === "lock" ? false : null,
      }, { reason: `${name === "lock" ? "Channel locked" : "Channel unlocked"} by ${interaction.user.tag}` });
      const description = name === "lock"
        ? `🔒 <#${channel.id}> has been locked by <@${interaction.user.id}>.`
        : `🔓 <#${channel.id}> has been unlocked by <@${interaction.user.id}>.`;
      await interaction.editReply(name === "lock" ? "Channel locked." : "Channel unlocked.");
      await logModeration(guild, name === "lock" ? "Channel Locked" : "Channel Unlocked", description);
      return true;
    }

    if (name === "warnings") {
      const user = interaction.options.getUser("user", true);
      const rows = db.prepare("SELECT id, moderator_id, reason, created_at FROM moderation_warnings WHERE guild_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 20").all(guild.id, user.id);
      if (!rows.length) {
        await interaction.reply({ content: `No warnings found for <@${user.id}>.`, ephemeral: true });
        return true;
      }
      const description = rows.map(row =>
        `**#${row.id}** • <t:${Math.floor(row.created_at / 1000)}:f>\nReason: ${row.reason}\nModerator: <@${row.moderator_id}>`
      ).join("\n\n");
      await interaction.reply({
        embeds: [new EmbedBuilder().setColor(0xF1C40F).setTitle(`Warnings for ${user.tag}`).setDescription(description).setFooter({ text: `Showing ${rows.length} most recent warning(s)` })],
        ephemeral: true,
      });
      return true;
    }

    if (name === "unwarn") {
      const id = interaction.options.getInteger("id", true);
      const row = db.prepare("SELECT * FROM moderation_warnings WHERE id = ? AND guild_id = ?").get(id, guild.id);
      if (!row) {
        await interaction.reply({ content: "Warning not found on this server.", ephemeral: true });
        return true;
      }
      db.prepare("DELETE FROM moderation_warnings WHERE id = ?").run(id);
      await interaction.reply({ content: `Warning **#${id}** has been removed.`, ephemeral: true });
      await logModeration(guild, "Warning Removed", `Warning **#${id}** for <@${row.user_id}> was removed by <@${interaction.user.id}>.`);
      return true;
    }

    if (name === "warn") {
      const user = interaction.options.getUser("user", true);
      if (user.bot) throw new Error("You cannot warn a bot account.");
      const reason = safeReason(interaction.options.getString("reason"), "No reason provided.");
      const result = db.prepare("INSERT INTO moderation_warnings(guild_id,user_id,moderator_id,reason,created_at) VALUES(?,?,?,?,?)").run(guild.id, user.id, interaction.user.id, reason, Date.now());
      await interaction.reply({ content: `<@${user.id}> has been warned. Warning ID: **#${result.lastInsertRowid}**.\nReason: ${reason}`, allowedMentions: { users: [user.id] } });
      await logModeration(guild, "Member Warned", `Member: <@${user.id}>\nModerator: <@${interaction.user.id}>\nWarning ID: **#${result.lastInsertRowid}**\nReason: ${reason}`, 0xF1C40F);
      return true;
    }

    const { user, member } = await getTarget(interaction);
    const reason = safeReason(interaction.options.getString("reason"), "No reason provided.");

    if (name === "kick") {
      if (!member.kickable) throw new Error("I cannot kick this member. Check my Kick Members permission and role position.");
      await interaction.deferReply({ ephemeral: true });
      await member.kick(`Moderator: ${interaction.user.tag} | Reason: ${reason}`);
      await interaction.editReply(`Kicked **${user.tag}**. Reason: ${reason}`);
      await logModeration(guild, "Member Kicked", `Member: <@${user.id}>\nModerator: <@${interaction.user.id}>\nReason: ${reason}`, 0xE67E22);
      return true;
    }

    if (name === "ban") {
      if (!member.bannable) throw new Error("I cannot ban this member. Check my Ban Members permission and role position.");
      await interaction.deferReply({ ephemeral: true });
      await member.ban({ reason: `Moderator: ${interaction.user.tag} | Reason: ${reason}` });
      await interaction.editReply(`Banned **${user.tag}**. Reason: ${reason}`);
      await logModeration(guild, "Member Banned", `Member: <@${user.id}>\nModerator: <@${interaction.user.id}>\nReason: ${reason}`, 0xE74C3C);
      return true;
    }

    if (name === "timeout") {
      const duration = interaction.options.getInteger("duration", true);
      if (!member.moderatable) throw new Error("I cannot timeout this member. Check my Moderate Members permission and role position.");
      await interaction.deferReply({ ephemeral: true });
      await member.timeout(duration * 60 * 1000, `Moderator: ${interaction.user.tag} | Reason: ${reason}`);
      await interaction.editReply(`Timed out **${user.tag}** for **${duration} minute(s)**. Reason: ${reason}`);
      await logModeration(guild, "Member Timed Out", `Member: <@${user.id}>\nModerator: <@${interaction.user.id}>\nDuration: ${duration} minute(s)\nReason: ${reason}`, 0xE67E22);
      return true;
    }
  } catch (error) {
    const message = error.message || "The moderation action failed.";
    if (interaction.deferred || interaction.replied) await interaction.followUp({ content: message, ephemeral: true }).catch(() => {});
    else await interaction.reply({ content: message, ephemeral: true }).catch(() => {});
    return true;
  }
  return false;
}

module.exports = { moderationCommands: commands, handleModerationCommand };
