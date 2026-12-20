const {
 ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, AttachmentBuilder,
 ChannelType, ModalBuilder, TextInputBuilder, TextInputStyle,
 StringSelectMenuBuilder, PermissionFlagsBits,
} = require("discord.js");
const config = require("./config");
const db = require("./database");

const CATEGORIES = [
 { value:"discord_issues", label:"Discord Issues", description:"Help with Discord, server access, roles or channels." },
 { value:"game_issues", label:"Game Issues", description:"Report problems related to the game or gameplay." },
 { value:"moderation_appeals", label:"Moderation Appeals", description:"Appeal a moderation action or punishment." },
 { value:"business_inquiries", label:"Business Inquiries", description:"Contact the team about partnerships or business matters." },
 { value:"other", label:"Other", description:"Anything not covered by the other ticket categories." },
];
const ROLE_ACCESS = {
 discord_issues: ["1584215825793941524", "1584218632093827102"],
 game_issues: ["1584215825793941524", "1584218976030953502", "1584218632093827102"],
 business_inquiries: ["1584215825793941524"],
 moderation_appeals: ["1584215825793941524", "1584218480759279839", "1584218384751394939", "1584216424316928061", "1584216923799814236", "1584218721650475060", "1584218761425330348", "1584218208380911676"],
 other: ["1584215825793941524","1584218976030953502","1584218632093827102","1584218480759279839","1584218384751394939","1584216424316928061","1584216923799814236","1584218721650475060","1584218761425330348","1584218208380911676"],
};
const ROLE_PINGS = {
 discord_issues: ["1584218632093827102"],
 game_issues: ["1584218976030953502", "1584218632093827102"],
 business_inquiries: [],
 moderation_appeals: ["1584218976030953502", "1584218632093827102", "1584218208380911676"],
 other: ["1584218976030953502","1584218632093827102","1584218208380911676"],
};
const COLORS = { primary:0x5865F2, success:0x57F287, danger:0xED4245, warning:0xFEE75C };
const ticketEmbed = (title, description, color = COLORS.primary) =>
 new EmbedBuilder().setColor(color).setTitle(title).setDescription(description).setTimestamp();

function isModerator(member, category = null) {
 if (!member) return false;
 if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
 const allowedRoles = category
  ? ["1584215825793941524", ...(ROLE_ACCESS[category] || [])]
  : (config.moderatorRoleIds || []);
 return [...new Set(allowedRoles)].some((id) => member.roles.cache.has(id));
}
function safeName(value) {
 return value.toLowerCase().replace(/[^a-z0-9]/g,"-").replace(/-+/g,"-").replace(/^-|-$/g,"").slice(0,30) || "user";
}
function getTicket(channelId) {
 return db.prepare("SELECT * FROM tickets WHERE channel_id = ?").get(channelId);
}
async function logAction(guild, title, description, color = COLORS.primary) {
 if (!config.ticketLogChannelId) return;
 const channel = await guild.channels.fetch(config.ticketLogChannelId).catch(() => null);
 if (channel?.isTextBased()) await channel.send({ embeds:[ticketEmbed(title,description,color)] }).catch(() => {});
}
function ticketButtons() {
 return [
  new ActionRowBuilder().addComponents(
   new ButtonBuilder().setCustomId("ticket:claim").setLabel("Claim Ticket").setStyle(ButtonStyle.Primary),
   new ButtonBuilder().setCustomId("ticket:unclaim").setLabel("Unclaim").setStyle(ButtonStyle.Secondary),
   new ButtonBuilder().setCustomId("ticket:transfer").setLabel("Transfer").setStyle(ButtonStyle.Secondary),
   new ButtonBuilder().setCustomId("ticket:close").setLabel("Close the Ticket").setStyle(ButtonStyle.Danger),
   new ButtonBuilder().setCustomId("ticket:cancel").setLabel("Cancel Ticket").setStyle(ButtonStyle.Secondary),
  ),
  new ActionRowBuilder().addComponents(
   new ButtonBuilder().setCustomId("ticket:reopen").setLabel("Reopen Ticket").setStyle(ButtonStyle.Success),
   new ButtonBuilder().setCustomId("ticket:delete").setLabel("Delete the Ticket").setStyle(ButtonStyle.Danger),
  ),
 ];
}
async function fetchTranscript(channel) {
 const messages = [];
 let before;
 while (messages.length < 5000) {
  const batch = await channel.messages.fetch({ limit:100, ...(before ? {before} : {}) });
  if (!batch.size) break;
  messages.push(...batch.values());
  before = batch.last().id;
  if (batch.size < 100) break;
 }
 messages.sort((a,b) => a.createdTimestamp-b.createdTimestamp);
 const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const rows = messages.map(m => {
  const attachments = [...m.attachments.values()].map(a => `<div><a href="${esc(a.url)}">${esc(a.name || "Attachment")}</a></div>`).join("");
  return `<article><header><b>${esc(m.author?.tag || "Unknown user")}</b> <time>${new Date(m.createdTimestamp).toISOString()}</time></header><div>${esc(m.content).replace(/\n/g,"<br>")}</div>${attachments}</article>`;
 }).join("\n");
 const html = `<!doctype html><html><head><meta charset="utf-8"><title>Ticket transcript</title><style>body{font:15px Arial;background:#1e1f22;color:#dbdee1;padding:28px}main{max-width:950px;margin:auto}article{padding:14px 0;border-bottom:1px solid #444;overflow-wrap:anywhere}time{color:#999;font-size:12px;margin-left:8px}a{color:#00a8fc}</style></head><body><main><h1>Ticket Transcript</h1><p>Channel: #${esc(channel.name)}</p>${rows || "<p>No messages found.</p>"}</main></body></html>`;
 return Buffer.from(html,"utf8");
}
async function deliverTranscript(channel, ticket, actorId, reason) {
 const buffer = await fetchTranscript(channel);
 const filename = `transcript-${channel.id}.html`;
 const category = CATEGORIES.find(c => c.value === ticket.category)?.label || ticket.category;
 const details = [
  `**Ticket:** #${channel.name}`, `**Author:** <@${ticket.user_id}> (${ticket.user_id})`,
  `**Category:** ${category}`, `**Opened:** <t:${Math.floor(ticket.created_at/1000)}:F>`,
  `**Closed:** <t:${Math.floor(Date.now()/1000)}:F>`, `**Closed by:** <@${actorId}>`,
  `**Reason:** ${reason || "Not specified"}`, `**Claimed by:** ${ticket.claimed_by ? `<@${ticket.claimed_by}>` : "Nobody"}`,
 ].join("\n");
 const transcriptChannel = config.ticketTranscriptChannelId ? await channel.guild.channels.fetch(config.ticketTranscriptChannelId).catch(() => null) : null;
 if (transcriptChannel?.isTextBased()) await transcriptChannel.send({content:details,files:[new AttachmentBuilder(buffer,{name:filename})]}).catch(() => {});
 const user = await channel.client.users.fetch(ticket.user_id).catch(() => null);
 if (user) await user.send({content:"Here is the transcript of your support ticket. Please keep it for your records.",files:[new AttachmentBuilder(buffer,{name:filename})]}).catch(() => {});
}
async function closeTicket(channel, ticket, actor, reason, cooldown) {
 await channel.permissionOverwrites.edit(ticket.user_id,{ViewChannel:false,SendMessages:false,ReadMessageHistory:false});
 const now = Date.now();
 db.prepare("UPDATE tickets SET status='closed',closed_at=?,closed_by=?,close_reason=? WHERE channel_id=?").run(now,actor.id,reason,channel.id);
 if (cooldown) db.prepare("INSERT INTO cooldowns(user_id,expires_at) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET expires_at=excluded.expires_at").run(ticket.user_id,now+30*60*1000);
 await channel.send({embeds:[ticketEmbed("Ticket Closed",`This ticket has been closed by <@${actor.id}>. The support team can still access this channel.`,COLORS.warning)]});
 await deliverTranscript(channel,ticket,actor.id,reason);
 await logAction(channel.guild,"Ticket Closed",`Ticket <#${channel.id}> closed by <@${actor.id}>.\nReason: ${reason || "Not specified"}`,COLORS.warning);
}

async function handleButton(i) {
 const ticket = getTicket(i.channelId);
 if (!ticket) return i.reply({content:"This channel is not a registered ticket.",ephemeral:true});
 const mod = isModerator(i.member, ticket.category);
 const action = i.customId.split(":")[1];
 if (action==="claim") {
  if (!mod) return i.reply({content:"Only moderators can claim tickets.",ephemeral:true});
  if (ticket.status!=="open") return i.reply({content:"Reopen this ticket before claiming it.",ephemeral:true});
  if (ticket.claimed_by) return i.reply({content:`Already claimed by <@${ticket.claimed_by}>.`,ephemeral:true});
  db.prepare("UPDATE tickets SET claimed_by=? WHERE channel_id=?").run(i.user.id,i.channelId);
  await i.reply({embeds:[ticketEmbed("Ticket Claimed",`This ticket is now being handled by <@${i.user.id}>.`,COLORS.success)]});
  return logAction(i.guild,"Ticket Claimed",`Ticket <#${i.channelId}> claimed by <@${i.user.id}>.`);
 }
 if (action==="unclaim") {
  if (!mod) return i.reply({content:"Only moderators can unclaim tickets.",ephemeral:true});
  if (!ticket.claimed_by) return i.reply({content:"This ticket is not claimed.",ephemeral:true});
  if (ticket.claimed_by!==i.user.id && !i.memberPermissions.has(PermissionFlagsBits.Administrator)) return i.reply({content:"Only the assigned moderator or an administrator can unclaim it.",ephemeral:true});
  db.prepare("UPDATE tickets SET claimed_by=NULL WHERE channel_id=?").run(i.channelId);
  await i.reply({embeds:[ticketEmbed("Ticket Unclaimed",`<@${i.user.id}> released this ticket.`)]});
  return logAction(i.guild,"Ticket Unclaimed",`Ticket <#${i.channelId}> unclaimed by <@${i.user.id}>.`);
 }
 if (action==="transfer") {
  if (!mod) return i.reply({content:"Only moderators can transfer tickets.",ephemeral:true});
  const modal=new ModalBuilder().setCustomId("ticket:transfer_modal").setTitle("Transfer Ticket");
  modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("target_id").setLabel("New Moderator User ID").setStyle(TextInputStyle.Short).setRequired(true).setMinLength(17).setMaxLength(20)));
  return i.showModal(modal);
 }
 if (action==="close") {
  if (!mod) return i.reply({content:"Only moderators can close tickets.",ephemeral:true});
  if (ticket.status!=="open") return i.reply({content:"This ticket is already closed.",ephemeral:true});
  await i.deferReply(); await closeTicket(i.channel,ticket,i.user,"Closed by a moderator.",false);
  return i.editReply("Ticket closed. The author no longer has access, but moderators can continue reviewing it.");
 }
 if (action==="cancel") {
  if (i.user.id!==ticket.user_id && !mod) return i.reply({content:"You do not have access to this ticket.",ephemeral:true});
  if (ticket.status!=="open") return i.reply({content:"This ticket is already closed.",ephemeral:true});
  await i.deferReply(); await closeTicket(i.channel,ticket,i.user,"Cancelled by a ticket participant.",true);
  return i.editReply("Ticket cancelled. The ticket author has a 30-minute cooldown before opening another ticket.");
 }
 if (action==="reopen") {
  if (!mod) return i.reply({content:"Only moderators can reopen tickets.",ephemeral:true});
  if (ticket.status!=="closed") return i.reply({content:"This ticket is already open.",ephemeral:true});
  await i.channel.permissionOverwrites.edit(ticket.user_id,{ViewChannel:true,SendMessages:true,ReadMessageHistory:true,AttachFiles:true,EmbedLinks:true});
  db.prepare("UPDATE tickets SET status='open',closed_at=NULL,closed_by=NULL,close_reason=NULL WHERE channel_id=?").run(i.channelId);
  await i.reply({embeds:[ticketEmbed("Ticket Reopened",`Reopened by <@${i.user.id}>. <@${ticket.user_id}> can access it again.`,COLORS.success)]});
  return logAction(i.guild,"Ticket Reopened",`Ticket <#${i.channelId}> reopened by <@${i.user.id}>.`,COLORS.success);
 }
 if (action==="delete") {
  if (!mod) return i.reply({content:"Only moderators can delete tickets.",ephemeral:true});
  const modal=new ModalBuilder().setCustomId("ticket:delete_modal").setTitle("Delete Ticket");
  modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("reason").setLabel("Reason").setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(500)));
  return i.showModal(modal);
 }
}

async function handleModal(i) {
 if (i.customId==="ticket:create_modal") {
  const category=i.fields.getTextInputValue("category");
  const description=i.fields.getTextInputValue("description").trim();
  if (!CATEGORIES.some(c=>c.value===category)) return i.reply({content:"Invalid ticket category.",ephemeral:true});
  const active=db.prepare("SELECT channel_id FROM tickets WHERE user_id=? AND guild_id=? AND status='open'").get(i.user.id,i.guildId);
  if (active) return i.reply({content:`You already have an open ticket: <#${active.channel_id}>.`,ephemeral:true});
  const cooldown=db.prepare("SELECT expires_at FROM cooldowns WHERE user_id=?").get(i.user.id);
  if (cooldown && cooldown.expires_at>Date.now()) return i.reply({content:`Please wait ${Math.ceil((cooldown.expires_at-Date.now())/60000)} more minute(s) before opening another ticket.`,ephemeral:true});
  if (cooldown) db.prepare("DELETE FROM cooldowns WHERE user_id=?").run(i.user.id);
  await i.deferReply({ephemeral:true});
  const guild=i.guild;
  const overwrites=[
   {id:guild.roles.everyone.id,deny:[PermissionFlagsBits.ViewChannel]},
   {id:i.user.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory,PermissionFlagsBits.AttachFiles,PermissionFlagsBits.EmbedLinks]},
   ...[...new Set(["1584215825793941524", ...(ROLE_ACCESS[category] || [])])].map(id=>({id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory,PermissionFlagsBits.ManageMessages]})),
   {id:guild.members.me.id,allow:[PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory,PermissionFlagsBits.ManageChannels,PermissionFlagsBits.AttachFiles]},
  ];
  const options={name:`ticket-${safeName(i.user.username)}-${Date.now().toString().slice(-6)}`,type:ChannelType.GuildText,topic:`Ticket owner: ${i.user.id} | Category: ${category}`,permissionOverwrites:overwrites};
  if(config.ticketCategoryId) options.parent=config.ticketCategoryId;
  const channel=await guild.channels.create(options);
  db.prepare("INSERT INTO tickets(channel_id,guild_id,user_id,username,category,description,status,created_at) VALUES(?,?,?,?,?,?,'open',?)").run(channel.id,guild.id,i.user.id,i.user.username,category,description,Date.now());
  const label=CATEGORIES.find(c=>c.value===category).label;
  await channel.send({
   content:[`<@${i.user.id}>`,...(ROLE_PINGS[category] || []).map(id=>`<@&${id}>`)].join(" "),
   allowedMentions:{users:[i.user.id],roles:ROLE_PINGS[category] || []},
   embeds:[
    ticketEmbed("Welcome to Your Support Ticket!","Thank you for reaching out to our support team. Please make yourself comfortable. Our moderation team will review your request and assist you as soon as possible."),
    ticketEmbed("Description",`**Category:** ${label}\n\n${description}`),
   ],components:ticketButtons(),
  });
  await i.editReply({content:`Your ticket has been created: <#${channel.id}>`});
  return logAction(guild,"Ticket Created",`A new **${label}** ticket was created by <@${i.user.id}>: <#${channel.id}>.`,COLORS.success);
 }
 if(i.customId==="ticket:delete_modal") {
  const ticket=getTicket(i.channelId);
  if(!ticket) return i.reply({content:"Ticket record not found.",ephemeral:true});
  if(!isModerator(i.member,ticket.category)) return i.reply({content:"Only this ticket's moderators can delete it.",ephemeral:true});
  await i.deferReply();
  const reason=i.fields.getTextInputValue("reason").trim();
  await deliverTranscript(i.channel,ticket,i.user.id,reason);
  await logAction(i.guild,"Ticket Deleted",`Ticket <#${i.channelId}> deleted by <@${i.user.id}>.\nReason: ${reason}`,COLORS.danger);
  await i.editReply("Transcript saved and sent. This channel will now be deleted.");
  setTimeout(()=>i.channel.delete(`Deleted by ${i.user.tag}: ${reason}`).catch(()=>{}),2500);
  return;
 }
 if(i.customId==="ticket:transfer_modal") {
  const ticket=getTicket(i.channelId); if(!ticket) return i.reply({content:"Ticket record not found.",ephemeral:true});
  if(!isModerator(i.member,ticket.category)) return i.reply({content:"Only this ticket's moderators can transfer it.",ephemeral:true});
  const target=await i.guild.members.fetch(i.fields.getTextInputValue("target_id").trim()).catch(()=>null);
  if(!target || !isModerator(target,ticket.category)) return i.reply({content:"That user is not a configured moderator on this server.",ephemeral:true});
  db.prepare("UPDATE tickets SET claimed_by=? WHERE channel_id=?").run(target.id,i.channelId);
  await i.reply({embeds:[ticketEmbed("Ticket Transferred",`<@${i.user.id}> transferred this ticket to <@${target.id}>.`,COLORS.success)]});
  return logAction(i.guild,"Ticket Transferred",`Ticket <#${i.channelId}> transferred to <@${target.id}> by <@${i.user.id}>.`);
 }
}

async function handleInteraction(i) {
 if(i.isChatInputCommand() && i.commandName==="panelset") {
  if(!isModerator(i.member)) return i.reply({content:"You do not have permission to use this command.",ephemeral:true});
  if(config.panelAllowedChannelId && i.channelId!==config.panelAllowedChannelId) return i.reply({content:`Use this command in <#${config.panelAllowedChannelId}>.`,ephemeral:true});
  const panel=new EmbedBuilder().setColor(COLORS.primary).setTitle("Support Center").setDescription("Need help? Click the button below to open a support ticket. Select the category that best matches your request and describe your issue.").setFooter({text:"Our support team will get back to you as soon as possible."});
  const row=new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("ticket:open").setLabel("Open a Ticket").setStyle(ButtonStyle.Primary));
  await i.channel.send({embeds:[panel],components:[row]});
  return i.reply({content:"Ticket panel published successfully.",ephemeral:true});
 }
 if(i.isButton() && i.customId==="ticket:open") {
  const menu=new StringSelectMenuBuilder().setCustomId("ticket:category").setPlaceholder("Choose a ticket category").addOptions(CATEGORIES.map(c=>({label:c.label,description:c.description,value:c.value})));
  return i.reply({content:"Please select the category that best describes your request.",components:[new ActionRowBuilder().addComponents(menu)],ephemeral:true});
 }
 if(i.isStringSelectMenu() && i.customId==="ticket:category") {
  const modal=new ModalBuilder().setCustomId("ticket:create_modal").setTitle("Open a Support Ticket");
  modal.addComponents(
   new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("category").setLabel("Category").setStyle(TextInputStyle.Short).setValue(i.values[0]).setRequired(true).setMaxLength(50)),
   new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("description").setLabel("Describe Your Issue").setStyle(TextInputStyle.Paragraph).setPlaceholder("Please provide as much detail as possible...").setRequired(true).setMaxLength(1000)),
  );
  return i.showModal(modal);
 }
 if(i.isButton() && i.customId.startsWith("ticket:")) return handleButton(i);
 if(i.isModalSubmit() && i.customId.startsWith("ticket:")) return handleModal(i);
}
module.exports={handleInteraction};
