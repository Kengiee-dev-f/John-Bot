const {
  SlashCommandBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits,
} = require("discord.js");
const db = require("./database");

const COHOST_ROLE_ID = "1584623286376075294";
const SESSION_TYPES = {
  ssu: { title: "SSU", pingRoleId: "1584221381636391133" },
  bssu: { title: "BSSU", pingRoleId: "1584219340029563012" },
};

db.exec(`
  CREATE TABLE IF NOT EXISTS startup_sessions (
    guild_id TEXT NOT NULL,
    session_type TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    message_id TEXT NOT NULL,
    host_id TEXT NOT NULL,
    cohost_id TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    ended_at INTEGER,
    PRIMARY KEY (guild_id, session_type)
  );
`);

const startupCommands = Object.entries(SESSION_TYPES).map(([name, info]) =>
  new SlashCommandBuilder()
    .setName(name)
    .setDescription(`Start or end a ${info.title} session.`)
    .toJSON()
);

function buildSessionMessage(type, hostId, cohostId = null, ended = false) {
  const info = SESSION_TYPES[type];
  const content = [
    `<@&${info.pingRoleId}>`,
    `# ${info.title}`,
    `Server startup host: <@${hostId}>`,
    `Co-Host: ${cohostId ? `<@${cohostId}>` : "N/A"}`,
  ].join("\n");

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`ssu:cohost:${type}`)
      .setLabel(ended ? "SSU Ended" : "Become Co-Host")
      .setStyle(ButtonStyle.Primary)
      .setDisabled(ended || Boolean(cohostId))
  );

  return { content, components: [row] };
}

async function handleStartupCommand(interaction) {
  if (!interaction.isChatInputCommand() || !SESSION_TYPES[interaction.commandName]) return false;

  const type = interaction.commandName;
  const active = db.prepare(
    "SELECT * FROM startup_sessions WHERE guild_id = ? AND session_type = ? AND active = 1"
  ).get(interaction.guildId, type);

  if (active) {
    db.prepare(
      "UPDATE startup_sessions SET active = 0, ended_at = ? WHERE guild_id = ? AND session_type = ?"
    ).run(Date.now(), interaction.guildId, type);

    const channel = await interaction.guild.channels.fetch(active.channel_id).catch(() => null);
    const original = channel?.isTextBased()
      ? await channel.messages.fetch(active.message_id).catch(() => null)
      : null;

    if (original) {
      await original.edit(buildSessionMessage(type, active.host_id, active.cohost_id, true));
      await original.reply({
        content: `**${SESSION_TYPES[type].title} has ended.**`,
        allowedMentions: { parse: [] },
      });
    }

    await interaction.reply({
      content: original
        ? `${SESSION_TYPES[type].title} ended.`
        : `The active ${SESSION_TYPES[type].title} was marked as ended, but its original message could not be found.`,
      ephemeral: true,
    });
    return true;
  }

  const message = await interaction.channel.send({
    ...buildSessionMessage(type, interaction.user.id),
    allowedMentions: { roles: [SESSION_TYPES[type].pingRoleId], users: [interaction.user.id] },
  });

  db.prepare(`
    INSERT INTO startup_sessions
      (guild_id, session_type, channel_id, message_id, host_id, cohost_id, active, created_at, ended_at)
    VALUES (?, ?, ?, ?, ?, NULL, 1, ?, NULL)
    ON CONFLICT(guild_id, session_type) DO UPDATE SET
      channel_id = excluded.channel_id,
      message_id = excluded.message_id,
      host_id = excluded.host_id,
      cohost_id = NULL,
      active = 1,
      created_at = excluded.created_at,
      ended_at = NULL
  `).run(
    interaction.guildId,
    type,
    interaction.channelId,
    message.id,
    interaction.user.id,
    Date.now()
  );

  await interaction.reply({ content: `${SESSION_TYPES[type].title} started.`, ephemeral: true });
  return true;
}

async function handleStartupButton(interaction) {
  if (!interaction.isButton() || !interaction.customId.startsWith("ssu:cohost:")) return false;

  const type = interaction.customId.split(":")[2];
  const info = SESSION_TYPES[type];
  if (!info) return false;

  const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
  if (!member?.roles.cache.has(COHOST_ROLE_ID)) {
    await interaction.reply({
      content: "You need the Co-Host role to claim this position.",
      ephemeral: true,
    });
    return true;
  }

  const session = db.prepare(
    "SELECT * FROM startup_sessions WHERE guild_id = ? AND session_type = ? AND active = 1"
  ).get(interaction.guildId, type);

  if (!session || session.message_id !== interaction.message.id) {
    await interaction.reply({ content: "This startup session has already ended.", ephemeral: true });
    return true;
  }

  if (session.cohost_id) {
    await interaction.reply({ content: `The Co-Host position is already taken by <@${session.cohost_id}>.`, ephemeral: true });
    return true;
  }

  const claimed = db.prepare(
    "UPDATE startup_sessions SET cohost_id = ? WHERE guild_id = ? AND session_type = ? AND active = 1 AND cohost_id IS NULL"
  ).run(interaction.user.id, interaction.guildId, type);

  if (!claimed.changes) {
    await interaction.reply({ content: "Someone else just claimed the Co-Host position.", ephemeral: true });
    return true;
  }

  await interaction.update(buildSessionMessage(type, session.host_id, interaction.user.id));
  return true;
}

async function handleStartupInteraction(interaction) {
  if (await handleStartupButton(interaction)) return true;
  return handleStartupCommand(interaction);
}

module.exports = { startupCommands, handleStartupInteraction };
