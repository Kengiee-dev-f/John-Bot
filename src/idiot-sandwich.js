const db = require("./database");

const TRACKED_USER_ID = "1267791371427643444";
const PHRASE_PATTERN = /\b(?:idiot|idiotic)\s+sandwich\b/gi;

db.exec(`
  CREATE TABLE IF NOT EXISTS idiot_sandwich_counter (
    user_id TEXT PRIMARY KEY,
    count INTEGER NOT NULL DEFAULT 0
  );
`);

const getCount = db.prepare(
  "SELECT count FROM idiot_sandwich_counter WHERE user_id = ?"
);
const addCount = db.prepare(`
  INSERT INTO idiot_sandwich_counter (user_id, count)
  VALUES (?, ?)
  ON CONFLICT(user_id) DO UPDATE SET count = count + excluded.count
`);

function attachIdiotSandwichCounter(client) {
  client.on("messageCreate", async message => {
    try {
      if (!message.guild || message.author?.id !== TRACKED_USER_ID || message.author.bot) return;

      const matches = message.content?.match(PHRASE_PATTERN);
      if (!matches?.length) return;

      addCount.run(TRACKED_USER_ID, matches.length);
      const total = getCount.get(TRACKED_USER_ID)?.count ?? 0;

      await message.channel.send({
        content:
          `## CONGRATULATIONS NEW RECORD\n` +
          `**${total} IDIOTIC SANDWICH!!!**\n` +
          "🎉🎉🎉🎉🎉🎉🎉🎉🎉🎉🎉🎉🎉🎉🎉🎉",
        allowedMentions: { parse: [] },
      });
      console.log(`Idiot Sandwich counter: ${TRACKED_USER_ID} said the phrase ${matches.length} time(s). Total: ${total}.`);
    } catch (error) {
      console.error("Idiot Sandwich counter error:", error);
    }
  });

  console.log("Idiot Sandwich counter loaded.");
}

module.exports = { attachIdiotSandwichCounter };
