require("dotenv").config();
const fs = require("node:fs/promises");
const path = require("node:path");
const {
  Client, GatewayIntentBits, Events,
  ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder, EmbedBuilder
} = require("discord.js");
const { saveEvidence } = require("./evidence");
const { analyzeText } = require("./ai-detection");
const { createInfractionModal, prepareInfraction } = require("./infraction");
const { deliverToDmOrFallback } = require("./delivery");
const { db } = require("./db");
const { registerAppEmojis, icon } = require("./icons");

if (!process.env.DISCORD_TOKEN) {
  throw new Error("DISCORD_TOKEN is missing. Copy .env.example to .env and configure it.");
}

// Hard-coded owner allowlist. Do not move this value to environment variables.
const OWNER_USER_ID = "1191814686644117537";

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent]
});

let iconSetup = Promise.resolve();

client.once(Events.ClientReady, readyClient => {
  iconSetup = registerAppEmojis(client)
    .then(count => console.log(`Registered ${count} John-Bot application icons.`))
    .catch(error => {
      console.error("Could not register John-Bot application icons; continuing without custom icons:", error);
    });
  console.log(`John-Bot is online as ${readyClient.user.tag}`);
});

client.on(Events.InteractionCreate, async interaction => {
  try {
    await iconSetup;
    // Fail-closed owner gate: applies to commands, context menus, buttons, and modals.
    if (interaction.user.id !== OWNER_USER_ID) {
      await interaction.reply({
        content: "This app is private and can only be used by its owner.",
        ephemeral: true
      });
      return;
    }

    if (interaction.isMessageContextMenuCommand() && interaction.commandName === "Info") {
      const message = interaction.targetMessage;
      const detection = analyzeText(message.content || "");
      const context = (message.content || "[No text content]").slice(0, 1020);
      const infoEmbed = new EmbedBuilder()
        .setColor(0x2b2d31)
        .setTitle("MESSAGE INFORMATION")
        .addFields(
          { name: "Username", value: message.author.tag || message.author.username, inline: true },
          { name: "User ID", value: message.author.id, inline: true },
          { name: "Date Sent", value: `<t:${Math.floor(message.createdTimestamp / 1000)}:F>`, inline: false },
          { name: "Message ID", value: message.id, inline: false },
          { name: "Message Link", value: message.url, inline: false },
          { name: "Message Context", value: context, inline: false },
          {
            name: "AI-Likeness Score",
            value: detection.rate === null
              ? `N/A — ${detection.note}`
              : `**${detection.rate}%** — ${detection.label}\n${detection.signals.join(" • ")}\n\n${detection.note}`,
            inline: false
          },
          {
            name: "Reference Style Similarity",
            value: detection.referenceSimilarity === null
              ? "N/A"
              : `${detection.referenceSimilarity}% — broad writing-pattern comparison, not wording matching`,
            inline: false
          },
          {
            name: "Detector Language",
            value: detection.language || detection.modelLanguage || "Unknown",
            inline: true
          },
          {
            name: "Detector Model",
            value: detection.modelTrained
              ? "English-only logistic-regression classifier • 28 features"
              : "Fallback heuristic — trained model unavailable",
            inline: false
          },
          {
            name: "Held-Out Evaluation (Selected Model)",
            value: detection.modelMetrics && detection.modelMetrics.heldOutTest
              ? `${(detection.modelMetrics.heldOutTest.accuracy * 100).toFixed(1)}% accuracy on ${detection.modelMetrics.heldOutTest.samples.toLocaleString("en-US")} held-out samples; FPR ${(detection.modelMetrics.heldOutTest.falsePositiveRate * 100).toFixed(1)}%.\n${Object.entries(detection.modelMetrics.heldOutTestBySource || {}).map(([source, metrics]) => `${source}: ${(metrics.accuracy * 100).toFixed(1)}% acc / ${(metrics.falsePositiveRate * 100).toFixed(1)}% FPR`).join("\n")}\nCorpus benchmark only; not expected Discord accuracy.`
              : "Evaluation metrics unavailable.",
            inline: false
          }
        )
        .setFooter({ text: "John-Bot • Experimental AI-style analysis" });
      await interaction.reply({ embeds: [infoEmbed], ephemeral: true, allowedMentions: { parse: [] } });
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

      await interaction.deferReply({ ephemeral: true });
      const logsEmbed = new EmbedBuilder()
        .setColor(0x2b2d31)
        .setTitle(`${icon("jb_file_text", true)} MY EVIDENCE LOGS`)
        .setDescription(description)
        .setFooter({ text: "John-Bot Evidence Logger" });
      await deliverToDmOrFallback(
        interaction,
        { embeds: [logsEmbed], allowedMentions: { parse: [] } },
        { embeds: [logsEmbed], allowedMentions: { parse: [] } },
        "Your recent evidence logs were sent to your DMs."
      );
      return;
    }

    if (interaction.isChatInputCommand() && interaction.commandName === "getlog") {
      const evidenceId = interaction.options.getString("evidence_id", true).trim();
      const record = db.prepare("SELECT * FROM evidence WHERE id = ?").get(evidenceId);
      if (!record || record.saved_by_id !== interaction.user.id) {
        await interaction.reply({
          content: "Evidence record not found, or it does not belong to your account.",
          ephemeral: true
        });
        return;
      }

      const transcriptPath = path.join(record.evidence_dir, "full-transcript.txt");
      let transcript;
      try {
        transcript = await fs.readFile(transcriptPath, "utf8");
      } catch {
        const parts = [];
        for (const name of ["message.json", "attachments.json", "integrity.json"]) {
          try { parts.push("===== " + name.toUpperCase() + " =====\n" + await fs.readFile(path.join(record.evidence_dir, name), "utf8")); }
          catch { /* Older records may not contain every metadata file. */ }
        }
        transcript = ["JOHN-BOT — RECOVERED EVIDENCE TRANSCRIPT", "Evidence ID: " + record.id, "Original Message URL: " + record.message_url, "", ...parts, "", "Attachment binaries are not embedded in TXT; use the recorded original attachment URLs."].join("\n");
      }
      const transcriptFile = new AttachmentBuilder(Buffer.from(transcript, "utf8"), { name: "evidence-" + record.id + ".txt" });
      const embed = new EmbedBuilder()
        .setColor(0x2b2d31)
        .setTitle(`${icon("jb_file_text", true)} EVIDENCE RECORD RETRIEVED`)
        .setDescription(`Evidence ID: \`${record.id}\`\n[Open original message](${record.message_url})`)
        .addFields(
          { name: `${icon("jb_user_round", true)} Author`, value: `${record.author_tag} (${record.author_id})`, inline: true },
          { name: `${icon("jb_file_text", true)} Channel ID`, value: record.channel_id, inline: true },
          { name: `${icon("jb_clock", true)} Captured at`, value: record.created_at }
        );

      await interaction.deferReply({ ephemeral: true });
      await deliverToDmOrFallback(
        interaction,
        {
          content: "Your evidence transcript is attached below as one TXT file. Original media links and SHA-256 hashes are included inside.",
          embeds: [embed],
          files: [transcriptFile],
          allowedMentions: { parse: [] }
        },
        {
          content: "DM delivery failed. Your evidence transcript is attached privately as one TXT file.",
          embeds: [embed],
          files: [transcriptFile],
          allowedMentions: { parse: [] }
        },
        "Your evidence package was sent to your DMs."
      );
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
            await deliverToDmOrFallback(
              interaction,
              {
                content: `Evidence saved. Evidence ID: ${result.id}`,
                embeds: [result.embed],
                files: result.files
              },
              {
                content: "Evidence saved, but DM delivery failed. Your private evidence package is attached here.",
                embeds: [result.embed],
                files: result.files
              },
              `Evidence saved and sent to your DMs. Evidence ID: ${result.id}`
            );
            return;
          }

          // Keep the interactive infraction form in the private interaction response.
          const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
              .setCustomId(`infraction_start:${result.id}`)
              .setLabel("Complete Infraction Details")
              .setStyle(ButtonStyle.Primary)
          );

          await interaction.editReply({
            content: "Evidence captured. Use the private button below to complete the infraction report.",
            embeds: [result.embed],
            components: [row],
            files: result.files
          });
        } catch (error) {
          console.error("Evidence capture or response failed:", error);
          const savedHint = savedEvidenceId ? ` Evidence ID: ${savedEvidenceId}. The record is stored; check /mylogs.` : "";
          await interaction.editReply(
            `I could not complete this action. Check attachment accessibility and the evidence storage directory.${savedHint}`
          );
        }
        return;
      }
    }

    if (interaction.isButton() && interaction.customId.startsWith("infraction_start:")) {
      const evidenceId = interaction.customId.slice("infraction_start:".length);
      const owner = db.prepare("SELECT saved_by_id FROM evidence WHERE id = ?").get(evidenceId);
      if (!owner || owner.saved_by_id !== interaction.user.id) {
        await interaction.reply({
          content: "This evidence form is not available to your account.",
          ephemeral: true
        });
        return;
      }
      await interaction.showModal(createInfractionModal(evidenceId));
      return;
    }

    if (interaction.isModalSubmit() && interaction.customId.startsWith("infraction_submit:")) {
      const evidenceId = interaction.customId.slice("infraction_submit:".length);
      const owner = db.prepare("SELECT saved_by_id FROM evidence WHERE id = ?").get(evidenceId);
      if (!owner || owner.saved_by_id !== interaction.user.id) {
        await interaction.reply({
          content: "This evidence form is not available to your account.",
          ephemeral: true
        });
        return;
      }

      const fields = {
        targetUserId: interaction.fields.getTextInputValue("target_user_id").trim(),
        level: interaction.fields.getTextInputValue("infraction_level").trim(),
        punishment: interaction.fields.getTextInputValue("punishment").trim(),
        reason: interaction.fields.getTextInputValue("reason").trim()
      };

      if (!/^\d{17,20}$/.test(fields.targetUserId)) {
        await interaction.reply({
          content: "Invalid target user ID. Please start the form again and enter a valid Discord user ID.",
          ephemeral: true
        });
        return;
      }

      const result = prepareInfraction(evidenceId, interaction.user.id, fields);
      const transcriptPath = path.join(result.evidence.evidence_dir, "full-transcript.txt");
      const transcript = await fs.readFile(transcriptPath, "utf8");
      const reportPath = path.join(result.evidence.evidence_dir, "infraction-" + result.id + "-evidence.txt");
      const combinedReport = [result.report, "", "=".repeat(72), "ATTACHED MESSAGE EVIDENCE TRANSCRIPT", "=".repeat(72), transcript].join("\n");
      await fs.writeFile(reportPath, combinedReport, "utf8");
      const evidenceFiles = [new AttachmentBuilder(reportPath)];

      await interaction.deferReply({ ephemeral: true });
      const infractionEmbed = new EmbedBuilder()
        .setColor(0x2b2d31)
        .setTitle(`${icon("jb_shield_check", true)} INFRACTION REPORT`)
        .setDescription("Report ID: " + result.id + "\nReview the attached report before posting it in the appropriate ban-logs channel. No punishment was issued by the app.");
      await deliverToDmOrFallback(
        interaction,
        {
          embeds: [infractionEmbed],
          content: `Infraction report ${result.id} is ready. Review it before posting it in the appropriate ban-logs channel. No punishment was issued by the app.`,
          files: evidenceFiles,
          allowedMentions: { parse: [] }
        },
        {
          embeds: [infractionEmbed],
          content: `DM delivery failed. Your infraction report ${result.id} is attached privately here. No punishment was issued by the app.`,
          files: evidenceFiles,
          allowedMentions: { parse: [] }
        },
        `Infraction report ${result.id} was sent to your DMs. No punishment was issued by the app.`
      );
      return;
    }
  } catch (error) {
    console.error("Interaction failed:", error);
    const message = "Something went wrong while processing this action. Please try again.";
    if (interaction.deferred || interaction.replied) {
      await interaction.followUp({ content: message, ephemeral: true }).catch(() => {});
    } else {
      await interaction.reply({ content: message, ephemeral: true }).catch(() => {});
    }
  }
});

client.login(process.env.DISCORD_TOKEN);
