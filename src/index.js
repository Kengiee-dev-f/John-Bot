const { Client, GatewayIntentBits, Events } = require("discord.js");
const config = require("./config");
const storage = require("./storage");
const { installAntiNuke } = require("./anti-nuke");
const { installNukeWatch } = require("./nuke-watch");
const { installCommands } = require("./commands");
const { installServerSetup } = require("./server-setup");
const backup = require("./backup");

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

installNukeWatch(client);
installAntiNuke(client);
installCommands(client);
installServerSetup(client);
backup.startBackupScheduler(client);

client.once(Events.ClientReady, async readyClient => {
  await storage.ensureReady();
  console.log(`John-Bot 2.0 is online as ${readyClient.user.tag}`);
  console.log(`Connected to ${readyClient.guilds.cache.size} server(s).`);
});

client.on(Events.Error, error => console.error("Discord client error:", error));
process.on("unhandledRejection", error => console.error("Unhandled promise rejection:", error));

client.login(config.token).catch(error => {
  console.error("Failed to log in to Discord:", error);
  process.exitCode = 1;
});
