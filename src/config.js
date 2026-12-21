require("dotenv").config();
const csv = (value) => (value || "").split(",").map((item) => item.trim()).filter(Boolean);
module.exports = {
  token: process.env.DISCORD_TOKEN,
  clientId: process.env.CLIENT_ID,
  guildId: process.env.GUILD_ID,
  ticketCategoryId: process.env.TICKET_CATEGORY_ID || "1584293209176150016",
  ticketLogChannelId: process.env.TICKET_LOG_CHANNEL_ID || "1584293394098954284",
  ticketTranscriptChannelId: process.env.TICKET_TRANSCRIPT_CHANNEL_ID || "1584293394098954284",
  moderatorRoleIds: csv(process.env.TICKET_MODERATOR_ROLE_IDS || "1584215825793941524,1584218976030953502,1584218632093827102,1584218480759279839,1584218384751394939,1584216424316928061,1584216923799814236,1584218721650475060,1584218761425330348,1584218208380911676"),
  panelAllowedChannelId: process.env.PANEL_ALLOWED_CHANNEL_ID || null,
  antiNukeAlertChannelId: process.env.ANTI_NUKE_ALERT_CHANNEL_ID || "1583967466621501490",
  antiNukeQuarantineRoleIds: csv(process.env.ANTI_NUKE_QUARANTINE_ROLE_IDS || "1584221211037016224,1584647053957533747"),
  antiNukeAllowlist: csv(process.env.ANTI_NUKE_ALLOWLIST_IDS),
  antiNukeProtectedRoleIds: csv(process.env.ANTI_NUKE_PROTECTED_ROLE_IDS || "1584215825793941524,1584218321971052666"),
  antiSpamInviteUrl: process.env.ANTI_SPAM_INVITE_URL || "https://discord.gg/gAQMyd7Bva",
  messageLogChannelId: "1583967440797180015",
  serverLogChannelId: "1583967409184968795",
  memberRoleLogChannelId: "1583967466621501490",
};
