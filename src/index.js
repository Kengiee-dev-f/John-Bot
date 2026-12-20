const {Client,GatewayIntentBits,Events,Partials}=require("discord.js");
const config=require("./config");
const {handleInteraction}=require("./tickets");
if(!config.token){console.error("DISCORD_TOKEN is missing.");process.exit(1);}
const client=new Client({intents:[GatewayIntentBits.Guilds,GatewayIntentBits.GuildMessages,GatewayIntentBits.MessageContent],partials:[Partials.Channel,Partials.Message]});
client.once(Events.ClientReady,c=>console.log(`John-Bot is online as ${c.user.tag}`));
client.on(Events.InteractionCreate,async i=>{
 try{await handleInteraction(i);}
 catch(error){
  console.error("Interaction error:",error);
  const payload={content:"Something went wrong while processing this action. Please try again or contact a moderator.",ephemeral:true};
  if(i.deferred||i.replied) await i.followUp(payload).catch(()=>{}); else await i.reply(payload).catch(()=>{});
 }
});
process.on("unhandledRejection",e=>console.error("Unhandled promise rejection:",e));
client.login(config.token);
