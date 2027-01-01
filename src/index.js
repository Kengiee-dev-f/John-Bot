require("dotenv").config();
const fs = require("node:fs/promises");
const path = require("node:path");
const {
  Client, GatewayIntentBits, Events,
  ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder
} = require("discord.js");
const { saveEvidence } = require("./evidence");
const { createInfractionModal, prepareInfraction } = require("./infraction");
const { db } = require("./db");

if (!process.env.DISCORD_TOKEN) {
  throw new Error("DISCORD_TOKEN is missing. Copy .env.example to .env and configure it.");
}

const OWNER_USER_ID = process.env.OWNER_USER_ID;
if (!OWNER_USER_ID || !/^\d{17,20}$/.test(OWNER_USER_ID)) {
  throw new Error("OWNER_USER_ID must be set to your Discord user ID in the environment.");
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages]
});

client.once(Events.ClientReady, readyClient => {
  console.log(`John-Bot is online as ${readyClient.user.tag}`);
});

client.on(Events.InteractionCreate, async interaction => {
  try {
    // Fail-closed owner gate: applies to commands, context menus, buttons, and modals.
    if (interaction.user.id !== OWNER_USER_ID) {
      await interaction.reply({
        content: "This bot is private and can only be used by its owner.",
        ...(interaction.guildId ? { ephemeral: true } : {})
      });
      return;
    }

    if (interaction.isChatInputCommand() && interaction.commandName === "mylogs") {
      const rows = db.prepare(
        "SELECT id, created_at, author_tag, channel_id, message_url FROM evidence WHERE saved_by_id = ? ORDER BY created_at DESC LIMIT 6"
      ).all(interaction.user.id);

      const description = rows.length
        ? rows.map((row, index) => {
            const relativeTime = Math.floor(new Date(row.created_at).getTime() / 1000);
            return `**${index + 1}.** \`${row.id}\` — ${row.author_tag}\n<t:${relativeTime}:R> • <#${row.channel_id}>\n[Original message](${row.message_url})`;
          }).join("\n\n")
        : "You have not saved any evidence records yet.";

      await interaction.reply({ content: description, ephemeral: true, allowedMentions: { parse: [] } });
      return;
    }

    if (interaction.isChatInputCommand() && interaction.commandName === "getlog") {
      const evidenceId = interaction.options.getString("evidence_id", true).trim();
      const record = db.prepare("SELECT * FROM evidence WHERE id = ?").get(evidenceId);
      if (!record || record.saved_by_id !== interaction.user.id) {
        await interaction.reply({ content: "Evidence record not found, or it does not belong to your account.", ephemeral: true });
        return;
      }

      const names = await fs.readdir(record.evidence_dir);
      const files = names.map(name => new AttachmentBuilder(path.join(record.evidence_dir, name)));
      const embed = {
        title: "Evidence record retrieved",
        description: `Evidence ID: \`${record.id}\`\n[Open original message](${record.message_url})`,
        fields: [
          { name: "Author", value: `${record.author_tag} (${record.author_id})`, inline: true },
          { name: "Channel ID", value: record.channel_id, inline: true },
          { name: "Captured at", value: record.created_at }
        ]
      };

      try {
        await interaction.user.send({ embeds: [embed], files });
        await interaction.reply({ content: "I sent that evidence record to your DMs.", ephemeral: true });
      } catch (error) {
        console.error("Could not DM evidence record:", error);
        await interaction.reply({ content: "I could not DM you. Check your privacy settings and try again.", ephemeral: true });
      }
      return;
    }

    if (interaction.isMessageContextMenuCommand()) {
      if (interaction.commandName === "Save Evidence" || interaction.commandName === "Create Infraction Log") {
        await interaction.deferReply({ ephemeral: true });

        let savedEvidenceId = null;
        try {
          const result = await saveEvidence(interaction.targetMessage, interaction.user.id);
          savedEvidenceId = result.id;

          if (interaction.commandName === "Save Evidence") {
            await interaction.user.send({ embeds: [result.embed], files: result.files });
            await interaction.editReply("Evidence saved and sent to your DMs.");
            return;
          }

          const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
              .setCustomId(`infraction_start:${result.id}`)
              .setLabel("Complete Infraction Details")
              .setStyle(ButtonStyle.Primary)
          );

          await interaction.user.send({
            embeds: [result.embed],
            content: "Evidence captured. Use the button below to complete the infraction report. Review every field before sharing it with staff.",
            components: [row],
            files: result.files
          });
          await interaction.editReply("Evidence captured. I sent you a private form in DMs.");
        } catch (error) {
          console.error("Evidence capture or DM delivery failed:", error);
          const savedHint = savedEvidenceId ? ` Evidence ID: ${savedEvidenceId}. The record is stored; check /mylogs.` : "";
          await interaction.editReply(`I could not complete this action. Check my permissions, attachment accessibility, and your DM settings.${savedHint}`);
        }
        return;
      }
    }

    if (interaction.isButton() && interaction.customId.startsWith("infraction_start:")) {
      const evidenceId = interaction.customId.slice("infraction_start:".length);
      const owner = db.prepare("SELECT saved_by_id FROM evidence WHERE id = ?").get(evidenceId);
      if (!owner || owner.saved_by_id !== interaction.user.id) {
        await interaction.reply({ content: "This evidence form is not available to your account." });
        return;
      }
      await interaction.showModal(createInfractionModal(evidenceId));
      return;
    }

    if (interaction.isModalSubmit() && interaction.customId.startsWith("infraction_submit:")) {
      const evidenceId = interaction.customId.slice("infraction_submit:".length);
      const owner = db.prepare("SELECT saved_by_id FROM evidence WHERE id = ?").get(evidenceId);
      if (!owner || owner.saved_by_id !== interaction.user.id) {
        await interaction.reply({ content: "This evidence form is not available to your account." });
        return;
      }

      const fields = {
        targetUserId: interaction.fields.getTextInputValue("target_user_id").trim(),
        level: interaction.fields.getTextInputValue("infraction_level").trim(),
        punishment: interaction.fields.getTextInputValue("punishment").trim(),
        reason: interaction.fields.getTextInputValue("reason").trim()
      };

      if (!/^\d{17,20}$/.test(fields.targetUserId)) {
        await interaction.reply({ content: "Invalid target user ID. Please start the form again and enter a valid Discord user ID." });
        return;
      }

      const result = prepareInfraction(evidenceId, interaction.user.id, fields);
      const evidenceFiles = [];
      const names = await fs.readdir(result.evidence.evidence_dir);
      for (const name of names) {
        if (["message.json", "attachments.json", "evidence-card.svg"].includes(name)) continue;
        evidenceFiles.push(new AttachmentBuilder(path.join(result.evidence.evidence_dir, name)));
      }

      const reportPath = path.join(result.evidence.evidence_dir, `infraction-${result.id}.txt`);
      await fs.writeFile(reportPath, result.report, "utf8");
      evidenceFiles.unshift(new AttachmentBuilder(reportPath));

      await interaction.reply({
        content: `Infraction report **${result.id}** is ready. Review it before posting it in the appropriate ban-logs channel. No punishment was issued by the bot.`,
        files: evidenceFiles,
        allowedMentions: { parse: [] }
      });
      return;
    }
  } catch (error) {
    console.error("Interaction failed:", error);
    const message = "Something went wrong while processing this action. Please try again or contact the bot administrator.";
    if (interaction.deferred || interaction.replied) {
      await interaction.followUp({ content: message, ephemeral: true }).catch(() => {});
    } else {
      await interaction.reply({ content: message, ephemeral: true }).catch(() => {});
    }
  }
});

client.login(process.env.DISCORD_TOKEN);
