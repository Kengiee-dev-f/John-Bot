require("dotenv").config();
const csv = (value) => (value || "").split(",").map((item) => item.trim()).filter(Boolean);
module.exports = {
  token: process.env.DISCORD_TOKEN,
  clientId: process.env.CLIENT_ID,
  guildId: process.env.GUILD_ID,
  ticketCategoryId: process.env.TICKET_CATEGORY_ID || null,
  ticketLogChannelId: process.env.TICKET_LOG_CHANNEL_ID || null,
  ticketTranscriptChannelId: process.env.TICKET_TRANSCRIPT_CHANNEL_ID || null,
  moderatorRoleIds: csv(process.env.TICKET_MODERATOR_ROLE_IDS),
  panelAllowedChannelId: process.env.PANEL_ALLOWED_CHANNEL_ID || null,
};
