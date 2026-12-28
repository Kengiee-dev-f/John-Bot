const { Client, GatewayIntentBits, Events } = require("discord.js");
const config = require("./config");
const { installAntiNuke } = require("./anti-nuke");

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildModeration,
  ],
});

installAntiNuke(client);

client.once(Events.ClientReady, readyClient => {
  console.log(`John-Bot 2.0 is online as ${readyClient.user.tag}`);
  console.log(`Anti-Nuke: ${process.env.ANTI_NUKE_ENABLED === "true" ? "ENABLED" : "DISABLED"}`);
});

client.on(Events.Error, error => console.error("Discord client error:", error));
process.on("unhandledRejection", error => console.error("Unhandled promise rejection:", error));

client.login(config.token).catch(error => {
  console.error("Failed to log in to Discord:", error);
  process.exitCode = 1;
});
