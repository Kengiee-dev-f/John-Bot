const test = require("node:test");
const assert = require("node:assert/strict");
const { registerAppEmojis, icon } = require("../src/icons");

test("registers the white application icon set and reuses existing emojis", async () => {
  const created = [];
  const existing = [];
  const manager = {
    async fetch() { return existing; },
    async create(options) {
      assert.ok(Buffer.isBuffer(options.attachment));
      assert.equal(options.attachment.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
      const emoji = { id: String(1000 + created.length), name: options.name };
      created.push(emoji);
      existing.push(emoji);
      return emoji;
    }
  };
  const client = { application: { async fetch() {}, emojis: manager } };
  const count = await registerAppEmojis(client);
  assert.equal(count, 6);
  assert.equal(created.length, 6);
  assert.match(icon("jb_shield_check"), /^<:jb_shield_check_outlined:\d+>$/);
  assert.match(icon("jb_clock"), /^<:jb_clock_outlined:\d+>$/);
  assert.equal(icon("missing_icon"), "");
  await registerAppEmojis(client);
  assert.equal(created.length, 6);
});
