const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  MessageFlags,
  REST,
  Routes,
} = require("discord.js");
const storage = require("./storage");
const { resolveAction, actionName } = require("./anti-nuke");
const backup = require("./backup");
const { setupGuild } = require("./server-setup");

const OWNER_USER_ID = "1191814686644117537";
const adminOnly = command => command; // Runtime checks allow the configured bot owner even without server Administrator.

const definitions = [
  adminOnly(new SlashCommandBuilder().setName("setup").setDescription("Initialize John-Bot settings for this server")),
  adminOnly(new SlashCommandBuilder().setName("alertchannel").setDescription("Configure Anti-Nuke alert channel")
    .addSubcommand(s => s.setName("set").setDescription("Set alert channel")
      .addChannelOption(o => o.setName("channel").setDescription("Text channel for alerts").addChannelTypes(ChannelType.GuildText).setRequired(true)))
    .addSubcommand(s => s.setName("show").setDescription("Show current alert channel"))),
  adminOnly(new SlashCommandBuilder().setName("trusted").setDescription("Manage users exempt from Anti and Anti-Nuke")
    .addSubcommand(s => s.setName("add").setDescription("Trust a user")
      .addUserOption(o => o.setName("user").setDescription("User to trust").setRequired(true)))
    .addSubcommand(s => s.setName("remove").setDescription("Remove a trusted user")
      .addUserOption(o => o.setName("user").setDescription("User to untrust").setRequired(true)))
    .addSubcommand(s => s.setName("list").setDescription("List trusted users"))
    .addSubcommand(s => s.setName("role").setDescription("Configure the automatic Trusted role")
      .addRoleOption(o => o.setName("role").setDescription("Role whose members become Trusted").setRequired(true)))),
  adminOnly(new SlashCommandBuilder().setName("staff").setDescription("Manage members exempt from Anti thresholds only")
    .addSubcommand(s => s.setName("add").setDescription("Add a Staff member")
      .addUserOption(o => o.setName("user").setDescription("User to add").setRequired(true)))
    .addSubcommand(s => s.setName("remove").setDescription("Remove a Staff member")
      .addUserOption(o => o.setName("user").setDescription("User to remove").setRequired(true)))
    .addSubcommand(s => s.setName("list").setDescription("List Staff members"))
    .addSubcommand(s => s.setName("role").setDescription("Configure the automatic Staff role")
      .addRoleOption(o => o.setName("role").setDescription("Role whose members become Staff").setRequired(true)))),
  adminOnly(new SlashCommandBuilder().setName("trusteddd").setDescription("Delegate permission to add Trusted members")
    .addSubcommand(s => s.setName("add").setDescription("Authorize a user to add Trusted members")
      .addUserOption(o => o.setName("user").setDescription("Delegate").setRequired(true)))
    .addSubcommand(s => s.setName("remove").setDescription("Revoke Trusted-add delegation")
      .addUserOption(o => o.setName("user").setDescription("Delegate to remove").setRequired(true)))
    .addSubcommand(s => s.setName("list").setDescription("List Trusted-add delegates"))
    .addSubcommand(s => s.setName("role").setDescription("Configure the role allowed to add Trusted members")
      .addRoleOption(o => o.setName("role").setDescription("Role whose members may add Trusted users").setRequired(true)))),
  adminOnly(new SlashCommandBuilder().setName("backup").setDescription("Create, inspect, and restore server backups")
    .addSubcommand(s => s.setName("create").setDescription("Create a full server configuration backup"))
    .addSubcommand(s => s.setName("list").setDescription("List saved backups"))
    .addSubcommand(s => s.setName("inspect").setDescription("Inspect a backup")
      .addIntegerOption(o => o.setName("number").setDescription("Backup number").setMinValue(1).setRequired(true)))
    .addSubcommand(s => s.setName("restore").setDescription("Restore a selected backup (destructive)")
      .addIntegerOption(o => o.setName("number").setDescription("Backup number").setMinValue(1).setRequired(true)))),
  adminOnly(new SlashCommandBuilder().setName("server").setDescription("Owner-only server snapshot commands")
    .addSubcommand(s => s.setName("save").setDescription("Save the current server state (owner only)"))),
  adminOnly(new SlashCommandBuilder().setName("anti").setDescription("Configure per-action Anti thresholds")
    .addSubcommand(s => s.setName("set").setDescription("Set an action limit and rolling window")
      .addStringOption(o => o.setName("action").setDescription("Audit action, e.g. ChannelCreate").setRequired(true))
      .addIntegerOption(o => o.setName("limit").setDescription("Allowed actions in the window").setMinValue(1).setMaxValue(100).setRequired(true))
      .addIntegerOption(o => o.setName("window").setDescription("Rolling window in seconds").setMinValue(1).setMaxValue(3600).setRequired(true)))
    .addSubcommand(s => s.setName("add").setDescription("Increase an action allowance")
      .addStringOption(o => o.setName("action").setDescription("Audit action, e.g. ChannelCreate").setRequired(true))
      .addIntegerOption(o => o.setName("amount").setDescription("Amount to add").setMinValue(1).setMaxValue(100).setRequired(true)))
    .addSubcommand(s => s.setName("remove").setDescription("Remove a custom action limit")
      .addStringOption(o => o.setName("action").setDescription("Audit action, e.g. ChannelCreate").setRequired(true)))
    .addSubcommand(s => s.setName("list").setDescription("List configured action limits"))
    .addSubcommand(s => s.setName("status").setDescription("Show Anti and Nuke thresholds"))),
  adminOnly(new SlashCommandBuilder().setName("antinuke").setDescription("Control Anti-Nuke on this server")
    .addSubcommand(s => s.setName("enable").setDescription("Enable protection"))
    .addSubcommand(s => s.setName("disable").setDescription("Disable protection"))
    .addSubcommand(s => s.setName("status").setDescription("Show protection status"))),
  adminOnly(new SlashCommandBuilder().setName("invite").setDescription("Configure the invite sent after temporary bans")
    .addSubcommand(s => s.setName("set").setDescription("Set invite URL")
      .addStringOption(o => o.setName("url").setDescription("Permanent or reusable invite URL").setRequired(true)))
    .addSubcommand(s => s.setName("show").setDescription("Show configured invite URL"))),
  adminOnly(new SlashCommandBuilder().setName("quarantinerole").setDescription("Configure the role assigned to suspected attackers")
    .addSubcommand(s => s.setName("add").setDescription("Set the quarantine role")
      .addRoleOption(o => o.setName("role").setDescription("Role to assign to flagged members").setRequired(true)))
    .addSubcommand(s => s.setName("remove").setDescription("Disable quarantine role assignment"))
    .addSubcommand(s => s.setName("list").setDescription("Show the configured quarantine role"))),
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
  if (interaction.commandName === "server") {
    if (interaction.user.id !== OWNER_USER_ID) return reply(interaction, "Only the configured bot owner may use /server save.");
    const saved = await backup.createBackup(interaction.guild, { reason: "owner /server save" });
    return reply(interaction, "✅ Server snapshot #" + saved.number + " saved: " + saved.summary.channels + " channels, " + saved.summary.roles + " roles, " + saved.summary.permissionOverwrites + " permission overwrites. Messages and chat history are not included.");
  }
  const isAdmin = interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) || interaction.user.id === OWNER_USER_ID;
  const config = await storage.getGuildConfig(interaction.guildId);
  const command = interaction.commandName;
  const sub = interaction.options.getSubcommand(false);

  const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
  const hasConfiguredRole = roleId => Boolean(roleId && member?.roles?.cache?.has(roleId));
  const isTrustedDelegate = config.trustedDelegates.includes(interaction.user.id) || hasConfiguredRole(config.trustedDelegateRoleId);
  if (!isAdmin && !(command === "trusted" && sub === "add" && isTrustedDelegate)) {
    return reply(interaction, "You need Administrator permission for this command. Trusted-add delegates may only use /trusted add.");
  }

  if (command === "setup") {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const result = await setupGuild(interaction.guild);
    return interaction.editReply("✅ Server setup completed. Created: " + result.created + ", updated: " + result.updated + ", already correct: " + result.unchanged + ", channel-type conflicts: " + result.typeMismatch + ", errors: " + result.errors + ". Nothing was deleted.");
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
    if (sub === "role") {
      const role = interaction.options.getRole("role", true);
      config.trustedRoleId = role.id;
      await storage.saveGuildConfig(interaction.guildId, config);
      return reply(interaction, `✅ Trusted role set to <@&${role.id}>. Its members bypass both Anti and Anti-Nuke.`);
    }
    const user = interaction.options.getUser("user");
    if (sub === "add") {
      if (!config.trustedUserIds.includes(user.id)) config.trustedUserIds.push(user.id);
      await storage.saveGuildConfig(interaction.guildId, config);
      return reply(interaction, `✅ <@${user.id}> is now Trusted on this server and exempt from Anti and Anti-Nuke.`);
    }
    if (sub === "remove") {
      config.trustedUserIds = config.trustedUserIds.filter(id => id !== user.id);
      await storage.saveGuildConfig(interaction.guildId, config);
      return reply(interaction, `✅ <@${user.id}> was removed from this server's Trusted list.`);
    }
    return reply(interaction, `Trusted users: ${config.trustedUserIds.length ? config.trustedUserIds.map(id => `• <@${id}>`).join("\\n") : "none"}\\nTrusted role: ${config.trustedRoleId ? `<@&${config.trustedRoleId}>` : "not configured"}`);
  }
  if (command === "staff") {
    if (sub === "role") {
      const role = interaction.options.getRole("role", true);
      config.staffRoleId = role.id;
      await storage.saveGuildConfig(interaction.guildId, config);
      return reply(interaction, `✅ Staff role set to <@&${role.id}>. Its members bypass Anti thresholds but remain subject to Anti-Nuke.`);
    }
    const user = interaction.options.getUser("user");
    if (sub === "add") {
      if (!config.staffUserIds.includes(user.id)) config.staffUserIds.push(user.id);
      await storage.saveGuildConfig(interaction.guildId, config);
      return reply(interaction, `✅ <@${user.id}> added to Staff. They bypass Anti thresholds, not Anti-Nuke.`);
    }
    if (sub === "remove") {
      config.staffUserIds = config.staffUserIds.filter(id => id !== user.id);
      await storage.saveGuildConfig(interaction.guildId, config);
      return reply(interaction, `✅ <@${user.id}> removed from Staff.`);
    }
    return reply(interaction, `Staff members: ${config.staffUserIds.length ? config.staffUserIds.map(id => `• <@${id}>`).join("\\n") : "none"}\\nStaff role: ${config.staffRoleId ? `<@&${config.staffRoleId}>` : "not configured"}`);
  }
  if (command === "trusteddd") {
    if (sub === "role") {
      const role = interaction.options.getRole("role", true);
      config.trustedDelegateRoleId = role.id;
      await storage.saveGuildConfig(interaction.guildId, config);
      return reply(interaction, `✅ <@&${role.id}> may use /trusted add. This does not grant Anti/Anti-Nuke immunity.`);
    }
    const user = interaction.options.getUser("user", true);
    if (sub === "add") {
      if (!config.trustedDelegates.includes(user.id)) config.trustedDelegates.push(user.id);
      await storage.saveGuildConfig(interaction.guildId, config);
      return reply(interaction, `✅ <@${user.id}> may now use /trusted add. They are not automatically Trusted.`);
    }
    if (sub === "remove") {
      config.trustedDelegates = config.trustedDelegates.filter(id => id !== user.id);
      await storage.saveGuildConfig(interaction.guildId, config);
      return reply(interaction, `✅ Trusted-add delegation removed from <@${user.id}>.`);
    }
    return reply(interaction, `Trusted-add delegates: ${config.trustedDelegates.length ? config.trustedDelegates.map(id => `• <@${id}>`).join("\\n") : "none"}\\nDelegate role: ${config.trustedDelegateRoleId ? `<@&${config.trustedDelegateRoleId}>` : "not configured"}`);
  }
  if (command === "backup") {
    if (sub === "create") {
      const saved = await backup.createBackup(interaction.guild, { reason: "manual /backup create" });
      return reply(interaction, "✅ Backup #" + saved.number + " created. Saved " + saved.summary.channels + " channels, " + saved.summary.categories + " categories, " + saved.summary.roles + " roles, and " + saved.summary.permissionOverwrites + " permission overwrites. Messages are excluded.");
    }
    if (sub === "list") {
      const items = await backup.listBackups(interaction.guildId);
      const shown = items.slice(0, 15);
      return reply(interaction, items.length
        ? "Showing newest " + shown.length + " of " + items.length + " backup(s):\\n" +
          shown.map(item => "#" + item.number + " — " + item.createdAt + (item.automatic ? " (automatic)" : " (manual)") + " — " + item.summary.channels + " channels / " + item.summary.roles + " roles — " + item.reason).join("\\n")
        : "No backups exist yet. Use /backup create.");
    }
    if (sub === "inspect") {
      const number = interaction.options.getInteger("number", true);
      const item = await backup.readBackup(interaction.guildId, number).catch(() => null);
      if (!item) return reply(interaction, "Backup #" + number + " was not found or is unreadable.");
      return reply(interaction, "Backup #" + number + "\\nCreated: " + item.createdAt + "\\nType: " + (item.automatic ? "automatic" : "manual") + "\\nReason: " + item.reason + "\\nRoles: " + item.summary.roles + "\\nChannels: " + item.summary.channels + "\\nCategories: " + item.summary.categories + "\\nPermission overwrites: " + item.summary.permissionOverwrites + "\\nMessages/history: not saved.");
    }
    if (sub === "restore") {
      const number = interaction.options.getInteger("number", true);
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const restored = await backup.restoreBackup(interaction.guild, number, { reason: "manual /backup restore by " + interaction.user.id });
      return interaction.editReply("✅ Restore of backup #" + number + " completed. Restored " + restored.summary.channels + " channels and " + restored.summary.roles + " roles. A safety snapshot of the pre-restore state was also saved.");
    }
  }
  if (command === "anti") {
    if (sub === "set" || sub === "add" || sub === "remove") {
      const actionInput = interaction.options.getString("action", true);
      const action = resolveAction(actionInput);
      if (action === null) return reply(interaction, "Unknown or unsupported action. Use an AuditLogEvent name such as ChannelCreate, RoleDelete, or MemberBanAdd.");
      const key = String(action);
      config.antiLimits ||= {};
      if (sub === "set") {
        const limit = interaction.options.getInteger("limit", true);
        const windowSeconds = interaction.options.getInteger("window", true);
        config.antiLimits[key] = { limit, windowSeconds };
        await storage.saveGuildConfig(interaction.guildId, config);
        return reply(interaction, `Anti limit for **${actionName(action)}** set to ${limit} action(s) per ${windowSeconds} second(s).`);
      }
      if (sub === "add") {
        const amount = interaction.options.getInteger("amount", true);
        const current = config.antiLimits[key] || { limit: 0, windowSeconds: 60 };
        current.limit += amount;
        config.antiLimits[key] = current;
        await storage.saveGuildConfig(interaction.guildId, config);
        return reply(interaction, `Allowed limit for **${actionName(action)}** increased by ${amount}; new limit: ${current.limit} per ${current.windowSeconds} second(s).`);
      }
      delete config.antiLimits[key];
      await storage.saveGuildConfig(interaction.guildId, config);
      return reply(interaction, `Custom Anti limit removed for **${actionName(action)}**. Previous immediate protection restored.`);
    }
    if (sub === "list") {
      const entries = Object.entries(config.antiLimits || {});
      return reply(interaction, entries.length
        ? entries.map(([action, value]) => `• ${actionName(Number(action))}: ${value.limit} / ${value.windowSeconds}s`).join("\\n")
        : "No custom per-action limits. Existing immediate Anti-Nuke behavior remains active.");
    }
    return reply(interaction, `Anti-Nuke: **${config.antiNukeEnabled ? "ENABLED" : "DISABLED"}**\\nCustom per-action limits: ${Object.keys(config.antiLimits || {}).length}\\nAutomatic Nuke burst: 5 protected actions / 10 seconds (untrusted actor).`);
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
    return reply(interaction, `Anti-Nuke: **${config.antiNukeEnabled ? "ENABLED" : "DISABLED"}**\\nAlert channel: ${config.alertChannelId ? `<#${config.alertChannelId}>` : "not set"}\\nTrusted users: ${config.trustedUserIds.length}`);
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
  if (command === "quarantinerole") {
    if (sub === "add") {
      const role = interaction.options.getRole("role", true);
      const dangerous = ["Administrator", "ManageGuild", "ManageRoles", "ManageChannels", "ManageWebhooks", "BanMembers", "KickMembers", "ManageMessages", "MentionEveryone", "ManageThreads", "ModerateMembers", "ManageEvents", "ManageGuildExpressions"]
        .filter(name => role.permissions.has(PermissionFlagsBits[name]));
      if (dangerous.length) return reply(interaction, `⛔ This role has dangerous permissions: ${dangerous.join(", ")}. Remove them before configuring it.`);
      const botMember = await interaction.guild.members.fetchMe();
      if (!botMember.permissions.has(PermissionFlagsBits.ManageRoles) || botMember.roles.highest.comparePositionTo(role) <= 0) {
        return reply(interaction, "The bot needs Manage Roles and its highest role must be above the quarantine role.");
      }
      config.quarantineRoleId = role.id;
      await storage.saveGuildConfig(interaction.guildId, config);
      return reply(interaction, `🔒 Quarantine role set to <@&${role.id}>. Keep this role below the bot's highest role and give it no dangerous permissions.`);
    }
    if (sub === "remove") {
      config.quarantineRoleId = null;
      await storage.saveGuildConfig(interaction.guildId, config);
      return reply(interaction, "Quarantine role assignment disabled.");
    }
    return reply(interaction, config.quarantineRoleId ? `Configured quarantine role: <@&${config.quarantineRoleId}>` : "No quarantine role configured. Use /quarantinerole add.");
  }
  if (command === "nuke") return reply(interaction, "Nuke Watch is activated by the monitoring module.");
  if (command === "botinfo") return reply(interaction, `John-Bot 2.0\\nOwner ID: ${OWNER_USER_ID}\\nThis server: ${interaction.guild.name}`);
  if (command === "help") return reply(interaction, [
    "/setup — initialize this server",
    "/alertchannel set|show — configure alerts",
    "/trusted add|remove|list|role — manage Trusted users and role",
    "/trusteddd add|remove|list|role — manage who may add Trusted users",
    "/staff add|remove|list|role — manage Staff (Anti-only exemption)",
    "/antinuke enable|disable|status — control protection",
    "/anti set|add|remove|list|status — configure per-action limits",
    "/backup create|list|inspect|restore — server configuration backups",
    "/server save — owner-only manual server snapshot",
    "/invite set|show — configure rejoin invite",
    "/nuke — activate highest-alert monitoring for 15 minutes",
    "/quarantinerole add|remove|list — configure quarantine role",
    "/botinfo — bot information",
  ].join("\\n"));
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
