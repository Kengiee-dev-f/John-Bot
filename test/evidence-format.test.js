const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const testRoot = fs.mkdtempSync(path.join(os.tmpdir(), "john-bot-tests-"));
process.env.DATABASE_PATH = path.join(testRoot, "john-bot.sqlite");
process.env.EVIDENCE_DIR = path.join(testRoot, "evidence");
const assert = require("node:assert/strict");
const { messageType, MEDIA_WARNING } = require("../src/evidence");

test("classifies text messages", () => {
  assert.equal(messageType([]), "Text Message");
});

test("classifies photo and video attachments", () => {
  assert.equal(messageType([
    { content_type: "image/png" },
    { content_type: "video/mp4" }
  ]), "Photo Message + Video Message");
});

test("uses a clear safety warning before attachment links", () => {
  assert.match(MEDIA_WARNING, /^⚠️The link may contain inappropriate content/);
});


test("builds a complete message type for audio and generic files", () => {
  assert.equal(messageType([
    { content_type: "audio/ogg" },
    { content_type: "application/pdf" }
  ]), "Audio Message + File Message");
});
