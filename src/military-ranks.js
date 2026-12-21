const { SlashCommandBuilder, EmbedBuilder } = require("discord.js");
const db = require("./database");
const config = require("./config");

const AUTHORIZED_ROLE_IDS = [
  "1584219715889537185",
  "1584215825793941524",
  "1584218976030953502",
  "1584218632093827102",
  "1584218321971052666",
  "1584220158673813715",
  "1584220194866331759",
  "1584220231272894644",
  "1584220265565659308",
];

const DENIED_COMMAND_ROLE_IDS = [
  "1584220444586942564", // Chieff Warriant Officer
  "1584220472470667478", // Warriant Officer
  "1584220513809473646", // Sergant Major
  "1584220538673430609", // First Sergant
  "1584220577550303292", // Master Sergant
  "1584220596735312015", // Staff Sergant
  "1584220627819307088", // Sergant
  "1584220746564247613", // Corporal
  "1584220774842241024", // Lance Corporal
  "1584220805036900402", // Private Frist Class
  "1584220829183647825", // Private
  "1584220886817439794", // Recruit
];

const NO_COOLDOWN_ROLE_IDS = [
  "1584215825793941524",
];

const COOLDOWN_BY_ROLE = new Map([
  ["1584219715889537185", 60 * 60 * 1000],
  ["1584220158673813715", 60 * 60 * 1000],
  ["1584220194866331759", 60 * 60 * 1000],
  ["1584220231272894644", 60 * 60 * 1000],
  ["1584220265565659308", 60 * 60 * 1000],
  ["1584220289108025404", 60 * 60 * 1000],
  ["1584220321211351173", 60 * 60 * 1000],
  ["1584218976030953502", 60 * 60 * 1000],
  ["1584218632093827102", 60 * 1000],
  ["1584218321971052666", 60 * 1000],
  ["1584220412865290250", 60 * 60 * 1000],
  ["1584220378387980348", 60 * 60 * 1000],
  ["1584220349443346492", 60 * 60 * 1000],
]);

const DEFAULT_COOLDOWN_MS = 60 * 60 * 1000;
const PROMOTION_TARGET_COOLDOWN_MS = 12 * 60 * 60 * 1000;

const RANKS = [
  { name: "General", id: "1584219715889537185" },
  { name: "Lieu. General", id: "1584220158673813715" },
  { name: "Major General", id: "1584220194866331759" },
  { name: "Brigadier General", id: "1584220231272894644" },
  { name: "Colonel", id: "1584220265565659308" },
  { name: "Lieu. Colonel", id: "1584220289108025404" },
  { name: "Major", id: "1584220321211351173" },
  { name: "Capitan", id: "1584220349443346492" },
  { name: "First Lieu.", id: "1584220378387980348" },
  { name: "Second Lieu", id: "1584220412865290250" },
  { name: "Chieff Warriant Officer", id: "1584220444586942564" },
  { name: "Warriant Officer", id: "1584220472470667478" },
  { name: "Sergant Major", id: "1584220513809473646" },
  { name: "First Sergant", id: "1584220538673430609" },
  { name: "Master Sergant", id: "1584220577550303292" },
  { name: "Staff Sergant", id: "1584220596735312015" },
  { name: "Sergant", id: "1584220627819307088" },
  { name: "Corporal", id: "1584220746564247613" },
  { name: "Lance Corporal", id: "1584220774842241024" },
  { name: "Private Frist Class", id: "1584220805036900402" },
  { name: "Private", id: "1584220829183647825" },
  { name: "Recruit", id: "1584220886817439794" },
];

db.exec(`
  CREATE TABLE IF NOT EXISTS military_rank_cooldowns (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    PRIMARY KEY (guild_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS military_rank_promotion_cooldowns (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    PRIMARY KEY (guild_id, user_id)
  );
`);

const militaryRankCommands = ["up", "down"].map(direction => {
  const isPromotion = direction === "up";
  const command = new SlashCommandBuilder()
    .setName(isPromotion ? "milrankup" : "milrankdown")
    .setDescription(isPromotion ? "Promote up to 12 members by one military rank." : "Demote up to 12 members by one military rank.");

  for (let i = 1; i <= 12; i++) {
    command.addUserOption(option =>
      option
        .setName(`member${i}`)
        .setDescription(`Member ${i} to ${isPromotion ? "promote" : "demote"}`)
        .setRequired(i === 1)
    );
  }

  return command.toJSON();
});

function getExecutorCooldown(member) {
  const roleIds = member.roles.cache;
  if (NO_COOLDOWN_ROLE_IDS.some(id => roleIds.has(id))) return 0;

  const rankRoleIds = new Set(RANKS.map(rank => rank.id));
  const durations = [...roleIds.keys()]
    .map(id => {
      if (COOLDOWN_BY_ROLE.has(id)) return COOLDOWN_BY_ROLE.get(id);
      if (AUTHORIZED_ROLE_IDS.includes(id) || rankRoleIds.has(id)) return DEFAULT_COOLDOWN_MS;
      return null;
    })
    .filter(duration => duration !== null);

  return durations.length ? Math.min(...durations) : DEFAULT_COOLDOWN_MS;
}

function reserveCooldown(guildId, userId, duration) {
  if (duration === 0) return { allowed: true, expiresAt: null };

  const now = Date.now();
  const reserve = db.transaction(() => {
    const current = db.prepare(
      "SELECT expires_at FROM military_rank_cooldowns WHERE guild_id = ? AND user_id = ?"
    ).get(guildId, userId);

    if (current && current.expires_at > now) {
      return { allowed: false, expiresAt: current.expires_at };
    }

    const expiresAt = now + duration;
    db.prepare(`
      INSERT INTO military_rank_cooldowns (guild_id, user_id, expires_at)
      VALUES (?, ?, ?)
      ON CONFLICT(guild_id, user_id) DO UPDATE SET expires_at = excluded.expires_at
    `).run(guildId, userId, expiresAt);

    return { allowed: true, expiresAt };
  });

  return reserve();
}

function getPromotionCooldown(guildId, userId) {
  return db.prepare(
    "SELECT expires_at FROM military_rank_promotion_cooldowns WHERE guild_id = ? AND user_id = ?"
  ).get(guildId, userId) || null;
}

function setPromotionCooldown(guildId, userId) {
  const expiresAt = Date.now() + PROMOTION_TARGET_COOLDOWN_MS;
  db.prepare(`
    INSERT INTO military_rank_promotion_cooldowns (guild_id, user_id, expires_at)
    VALUES (?, ?, ?)
    ON CONFLICT(guild_id, user_id) DO UPDATE SET expires_at = excluded.expires_at
  `).run(guildId, userId, expiresAt);
  return expiresAt;
}

function clearCooldown(guildId, userId) {
  db.prepare(
    "DELETE FROM military_rank_cooldowns WHERE guild_id = ? AND user_id = ?"
  ).run(guildId, userId);
}

function formatRemaining(ms) {
  const totalMinutes = Math.ceil(ms / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  const parts = [];
  if (days) parts.push(`${days}d`);
  if (hours) parts.push(`${hours}h`);
  if (minutes || !parts.length) parts.push(`${minutes}m`);
  return parts.join(" ");
}

async function logRankChange(guild, actorId, targetId, direction, oldRank, newRank) {
  if (!config.ticketLogChannelId) return;

  const channel = await guild.channels.fetch(config.ticketLogChannelId).catch(() => null);
  if (!channel?.isTextBased()) return;

  const promoted = direction === "up";
  const embed = new EmbedBuilder()
    .setColor(promoted ? 0x2ECC71 : 0xE67E22)
    .setTitle(promoted ? "Military Rank Promotion" : "Military Rank Demotion")
    .setDescription([
      `Member: <@${targetId}>`,
      `Previous rank: **${oldRank.name}**`,
      `New rank: **${newRank.name}**`,
      `Performed by: <@${actorId}>`,
    ].join("\n"))
    .setTimestamp();

  await channel.send({ embeds: [embed], allowedMentions: { users: [] } }).catch(() => {});
}

async function handleMilitaryRankCommand(interaction) {
  if (!interaction.isChatInputCommand()) return false;
  if (!["milrankup", "milrankdown"].includes(interaction.commandName)) return false;

  if (!interaction.guild) {
    await interaction.reply({ content: "This command can only be used in a server.", ephemeral: true });
    return true;
  }

  const actor = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
  if (
    !actor ||
    DENIED_COMMAND_ROLE_IDS.some(id => actor.roles.cache.has(id)) ||
    !AUTHORIZED_ROLE_IDS.some(id => actor.roles.cache.has(id))
  ) {
    await interaction.reply({
      content: "You do not have permission to use military rank commands.",
      ephemeral: true,
    });
    return true;
  }

  const selectedUsers = [];
  for (let i = 1; i <= 12; i++) {
    const user = interaction.options.getUser(`member${i}`);
    if (user) selectedUsers.push(user);
  }

  if (selectedUsers.length === 0) {
    await interaction.reply({ content: "Select at least one member.", ephemeral: true });
    return true;
  }

  const uniqueUsers = [...new Map(selectedUsers.map(user => [user.id, user])).values()];
  if (uniqueUsers.length !== selectedUsers.length) {
    await interaction.reply({ content: "You cannot select the same member more than once.", ephemeral: true });
    return true;
  }

  const cooldownDuration = getExecutorCooldown(actor);
  const cooldown = reserveCooldown(interaction.guildId, interaction.user.id, cooldownDuration);
  if (!cooldown.allowed) {
    await interaction.reply({
      content: `You can use a military rank command again in **${formatRemaining(cooldown.expiresAt - Date.now())}**.`,
      ephemeral: true,
    });
    return true;
  }

  await interaction.deferReply();
  const direction = interaction.commandName === "milrankup" ? "up" : "down";
  const action = direction === "up" ? "promoted" : "demoted";
  const results = [];
  let successCount = 0;

  for (const selectedUser of uniqueUsers) {
    try {
      const target = await interaction.guild.members.fetch(selectedUser.id).catch(() => null);
      if (!target) throw new Error("User is not a member of this server.");

      const heldRanks = RANKS
        .map((rank, index) => ({ ...rank, index }))
        .filter(rank => target.roles.cache.has(rank.id));

      if (heldRanks.length === 0) throw new Error("No military rank role.");
      if (heldRanks.length > 1) throw new Error("Multiple military rank roles; fix roles first.");

      const current = heldRanks[0];

      if (direction === "up") {
        const promotionCooldown = getPromotionCooldown(interaction.guildId, target.id);
        if (promotionCooldown && promotionCooldown.expires_at > Date.now()) {
          throw new Error(`This member cannot be promoted again for **${formatRemaining(promotionCooldown.expires_at - Date.now())}**.`);
        }
      }

      const nextIndex = direction === "up" ? current.index - 1 : current.index + 1;
      if (nextIndex < 0) throw new Error("Already has the highest rank: General.");
      if (nextIndex >= RANKS.length) throw new Error("Already has the lowest rank: Recruit.");

      const next = RANKS[nextIndex];
      const currentRole = await interaction.guild.roles.fetch(current.id).catch(() => null);
      const nextRole = await interaction.guild.roles.fetch(next.id).catch(() => null);
      if (!currentRole || !nextRole) throw new Error("A configured rank role could not be found.");
      if (!currentRole.editable || !nextRole.editable) {
        throw new Error("Bot cannot manage these roles; check Manage Roles and role hierarchy.");
      }

      await target.roles.add(nextRole, `Military rank change by ${interaction.user.tag}`);
      try {
        await target.roles.remove(currentRole, `Military rank change by ${interaction.user.tag}`);
      } catch (error) {
        await target.roles.remove(nextRole, "Rolling back incomplete military rank change").catch(() => {});
        throw new Error("Could not remove previous rank; change was rolled back.");
      }

      if (direction === "up") {
        setPromotionCooldown(interaction.guildId, target.id);
      }

      successCount++;
      results.push(`✅ <@${target.id}>: **${current.name}** → **${next.name}**`);
      await logRankChange(interaction.guild, interaction.user.id, target.id, direction, current, next);
    } catch (error) {
      results.push(`❌ <@${selectedUser.id}>: ${error.message || "Rank change failed."}`);
    }
  }

  if (successCount === 0 && cooldownDuration > 0) {
    clearCooldown(interaction.guildId, interaction.user.id);
  }

  const heading = `**Military rank ${direction === "up" ? "promotion" : "demotion"} — ${successCount}/${uniqueUsers.length} successful**`;
  await interaction.editReply({
    content: [heading, ...results].join("\n"),
    allowedMentions: { users: [] },
  });
  return true;
}

module.exports = { militaryRankCommands, handleMilitaryRankCommand };
