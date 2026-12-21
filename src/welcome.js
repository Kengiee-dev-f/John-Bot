const { createCanvas, loadImage } = require("@napi-rs/canvas");
const { AttachmentBuilder, EmbedBuilder, SlashCommandBuilder } = require("discord.js");

const WELCOME_CHANNEL_ID = "1583963125290504192";
const OWNER_ID = "1191814686644117537";

async function createWelcomeImage(member, isTest = false) {
  const width = 1200;
  const height = 420;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  const background = ctx.createLinearGradient(0, 0, width, height);
  background.addColorStop(0, "#101a35");
  background.addColorStop(0.55, "#172b50");
  background.addColorStop(1, "#080d1c");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient(950, 100, 20, 950, 100, 520);
  glow.addColorStop(0, "rgba(70, 145, 255, 0.32)");
  glow.addColorStop(1, "rgba(70, 145, 255, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = "rgba(145, 190, 255, 0.18)";
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 24, width - 48, height - 48);

  ctx.fillStyle = "#8bbcff";
  ctx.font = "bold 25px sans-serif";
  ctx.fillText("NEW MEMBER", 90, 112);

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 68px sans-serif";
  const displayName = isTest ? "test" : (member.user.globalName || member.user.username);
  let name = displayName;
  while (ctx.measureText(name).width > 790 && name.length > 4) {
    name = name.slice(0, -2) + "…";
  }
  ctx.fillText(name, 90, 205);

  ctx.fillStyle = "#c8d8f2";
  ctx.font = "32px sans-serif";
  ctx.fillText("Welcome to the server!", 90, 270);

  ctx.fillStyle = "rgba(255,255,255,0.12)";
  ctx.beginPath();
  ctx.roundRect(90, 315, 310, 5, 3);
  ctx.fill();

  const avatarX = 900;
  const avatarY = 85;
  const avatarSize = 220;

  ctx.save();
  ctx.beginPath();
  ctx.arc(avatarX + avatarSize / 2, avatarY + avatarSize / 2, avatarSize / 2 + 9, 0, Math.PI * 2);
  ctx.fillStyle = "#8bbcff";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(avatarX + avatarSize / 2, avatarY + avatarSize / 2, avatarSize / 2, 0, Math.PI * 2);
  ctx.clip();

  if (isTest) {
    ctx.fillStyle = "#8b5cf6";
    ctx.fillRect(avatarX, avatarY, avatarSize, avatarSize);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 132px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("T", avatarX + avatarSize / 2, avatarY + avatarSize / 2 + 5);
    ctx.textAlign = "start";
    ctx.textBaseline = "alphabetic";
  } else {
    const avatarUrl = member.user.displayAvatarURL({ extension: "png", size: 256 });
    const avatar = await loadImage(avatarUrl);
    ctx.drawImage(avatar, avatarX, avatarY, avatarSize, avatarSize);
  }
  ctx.restore();

  return new AttachmentBuilder(canvas.toBuffer("image/png"), { name: "welcome.png" });
}

function createWelcomeEmbed(member, isTest = false) {
  const greeting = isTest
    ? "Welcome to the server, **test**!"
    : "Welcome to the server, <@" + member.id + ">!";

  const embed = new EmbedBuilder()
    .setColor(0x397bd6)
    .setDescription(
      greeting + " We're happy to have you with us! Whether you're here to meet new people, take part in the community, or simply explore, we're glad you decided to join.\n\n" +
      "Please take a moment to complete the steps below so you can get started and make the most of your time here.\n\n" +
      "## First Steps\n\n" +
      "**1. Verify your account**\n" +
      "Complete the verification process to unlock access to the server.\n" +
      "<#1583963249152630814>\n\n" +
      "**2. Read the rules**\n" +
      "Please read the server rules carefully. They help keep this community welcoming, safe, and enjoyable for everyone.\n" +
      "<#1583963202612502609>\n\n" +
      "**3. Need help?**\n" +
      "If you have a question or run into a problem, our support team is here to help.\n" +
      "<#1584266372588769443>\n\n" +
      "Once you've completed these steps, you're ready to go. Welcome aboard, and enjoy your stay!"
    )
    .setImage("attachment://welcome.png")
    .setFooter({ text: isTest ? "Welcome system test" : "Member #" + member.guild.memberCount });
  return embed;
}

async function handleTestWelcomeCommand(interaction) {
  if (!interaction.isChatInputCommand() || interaction.commandName !== "testwelcomer") return false;

  if (interaction.user.id !== OWNER_ID) {
    await interaction.reply({ content: "Only the bot owner can run the welcome test.", ephemeral: true });
    return true;
  }

  await interaction.deferReply({ ephemeral: true });
  try {
    const channel = await interaction.guild.channels.fetch(WELCOME_CHANNEL_ID).catch(() => null);
    if (!channel || !channel.isTextBased() || !channel.send) {
      await interaction.editReply("The welcome channel is missing or is not text-based.");
      return true;
    }

    const image = await createWelcomeImage(null, true);
    await channel.send({
      embeds: [createWelcomeEmbed(null, true)],
      files: [image],
      allowedMentions: { parse: [] },
    });
    await interaction.editReply("Test welcome message sent to <#" + WELCOME_CHANNEL_ID + ">.");
  } catch (error) {
    console.error("Welcome test failed:", error);
    await interaction.editReply("Could not send the welcome test. Check the bot logs.");
  }
  return true;
}

const testWelcomeCommand = new SlashCommandBuilder()
  .setName("testwelcomer")
  .setDescription("Send a test message using the real welcome system.")
  .toJSON();

function attachWelcome(client) {
  client.on("guildMemberAdd", async member => {
    if (member.user.bot) return;

    try {
      const channel = await member.guild.channels.fetch(WELCOME_CHANNEL_ID).catch(() => null);
      if (!channel || !channel.isTextBased() || !channel.send) {
        console.error("Welcome channel " + WELCOME_CHANNEL_ID + " is missing or is not text-based.");
        return;
      }

      const image = await createWelcomeImage(member);
      await channel.send({
        embeds: [createWelcomeEmbed(member)],
        files: [image],
        allowedMentions: { users: [member.id] },
      });
    } catch (error) {
      console.error("Welcome message failed for " + member.user.tag + ":", error);
    }
  });
}

module.exports = { attachWelcome, handleTestWelcomeCommand, testWelcomeCommand };
