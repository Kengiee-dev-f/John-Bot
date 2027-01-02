const test = require("node:test");
const assert = require("node:assert/strict");
const { registerAppEmojis, icon, outlinedPng } = require("../src/icons");
const { PNG } = require("pngjs");

test("registers the white application icon set and reuses existing emojis", async () => {
  const created = [];
  const existing = [];
  const manager = {
    async fetch() { return existing; },
    async create(options) {
      assert.ok(Buffer.isBuffer(options.attachment));
      assert.equal(options.attachment.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
      const decoded = PNG.sync.read(options.attachment);
      assert.equal(decoded.width, 128);
      assert.equal(decoded.height, 128);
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


test("adds a visible black outline while preserving the white icon", () => {
  const source = new PNG({ width: 9, height: 9 });
  // A small opaque white square on a transparent background.
  for (let y = 3; y <= 5; y++) {
    for (let x = 3; x <= 5; x++) {
      const i = (y * source.width + x) * 4;
      source.data[i] = 255;
      source.data[i + 1] = 255;
      source.data[i + 2] = 255;
      source.data[i + 3] = 255;
    }
  }
  const result = PNG.sync.read(outlinedPng(PNG.sync.write(source).toString("base64")));
  const black = (2 * result.width + 4) * 4;
  const white = (4 * result.width + 4) * 4;
  assert.deepEqual([...result.data.subarray(black, black + 4)], [0, 0, 0, 255]);
  assert.deepEqual([...result.data.subarray(white, white + 4)], [255, 255, 255, 255]);
});

test("ignores harmless bytes after the PNG IEND chunk", () => {
  const source = new PNG({ width: 3, height: 3 });
  const png = PNG.sync.write(source);
  const withTrailingBytes = Buffer.concat([png, Buffer.from("asset-padding")]).toString("base64");
  const result = PNG.sync.read(outlinedPng(withTrailingBytes));
  assert.equal(result.width, 3);
  assert.equal(result.height, 3);
});

test("generates a valid white paperclip icon instead of using the malformed embedded PNG", () => {
  const { createPaperclipPng } = require("../src/icons");
  const png = createPaperclipPng();
  const decoded = PNG.sync.read(png);
  assert.equal(decoded.width, 128);
  assert.equal(decoded.height, 128);
  assert.ok(decoded.data.some((value, index) => index % 4 === 3 && value > 0));
});
