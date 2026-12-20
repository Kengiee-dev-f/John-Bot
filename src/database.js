const Database = require("better-sqlite3");
const path = require("node:path");
const fs = require("node:fs");
const dataDir = path.join(process.cwd(), "data");
fs.mkdirSync(dataDir, { recursive: true });
const db = new Database(path.join(dataDir, "john-bot.sqlite"));
db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS tickets (
 channel_id TEXT PRIMARY KEY, guild_id TEXT NOT NULL, user_id TEXT NOT NULL,
 username TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'open', claimed_by TEXT, created_at INTEGER NOT NULL,
 closed_at INTEGER, closed_by TEXT, close_reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_tickets_user_status ON tickets(user_id, status);
CREATE TABLE IF NOT EXISTS cooldowns (user_id TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
`);
module.exports = db;
