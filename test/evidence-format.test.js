const test = require("node:test");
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
