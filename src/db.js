const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");

const databasePath = process.env.DATABASE_PATH || "./data/john-bot.sqlite";
fs.mkdirSync(path.dirname(databasePath), { recursive: true });

const db = new Database(databasePath);
db.pragma("journal_mode = WAL");
db.exec(`
  CREATE TABLE IF NOT EXISTS evidence (
    id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    saved_by_id TEXT NOT NULL,
    guild_id TEXT,
    channel_id TEXT NOT NULL,
    message_id TEXT NOT NULL,
    message_url TEXT NOT NULL,
    author_id TEXT NOT NULL,
    author_tag TEXT NOT NULL,
    display_name TEXT NOT NULL,
    content TEXT NOT NULL,
    message_json TEXT NOT NULL,
    attachments_json TEXT NOT NULL,
    evidence_dir TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS infractions (
    id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    created_by_id TEXT NOT NULL,
    evidence_id TEXT NOT NULL,
    target_user_id TEXT NOT NULL,
    infraction_level TEXT NOT NULL,
    punishment TEXT NOT NULL,
    reason TEXT NOT NULL,
    report_text TEXT NOT NULL,
    FOREIGN KEY(evidence_id) REFERENCES evidence(id)
  );
`);

const insertEvidence = db.prepare(`
  INSERT INTO evidence (
    id, created_at, saved_by_id, guild_id, channel_id, message_id,
    message_url, author_id, author_tag, display_name, content,
    message_json, attachments_json, evidence_dir
  ) VALUES (
    @id, @created_at, @saved_by_id, @guild_id, @channel_id, @message_id,
    @message_url, @author_id, @author_tag, @display_name, @content,
    @message_json, @attachments_json, @evidence_dir
  )
`);

const insertInfraction = db.prepare(`
  INSERT INTO infractions (
    id, created_at, created_by_id, evidence_id, target_user_id,
    infraction_level, punishment, reason, report_text
  ) VALUES (
    @id, @created_at, @created_by_id, @evidence_id, @target_user_id,
    @infraction_level, @punishment, @reason, @report_text
  )
`);

module.exports = { db, insertEvidence, insertInfraction };
