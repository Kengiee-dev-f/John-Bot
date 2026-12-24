require("dotenv").config();
const { REST, Routes, SlashCommandBuilder, PermissionFlagsBits } = require("discord.js");
const { unquarantineCommand } = require("./anti-nuke");
const { cleanCommand } = require("./clean");
const { moderationCommands } = require("./moderation");
const { startupCommands } = require("./startup-sessions");
const { reactionRoleCommands } = require("./reaction-roles");
const { militaryRankCommands } = require("./military-ranks");
const { trustedCommand, trustedManagerCommand } = require("./trusted");
const { testWelcomeCommand } = require("./welcome");
const { serverCommand } = require("./server-backup");
const { DISCORD_TOKEN, CLIENT_ID, GUILD_ID } = process.env;

if (!DISCORD_TOKEN || !CLIENT_ID || !GUILD_ID) {
  console.error("Missing DISCORD_TOKEN, CLIENT_ID or GUILD_ID.");
  process.exit(1);
}

const commands = [
  new SlashCommandBuilder()
    .setName("panelset")
    .setDescription("Publish the support ticket panel in this channel.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .toJSON(),
  unquarantineCommand,
  trustedCommand,
  trustedManagerCommand,
  testWelcomeCommand,
  serverCommand,
  cleanCommand,
  ...moderationCommands,
  ...startupCommands,
  ...reactionRoleCommands,
  ...militaryRankCommands,
];

new REST({ version: "10" })
  .setToken(DISCORD_TOKEN)
  .put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: commands })
  .then(() => console.log("Successfully registered slash commands."))
  .catch(error => {
    console.error(error);
    process.exit(1);
  });
