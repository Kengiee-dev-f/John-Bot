const { SlashCommandBuilder, PermissionFlagsBits } = require("discord.js");

const cleanCommand = new SlashCommandBuilder()
  .setName("clean")
  .setDescription("Delete a selected number of recent messages from this channel.")
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
  .addIntegerOption(option =>
    option
      .setName("amount")
      .setDescription("Number of messages to delete (1-100).")
      .setMinValue(1)
      .setMaxValue(100)
      .setRequired(true)
  )
  .toJSON();

async function handleCleanCommand(interaction) {
  if (!interaction.isChatInputCommand() || interaction.commandName !== "clean") return false;

  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
    await interaction.reply({
      content: "You need the Manage Messages permission to use this command.",
      ephemeral: true,
    });
    return true;
  }

  const amount = interaction.options.getInteger("amount", true);
  if (!interaction.channel || !interaction.channel.isTextBased() || !interaction.channel.messages) {
    await interaction.reply({ content: "This command can only be used in a message channel.", ephemeral: true });
    return true;
  }

  await interaction.deferReply({ ephemeral: true });

  const messages = await interaction.channel.messages.fetch({ limit: amount });
  const cutoff = Date.now() - 14 * 24 * 60 * 60 * 1000;
  const recent = messages.filter(message => message.createdTimestamp > cutoff);
  const older = messages.filter(message => message.createdTimestamp <= cutoff);

  let deleted = 0;

  if (recent.size > 1) {
    const removed = await interaction.channel.bulkDelete(recent, true);
    deleted += removed.size;
  } else if (recent.size === 1) {
    const message = recent.first();
    await message.delete();
    deleted += 1;
  }

  for (const message of older.values()) {
    await message.delete();
    deleted += 1;
  }

  await interaction.editReply(`Deleted **${deleted}** of **${amount}** requested message(s).`);
  return true;
}

module.exports = { cleanCommand, handleCleanCommand };
