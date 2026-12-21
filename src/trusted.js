const { SlashCommandBuilder } = require("discord.js");
const db = require("./database");

// Permanent bot owner protection. This ID cannot be removed from protection.
const OWNER_ID = "1191814686644117537";

db.exec(`
CREATE TABLE IF NOT EXISTS trusted_users (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  added_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id)
);

CREATE TABLE IF NOT EXISTS trusted_managers (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  added_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id)
);
`);

function isTrustedManager(guildId, userId) {
  return userId === OWNER_ID || Boolean(
    db.prepare("SELECT 1 FROM trusted_managers WHERE guild_id = ? AND user_id = ?").get(guildId, userId)
  );
}

async function handleTrustedCommand(interaction) {
  if (!interaction.isChatInputCommand()) return false;

  if (interaction.commandName === "trusteddd") {
    if (interaction.user.id !== OWNER_ID) {
      await interaction.reply({ content: "Only the permanent bot owner can manage Trusted Managers.", ephemeral: true });
      return true;
    }

    const action = interaction.options.getSubcommand();
    if (action === "add" || action === "remove") {
      const userId = interaction.options.getString("user_id", true).trim();
      if (!/^\\d{17,20}$/.test(userId)) {
        await interaction.reply({ content: "Invalid Discord user ID. Provide the numeric ID only.", ephemeral: true });
        return true;
      }
      if (userId === OWNER_ID) {
        await interaction.reply({ content: "The bot owner already has permanent Trusted Manager access.", ephemeral: true });
        return true;
      }

      if (action === "add") {
        const result = db.prepare("INSERT OR IGNORE INTO trusted_managers (guild_id, user_id, added_by, created_at) VALUES (?, ?, ?, ?)")
          .run(interaction.guildId, userId, interaction.user.id, Date.now());
        await interaction.reply({
          content: result.changes
            ? `<@\${userId}> can now manage ordinary Trusted users. This does not automatically add them to Trusted.`
            : `<@\${userId}> is already a Trusted Manager.`,
          ephemeral: true,
          allowedMentions: { users: [] },
        });
        return true;
      }

      const result = db.prepare("DELETE FROM trusted_managers WHERE guild_id = ? AND user_id = ?").run(interaction.guildId, userId);
      await interaction.reply({
        content: result.changes
          ? `<@\${userId}> is no longer a Trusted Manager.`
          : `<@\${userId}> was not a Trusted Manager.`,
        ephemeral: true,
        allowedMentions: { users: [] },
      });
      return true;
    }

    if (action === "list") {
      const rows = db.prepare("SELECT user_id FROM trusted_managers WHERE guild_id = ? ORDER BY created_at ASC").all(interaction.guildId);
      const lines = [`👑 <@\${OWNER_ID}> — Permanent Owner`, ...rows.map((row, i) => `\${i + 1}. <@\${row.user_id}> — Trusted Manager`)];
      await interaction.reply({ content: `**Trusted Managers (\${lines.length}):**\\n\${lines.join("\\n")}`, ephemeral: true, allowedMentions: { users: [] } });
      return true;
    }
    return true;
  }

  if (interaction.commandName !== "trusted") return false;

  if (!isTrustedManager(interaction.guildId, interaction.user.id)) {
    await interaction.reply({ content: "You do not have permission to manage Trusted users. Ask the bot owner for Trusted Manager access.", ephemeral: true });
    return true;
  }

  const action = interaction.options.getSubcommand();
  if (action === "add" || action === "remove") {
    const userId = interaction.options.getString("user_id", true).trim();
    if (!/^\\d{17,20}$/.test(userId)) {
      await interaction.reply({ content: "That does not look like a valid Discord user ID. Provide the numeric ID only.", ephemeral: true });
      return true;
    }

    if (userId === OWNER_ID) {
      await interaction.reply({ content: "The bot owner has permanent protection and cannot be changed through this command.", ephemeral: true });
      return true;
    }

    if (action === "add") {
      const result = db.prepare("INSERT OR IGNORE INTO trusted_users (guild_id, user_id, added_by, created_at) VALUES (?, ?, ?, ?)")
        .run(interaction.guildId, userId, interaction.user.id, Date.now());
      await interaction.reply({
        content: result.changes
          ? `<@\${userId}> (\${userId}) has been added to the trusted list. They are exempt from Anti-Nuke and Anti-Spam.`
          : `<@\${userId}> (\${userId}) is already trusted.`,
        ephemeral: true,
        allowedMentions: { users: [] },
      });
      return true;
    }

    const result = db.prepare("DELETE FROM trusted_users WHERE guild_id = ? AND user_id = ?").run(interaction.guildId, userId);
    await interaction.reply({
      content: result.changes
        ? `User \${userId} has been removed from the trusted list.`
        : `User \${userId} was not on the trusted list.`,
      ephemeral: true,
    });
    return true;
  }

  if (action === "list") {
    const rows = db.prepare("SELECT user_id FROM trusted_users WHERE guild_id = ? ORDER BY created_at ASC").all(interaction.guildId);
    const ownerLine = `👑 <@\${OWNER_ID}> — \${OWNER_ID} (Permanent Owner Protection)`;
    const lines = [ownerLine, ...rows.slice(0, 39).map((row, index) => `\${index + 2}. <@\${row.user_id}> — \`\${row.user_id}\``)];
    await interaction.reply({
      content: `**Trusted users (\${rows.length + 1}):**\\n\${lines.join("\\n")}\${rows.length > 39 ? "\\n… and more." : ""}`,
      ephemeral: true,
      allowedMentions: { users: [] },
    });
    return true;
  }
  return false;
}

const trustedCommand = new SlashCommandBuilder()
  .setName("trusted")
  .setDescription("Manage users exempt from Anti protections.")
  .addSubcommand(sub => sub.setName("add").setDescription("Trust a user by their Discord ID.")
    .addStringOption(option => option.setName("user_id").setDescription("Numeric Discord user ID").setRequired(true)))
  .addSubcommand(sub => sub.setName("remove").setDescription("Remove a user from the trusted list.")
    .addStringOption(option => option.setName("user_id").setDescription("Numeric Discord user ID").setRequired(true)))
  .addSubcommand(sub => sub.setName("list").setDescription("Show all trusted users."))
  .toJSON();

const trustedManagerCommand = new SlashCommandBuilder()
  .setName("trusteddd")
  .setDescription("Manage who can administer the Trusted list.")
  .addSubcommand(sub => sub.setName("add").setDescription("Grant Trusted Manager access.")
    .addStringOption(option => option.setName("user_id").setDescription("Numeric Discord user ID").setRequired(true)))
  .addSubcommand(sub => sub.setName("remove").setDescription("Revoke Trusted Manager access.")
    .addStringOption(option => option.setName("user_id").setDescription("Numeric Discord user ID").setRequired(true)))
  .addSubcommand(sub => sub.setName("list").setDescription("Show all Trusted Managers."))
  .toJSON();

module.exports = { trustedCommand, trustedManagerCommand, handleTrustedCommand };
