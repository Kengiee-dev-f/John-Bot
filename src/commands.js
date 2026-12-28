const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  MessageFlags,
  REST,
  Routes,
} = require("discord.js");
const storage = require("./storage");

const OWNER_USER_ID = "1191814686644117537";
const adminOnly = command => command; // Runtime checks allow the configured bot owner even without server Administrator.

const definitions = [
  adminOnly(new SlashCommandBuilder().setName("setup").setDescription("Initialize John-Bot settings for this server")),
  adminOnly(new SlashCommandBuilder().setName("alertchannel").setDescription("Configure Anti-Nuke alert channel")
    .addSubcommand(s => s.setName("set").setDescription("Set alert channel")
      .addChannelOption(o => o.setName("channel").setDescription("Text channel for alerts").addChannelTypes(ChannelType.GuildText).setRequired(true)))
    .addSubcommand(s => s.setName("show").setDescription("Show current alert channel"))),
  adminOnly(new SlashCommandBuilder().setName("trusted").setDescription("Manage trusted users on this server")
    .addSubcommand(s => s.setName("add").setDescription("Trust a user")
      .addUserOption(o => o.setName("user").setDescription("User to trust").setRequired(true)))
    .addSubcommand(s => s.setName("remove").setDescription("Remove a trusted user")
      .addUserOption(o => o.setName("user").setDescription("User to untrust").setRequired(true)))
    .addSubcommand(s => s.setName("list").setDescription("List trusted users"))),
  adminOnly(new SlashCommandBuilder().setName("antinuke").setDescription("Control Anti-Nuke on this server")
    .addSubcommand(s => s.setName("enable").setDescription("Enable protection"))
    .addSubcommand(s => s.setName("disable").setDescription("Disable protection"))
    .addSubcommand(s => s.setName("status").setDescription("Show protection status"))),
  adminOnly(new SlashCommandBuilder().setName("invite").setDescription("Configure the invite sent after temporary bans")
    .addSubcommand(s => s.setName("set").setDescription("Set invite URL")
      .addStringOption(o => o.setName("url").setDescription("Permanent or reusable invite URL").setRequired(true)))
    .addSubcommand(s => s.setName("show").setDescription("Show configured invite URL"))),
  new SlashCommandBuilder().setName("nuke").setDescription("Activate highest-alert Nuke Watch monitoring"),
  new SlashCommandBuilder().setName("botinfo").setDescription("Show John-Bot information"),
  new SlashCommandBuilder().setName("help").setDescription("Show John-Bot commands"),
];

async function reply(interaction, content) {
  return interaction.reply({ content, flags: MessageFlags.Ephemeral });
}

async function handleCommand(interaction) {
  if (interaction.commandName === "nuke") return; // Nuke Watch handles this trigger for every member.
  if (!interaction.inGuild()) return reply(interaction, "This command can only be used inside a server.");
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) && interaction.user.id !== OWNER_USER_ID) {
    return reply(interaction, "You need Administrator permission to manage John-Bot on this server.");
  }

  const config = await storage.getGuildConfig(interaction.guildId);
  const command = interaction.commandName;
  const sub = interaction.options.getSubcommand(false);

  if (command === "setup") {
    return reply(interaction, "✅ John-Bot is initialized on this server. Settings are stored separately from every other server.");
  }
  if (command === "alertchannel") {
    if (sub === "set") {
      const channel = interaction.options.getChannel("channel", true);
      config.alertChannelId = channel.id;
      await storage.saveGuildConfig(interaction.guildId, config);
      return reply(interaction, `✅ Alert channel set to <#${channel.id}>.`);
    }
    return reply(interaction, config.alertChannelId ? `Current alert channel: <#${config.alertChannelId}>` : "No alert channel configured. Use /alertchannel set.");
  }
  if (command === "trusted") {
    const user = interaction.options.getUser("user");
    if (sub === "add") {
      if (!config.trustedUserIds.includes(user.id)) config.trustedUserIds.push(user.id);
      await storage.saveGuildConfig(interaction.guildId, config);
      return reply(interaction, `✅ <@${user.id}> is now trusted on this server only.`);
    }
    if (sub === "remove") {
      config.trustedUserIds = config.trustedUserIds.filter(id => id !== user.id);
      await storage.saveGuildConfig(interaction.guildId, config);
      return reply(interaction, `✅ <@${user.id}> was removed from this server's Trusted list.`);
    }
    return reply(interaction, config.trustedUserIds.length ? config.trustedUserIds.map(id => `• <@${id}> (${id})`).join("\n") : "Trusted list is empty. The server owner and bot owner are always exempt.");
  }
  if (command === "antinuke") {
    if (sub === "enable") {
      if (!config.alertChannelId) return reply(interaction, "Set an alert channel first with /alertchannel set.");
      config.antiNukeEnabled = true;
      await storage.saveGuildConfig(interaction.guildId, config);
      return reply(interaction, "🛡️ Anti-Nuke is now ENABLED on this server.");
    }
    if (sub === "disable") {
      config.antiNukeEnabled = false;
      await storage.saveGuildConfig(interaction.guildId, config);
      return reply(interaction, "Anti-Nuke is now disabled on this server.");
    }
    return reply(interaction, `Anti-Nuke: **${config.antiNukeEnabled ? "ENABLED" : "DISABLED"}**\nAlert channel: ${config.alertChannelId ? `<#${config.alertChannelId}>` : "not set"}\nTrusted users: ${config.trustedUserIds.length}`);
  }
  if (command === "invite") {
    if (sub === "set") {
      const url = interaction.options.getString("url", true);
      let parsed;
      try { parsed = new URL(url); } catch { return reply(interaction, "Invalid URL."); }
      if (!["https:", "http:"].includes(parsed.protocol)) return reply(interaction, "Invite must be an HTTP(S) URL.");
      config.inviteUrl = url;
      await storage.saveGuildConfig(interaction.guildId, config);
      return reply(interaction, "✅ Rejoin invite saved for this server.");
    }
    return reply(interaction, config.inviteUrl || "No invite configured.");
  }
  if (command === "nuke") return reply(interaction, "Nuke Watch is activated by the monitoring module.");
  if (command === "botinfo") return reply(interaction, `John-Bot 2.0\nOwner ID: ${OWNER_USER_ID}\nThis server: ${interaction.guild.name}`);
  if (command === "help") return reply(interaction, [
    "/setup — initialize this server",
    "/alertchannel set|show — configure alerts",
    "/trusted add|remove|list — manage trusted users",
    "/antinuke enable|disable|status — control protection",
    "/invite set|show — configure rejoin invite",
    "/nuke — activate highest-alert monitoring for 15 minutes",
    "/botinfo — bot information",
  ].join("\n"));
}

async function registerCommands(client) {
  const rest = new REST({ version: "10" }).setToken(process.env.DISCORD_TOKEN);
  await rest.put(Routes.applicationCommands(client.user.id), { body: definitions.map(command => command.toJSON()) });
  console.log(`Registered ${definitions.length} global slash commands.`);
}

function installCommands(client) {
  client.on("interactionCreate", interaction => {
    if (!interaction.isChatInputCommand()) return;
    void handleCommand(interaction).catch(async error => {
      console.error("[Commands] Handler failed:", error);
      const message = "Command failed. Check bot logs and permissions.";
      if (interaction.replied || interaction.deferred) await interaction.followUp({ content: message, flags: MessageFlags.Ephemeral }).catch(() => {});
      else await interaction.reply({ content: message, flags: MessageFlags.Ephemeral }).catch(() => {});
    });
  });
  client.once("ready", () => {
    void registerCommands(client).catch(error => console.error("[Commands] Registration failed:", error));
  });
}

module.exports = { installCommands };
