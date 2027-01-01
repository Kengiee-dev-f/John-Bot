require("dotenv").config();
const { Client, GatewayIntentBits, Events, MessageContextMenuCommandInteraction } = require("discord.js");
const { saveEvidence } = require("./evidence");

if (!process.env.DISCORD_TOKEN) {
  throw new Error("DISCORD_TOKEN is missing. Copy .env.example to .env and configure it.");
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages]
});

client.once(Events.ClientReady, readyClient => {
  console.log(`John-Bot is online as ${readyClient.user.tag}`);
});

client.on(Events.InteractionCreate, async interaction => {
  if (!interaction.isMessageContextMenuCommand()) return;

  if (interaction.commandName === "Save Evidence") {
    await interaction.deferReply({ ephemeral: true });

    try {
      const result = await saveEvidence(interaction.targetMessage, interaction.user.id);
      try {
        await interaction.user.send({ embeds: [result.embed], files: result.files });
        await interaction.editReply("Evidence saved and sent to your DMs.");
      } catch (dmError) {
        console.error("Evidence saved, but DM delivery failed:", dmError);
        await interaction.editReply(`Evidence was saved as \`${result.id}\`, but I could not DM you. Check your privacy settings and retrieve it with a log command once available.`);
      }
    } catch (error) {
      console.error("Evidence capture failed:", error);
      await interaction.editReply("I could not save this evidence. Check the bot's permissions and attachment accessibility, then try again.");
    }
  }

  if (interaction.commandName === "Create Infraction Log") {
    await interaction.reply({
      ephemeral: true,
      content: "Infraction Log workflow is being added. Evidence capture is available through **Save Evidence** for now."
    });
  }
});

client.login(process.env.DISCORD_TOKEN);
