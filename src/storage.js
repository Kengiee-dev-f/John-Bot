const fs = require("node:fs/promises");
const path = require("node:path");

const DATA_DIR = path.join(process.cwd(), "data");
const CONFIG_FILE = path.join(DATA_DIR, "guild-config.json");
const STATE_FILE = path.join(DATA_DIR, "anti-nuke-state.json");

let configs = { guilds: {} };
let state = { incidents: {}, backupRestores: {} };
let ready;
let configQueue = Promise.resolve();
let stateQueue = Promise.resolve();

async function atomicWrite(file, value) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const temp = `${file}.tmp`;
  await fs.writeFile(temp, JSON.stringify(value, null, 2), "utf8");
  await fs.rename(temp, file);
}

async function load() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    const parsed = JSON.parse(await fs.readFile(CONFIG_FILE, "utf8"));
    if (parsed && parsed.guilds) configs = parsed;
  } catch (error) { if (error.code !== "ENOENT") throw error; }
  try {
    const parsed = JSON.parse(await fs.readFile(STATE_FILE, "utf8"));
    if (parsed && parsed.incidents) state = parsed;
    if (!state.backupRestores) state.backupRestores = {};
  } catch (error) { if (error.code !== "ENOENT") throw error; }
}

function ensureReady() {
  if (!ready) ready = load();
  return ready;
}

function queueWrite(kind) {
  const isConfig = kind === "config";
  const queue = isConfig ? configQueue : stateQueue;
  const next = queue.then(() => atomicWrite(isConfig ? CONFIG_FILE : STATE_FILE, isConfig ? configs : state));
  if (isConfig) configQueue = next.catch(error => console.error("[Storage] Config write failed:", error));
  else stateQueue = next.catch(error => console.error("[Storage] State write failed:", error));
  return next;
}

async function getGuildConfig(guildId) {
  await ensureReady();
  if (!configs.guilds[guildId]) {
    configs.guilds[guildId] = {
      alertChannelId: null,
      trustedUserIds: [],
      trustedRoleId: null,
      trustedDelegates: [],
      trustedDelegateRoleId: null,
      staffUserIds: [],
      staffRoleId: null,
      antiNukeEnabled: false,
      inviteUrl: null,
      quarantineRoleId: null,
      antiLimits: {},
    };
    await queueWrite("config");
  } else {
    const config = configs.guilds[guildId];
    if (config.quarantineRoleId === undefined) config.quarantineRoleId = null;
    if (!Array.isArray(config.trustedUserIds)) config.trustedUserIds = [];
    if (config.trustedRoleId === undefined) config.trustedRoleId = null;
    if (!Array.isArray(config.trustedDelegates)) config.trustedDelegates = [];
    if (config.trustedDelegateRoleId === undefined) config.trustedDelegateRoleId = null;
    if (!Array.isArray(config.staffUserIds)) config.staffUserIds = [];
    if (config.staffRoleId === undefined) config.staffRoleId = null;
    if (!config.antiLimits || typeof config.antiLimits !== "object") {
      configs.guilds[guildId].antiLimits = {};
      await queueWrite("config");
    }
  }
  return configs.guilds[guildId];
}

async function saveGuildConfig(guildId, config) {
  await ensureReady();
  configs.guilds[guildId] = config;
  await queueWrite("config");
}

async function getIncident(guildId, userId) {
  await ensureReady();
  return state.incidents[`${guildId}:${userId}`] || { occurrences: 0, unbanAt: null, guildId, userId };
}

async function saveIncident(guildId, userId, record) {
  await ensureReady();
  state.incidents[`${guildId}:${userId}`] = record;
  await queueWrite("state");
}

async function getPendingIncidents() {
  await ensureReady();
  return Object.values(state.incidents).filter(record => record.unbanAt);
}

async function recordBackupRestore(guildId, record) {
  await ensureReady();
  state.backupRestores[guildId] = record;
  await queueWrite("state");
}

async function getBackupRestore(guildId) {
  await ensureReady();
  return state.backupRestores[guildId] || null;
}

module.exports = {
  ensureReady, getGuildConfig, saveGuildConfig, getIncident, saveIncident,
  getPendingIncidents, recordBackupRestore, getBackupRestore,
};
