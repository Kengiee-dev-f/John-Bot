require("dotenv").config();
const {
  REST,
  Routes,
  ContextMenuCommandBuilder,
  ApplicationCommandType,
  ApplicationIntegrationType,
  InteractionContextType,
  SlashCommandBuilder
} = require("discord.js");

const USER_INSTALL_CONTEXTS = [
  InteractionContextType.Guild,
  InteractionContextType.PrivateChannel
];

function userInstalled(command) {
  return command
    .setIntegrationTypes(ApplicationIntegrationType.UserInstall)
    .setContexts(...USER_INSTALL_CONTEXTS);
}

const commands = [
  userInstalled(
    new ContextMenuCommandBuilder()
      .setName("Save Evidence")
      .setType(ApplicationCommandType.Message)
  ),
  userInstalled(
    new ContextMenuCommandBuilder()
      .setName("Create Infraction Log")
      .setType(ApplicationCommandType.Message)
  ),
  userInstalled(
    new SlashCommandBuilder()
      .setName("info")
      .setDescription("Show message details and the experimental AI text detection score")
      .addStringOption(option =>
        option.setName("message_id")
          .setDescription("Message ID from the current channel")
          .setRequired(true)
      )
  ),
  userInstalled(
    new SlashCommandBuilder()
      .setName("mylogs")
      .setDescription("Show your most recently saved evidence records")
  ),
  userInstalled(
    new SlashCommandBuilder()
      .setName("getlog")
      .setDescription("Retrieve one of your saved evidence records privately")
      .addStringOption(option =>
        option.setName("evidence_id")
          .setDescription("The evidence ID shown by /mylogs")
          .setRequired(true)
      )
  )
];

async function main() {
  const { DISCORD_TOKEN, CLIENT_ID } = process.env;
  if (!DISCORD_TOKEN || !CLIENT_ID) {
    throw new Error("DISCORD_TOKEN and CLIENT_ID must be set in .env");
  }

  const rest = new REST({ version: "10" }).setToken(DISCORD_TOKEN);
  await rest.put(Routes.applicationCommands(CLIENT_ID), {
    body: commands.map(command => command.toJSON())
  });
  console.log("Registered John-Bot global commands for USER_INSTALL.");
}

if (require.main === module) {
  main().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = { commands, USER_INSTALL_CONTEXTS };
