require("dotenv").config();
const {
  REST, Routes, ContextMenuCommandBuilder, ApplicationCommandType,
  SlashCommandBuilder
} = require("discord.js");

const commands = [
  new ContextMenuCommandBuilder()
    .setName("Save Evidence")
    .setType(ApplicationCommandType.Message),
  new ContextMenuCommandBuilder()
    .setName("Create Infraction Log")
    .setType(ApplicationCommandType.Message),
  new SlashCommandBuilder()
    .setName("mylogs")
    .setDescription("Show your most recently saved evidence records")
];

async function main() {
  const { DISCORD_TOKEN, CLIENT_ID, GUILD_ID } = process.env;
  if (!DISCORD_TOKEN || !CLIENT_ID) {
    throw new Error("DISCORD_TOKEN and CLIENT_ID must be set in .env");
  }

  const rest = new REST({ version: "10" }).setToken(DISCORD_TOKEN);
  const route = GUILD_ID
    ? Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID)
    : Routes.applicationCommands(CLIENT_ID);

  await rest.put(route, { body: commands.map(command => command.toJSON()) });
  console.log("Registered John-Bot application commands.");
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
