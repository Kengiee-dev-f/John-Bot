const {
  ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder
} = require("discord.js");
const crypto = require("node:crypto");
const { db, insertInfraction } = require("./db");

function createInfractionModal(evidenceId) {
  const modal = new ModalBuilder()
    .setCustomId(`infraction_submit:${evidenceId}`)
    .setTitle("Create Infraction Report");

  const target = new TextInputBuilder()
    .setCustomId("target_user_id")
    .setLabel("Target user ID")
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(25);

  const level = new TextInputBuilder()
    .setCustomId("infraction_level")
    .setLabel("Infraction level (LI / MI / HI / SI / In-game)")
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(30);

  const punishment = new TextInputBuilder()
    .setCustomId("punishment")
    .setLabel("Punishment issued")
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(100);

  const reason = new TextInputBuilder()
    .setCustomId("reason")
    .setLabel("Reason / rule broken")
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(true)
    .setMaxLength(1000);

  modal.addComponents(
    new ActionRowBuilder().addComponents(target),
    new ActionRowBuilder().addComponents(level),
    new ActionRowBuilder().addComponents(punishment),
    new ActionRowBuilder().addComponents(reason)
  );
  return modal;
}

function prepareInfraction(evidenceId, createdById, fields) {
  const evidence = db.prepare("SELECT * FROM evidence WHERE id = ?").get(evidenceId);
  if (!evidence) throw new Error("Evidence record not found.");

  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const report = [
    "**NARAMO — INFRACTION LOG**",
    `**Report ID:** ${id}`,
    `**Target User ID:** ${fields.targetUserId}`,
    `**Infraction Level:** ${fields.level}`,
    `**Punishment Issued:** ${fields.punishment}`,
    `**Reason:** ${fields.reason}`,
    "",
    "**Evidence**",
    `**Evidence ID:** ${evidence.id}`,
    `**Original Message:** ${evidence.message_url}`,
    `**Message Author:** ${evidence.author_tag} (${evidence.author_id})`,
    `**Channel ID:** ${evidence.channel_id}`,
    `**Message Content:** ${evidence.content || "[No text content]"}`,
    `**Captured At:** ${evidence.created_at}`,
    "",
    `**Prepared by:** <@${createdById}>`,
    `**Created at:** ${createdAt}`,
    "",
    "*This report was prepared for staff review. The bot does not issue punishments or determine infraction points.*"
  ].join("\n");

  insertInfraction.run({
    id,
    created_at: createdAt,
    created_by_id: createdById,
    evidence_id: evidenceId,
    target_user_id: fields.targetUserId,
    infraction_level: fields.level,
    punishment: fields.punishment,
    reason: fields.reason,
    report_text: report
  });

  return { id, report, evidence };
}

module.exports = { createInfractionModal, prepareInfraction };
