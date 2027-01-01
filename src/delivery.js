async function deliverToDmOrFallback(interaction, dmPayload, fallbackPayload, successMessage) {
  try {
    await interaction.user.send(dmPayload);
  } catch (error) {
    console.warn(
      "Could not deliver owner DM; using private interaction fallback:",
      error.code || error.message
    );
    await interaction.editReply(fallbackPayload);
    return false;
  }

  await interaction.editReply({
    content: successMessage,
    allowedMentions: { parse: [] }
  });
  return true;
}

module.exports = { deliverToDmOrFallback };
