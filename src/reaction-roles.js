const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
} = require("discord.js");
const db = require("./database");

const PANEL_CHANNEL_ID = "1583963471186497546";
const SIDE_LOCK_MS = 15 * 24 * 60 * 60 * 1000;
const CLICK_COOLDOWN_MS = 10 * 1000;
const SHARED_SIDE_ROLE = "1584220886817439794";

const SIDES = {
  germany: {
    label: "Germany Side",
    roleIds: [SHARED_SIDE_ROLE, "1584221068917350611"],
    otherRoleId: "1584221100399788235",
  },
  france: {
    label: "French Side",
    roleIds: [SHARED_SIDE_ROLE, "1584221100399788235"],
    otherRoleId: "1584221068917350611",
  },
};

const TOPIC_ROLES = [
  ["announcements", "Announcements", "1584221273104326746"],
  ["development", "Development", "1584221314271412345"],
  ["tryouts", "Tryouts", "1584221345464590336"],
  ["ssu", "SSU", "1584221381636391133"],
  ["polls", "Polls", "1584221413273903154"],
  ["random", "Random Stuff", "1584221447004487791"],
];

const cooldowns = new Map();

db.exec(`
  CREATE TABLE IF NOT EXISTS reaction_role_sides (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    side TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    PRIMARY KEY (guild_id, user_id)
  );
`);

const getSide = db.prepare(
  "SELECT side, expires_at FROM reaction_role_sides WHERE guild_id = ? AND user_id = ?"
);
const saveSide = db.prepare(`
  INSERT INTO reaction_role_sides (guild_id, user_id, side, expires_at)
  VALUES (?, ?, ?, ?)
  ON CONFLICT(guild_id, user_id) DO UPDATE SET
    side = excluded.side,
    expires_at = excluded.expires_at
`);

const setupCommand = new SlashCommandBuilder()
  .setName("reactionroleset")
  .setDescription("Publish the faction and notification role panels.")
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .toJSON();

function buildSideMessage() {
  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle("THE GREAT WAR — CHOOSE YOUR SIDE")
    .setDescription(
      "The year is 1914. Europe stands on the edge of a conflict unlike anything the world has ever witnessed.\n\n" +
      "Tensions between nations have reached their breaking point. Alliances have been formed, armies are mobilizing, and millions of soldiers are preparing to fight for their countries.\n\n" +
      "On one side stands the German Empire, determined to secure its position in Europe.\n\n" +
      "On the other stands France, ready to defend its homeland and its allies.\n\n" +
      "History is waiting to be written. Your decisions, loyalty, and actions will shape the events that follow.\n\n" +
      "There is no turning back once you make your choice.\n\n" +
      "**Now, you pick your side...**"
    )
    .addFields({
      name: "⚠️ Important warning",
      value: "Your faction choice is locked for **15 days**. During this period, you cannot switch sides. Choose carefully.",
    });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("faction:germany")
      .setLabel("Germany Side")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("faction:france")
      .setLabel("French Side")
      .setStyle(ButtonStyle.Danger)
  );

  return { embeds: [embed], components: [row] };
}

function buildNotificationMessages() {
  const embed = new EmbedBuilder()
    .setColor(0x2b2d31)
    .setTitle("NOTIFICATION ROLES")
    .setDescription(
      "Choose which server updates you want to be notified about. You will receive the selected role and may be pinged when announcements are posted in the relevant sections, such as announcements, development updates, tryouts or SSU sessions.\n\n" +
      "Click a button again to remove the corresponding role. You can select as many as you want."
    );

  const buttons = TOPIC_ROLES.map(([key, label]) =>
    new ButtonBuilder()
      .setCustomId(`notify:${key}`)
      .setLabel(label)
      .setStyle(ButtonStyle.Primary)
  );

  const rows = [
    new ActionRowBuilder().addComponents(...buttons.slice(0, 5)),
    new ActionRowBuilder().addComponents(...buttons.slice(5)),
  ];
  return { embeds: [embed], components: rows };
}

async function handleReactionRoles(interaction) {
  if (interaction.isChatInputCommand() && interaction.commandName === "reactionroleset") {
    await interaction.deferReply({ ephemeral: true });
    const channel = await interaction.client.channels.fetch(PANEL_CHANNEL_ID).catch(() => null);
    if (!channel || !channel.isTextBased() || !channel.send) {
      await interaction.editReply("I couldn't access the configured reaction-role channel. Check the channel ID and my channel permissions.");
      return true;
    }

    await channel.send(buildSideMessage());
    await channel.send(buildNotificationMessages());
    await interaction.editReply(`Both role panels have been posted in <#${PANEL_CHANNEL_ID}>.`);
    return true;
  }

  if (!interaction.isButton()) return false;
  const [type, key] = interaction.customId.split(":");
  if (type !== "faction" && type !== "notify") return false;

  const now = Date.now();
  const cooldownKey = `${interaction.guildId}:${interaction.user.id}`;
  const expires = cooldowns.get(cooldownKey) || 0;
  if (expires > now) {
    await interaction.reply({
      content: `Please wait ${Math.ceil((expires - now) / 1000)} seconds before clicking another role button.`,
      ephemeral: true,
    });
    return true;
  }
  cooldowns.set(cooldownKey, now + CLICK_COOLDOWN_MS);

  const member = await interaction.guild.members.fetch(interaction.user.id);
  if (type === "faction") {
    const selected = SIDES[key];
    if (!selected) {
      await interaction.reply({ content: "Unknown faction selection.", ephemeral: true });
      return true;
    }

    const current = getSide.get(interaction.guildId, interaction.user.id);
    if (current && current.expires_at > now) {
      const remainingDays = Math.ceil((current.expires_at - now) / (24 * 60 * 60 * 1000));
      await interaction.reply({
        content: `Your faction is already set to **${SIDES[current.side]?.label || current.side}**. You can choose a different side in ${remainingDays} day(s).`,
        ephemeral: true,
      });
      return true;
    }

    await member.roles.remove([SIDES.germany.otherRoleId, SIDES.france.otherRoleId]).catch(() => {});
    await member.roles.add(selected.roleIds);
    saveSide.run(interaction.guildId, interaction.user.id, key, now + SIDE_LOCK_MS);
    await interaction.reply({
      content: `You joined **${selected.label}**. Your choice is now locked for 15 days.`,
      ephemeral: true,
    });
    return true;
  }

  const topic = TOPIC_ROLES.find(([topicKey]) => topicKey === key);
  if (!topic) {
    await interaction.reply({ content: "Unknown notification role.", ephemeral: true });
    return true;
  }

  const roleId = topic[2];
  const role = await interaction.guild.roles.fetch(roleId).catch(() => null);
  if (!role) {
    await interaction.reply({ content: "That role could not be found. Please contact a server administrator.", ephemeral: true });
    return true;
  }

  if (member.roles.cache.has(roleId)) {
    await member.roles.remove(roleId);
    await interaction.reply({ content: `The **${topic[1]}** role has been removed.`, ephemeral: true });
  } else {
    await member.roles.add(roleId);
    await interaction.reply({ content: `The **${topic[1]}** role has been added.`, ephemeral: true });
  }
  return true;
}

module.exports = { handleReactionRoles, reactionRoleCommands: [setupCommand] };
