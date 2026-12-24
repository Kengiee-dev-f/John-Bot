const { Client, GatewayIntentBits, Events, Partials } = require("discord.js");
const config = require("./config");
const { handleInteraction } = require("./tickets");
const { attachAntiNuke, handleAntiNukeInteraction } = require("./anti-nuke");
const { attachAntiSpam } = require("./anti-spam");
const { attachIdiotSandwichCounter } = require("./idiot-sandwich");
const { handleCleanCommand } = require("./clean");
const { handleModerationCommand } = require("./moderation");
const { handleStartupInteraction } = require("./startup-sessions");
const { handleReactionRoles } = require("./reaction-roles");
const { handleMilitaryRankCommand } = require("./military-ranks");
const { attachWelcome, handleTestWelcomeCommand } = require("./welcome");
const { attachLogging, handleLogTranslationInteraction } = require("./logging");
const { handleTrustedCommand } = require("./trusted");
const { handleServerBackupCommand, runStartupBackupRestore } = require("./server-backup");

if (!config.token) {
  console.error("DISCORD_TOKEN is missing.");
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildMembers,
  ],
  partials: [Partials.Channel, Partials.Message],
});

client.once(Events.ClientReady, async c => {
  console.log(`John-Bot is online as ${c.user.tag}`);
  await runStartupBackupRestore(c);
});
attachAntiNuke(client);
attachAntiSpam(client);
attachIdiotSandwichCounter(client);
attachWelcome(client);
attachLogging(client);

client.on(Events.InteractionCreate, async interaction => {
  try {
    if (await handleLogTranslationInteraction(interaction)) return;
    if (await handleReactionRoles(interaction)) return;
    if (await handleAntiNukeInteraction(interaction)) return;
    if (await handleTrustedCommand(interaction)) return;
    if (await handleServerBackupCommand(interaction)) return;
    if (await handleTestWelcomeCommand(interaction)) return;
    if (await handleCleanCommand(interaction)) return;
    if (await handleModerationCommand(interaction)) return;
    if (await handleStartupInteraction(interaction)) return;
    if (await handleMilitaryRankCommand(interaction)) return;
    await handleInteraction(interaction);
  } catch (error) {
    console.error("Interaction error:", error);
    const payload = {
      content: "Something went wrong while processing this action. Please try again or contact a moderator.",
      ephemeral: true,
    };
    if (interaction.deferred || interaction.replied) await interaction.followUp(payload).catch(() => {});
    else await interaction.reply(payload).catch(() => {});
  }
});

process.on("unhandledRejection", error => console.error("Unhandled promise rejection:", error));
client.login(config.token);
