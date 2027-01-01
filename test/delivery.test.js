const test = require("node:test");
const assert = require("node:assert/strict");
const { deliverToDmOrFallback } = require("../src/delivery");

test("sends a DM and acknowledges privately when DM delivery succeeds", async () => {
  const calls = [];
  const interaction = {
    user: { send: async payload => calls.push(["dm", payload]) },
    editReply: async payload => calls.push(["reply", payload])
  };

  const result = await deliverToDmOrFallback(
    interaction,
    { content: "private log" },
    { content: "fallback" },
    "Sent to your DMs."
  );

  assert.equal(result, true);
  assert.deepEqual(calls, [
    ["dm", { content: "private log" }],
    ["reply", { content: "Sent to your DMs.", allowedMentions: { parse: [] } }]
  ]);
});

test("uses the private interaction response when DM delivery fails", async () => {
  const calls = [];
  const interaction = {
    user: { send: async () => { const error = new Error("DMs closed"); error.code = 50007; throw error; } },
    editReply: async payload => calls.push(payload)
  };

  const result = await deliverToDmOrFallback(
    interaction,
    { content: "private log" },
    { content: "fallback with the saved package" },
    "Sent to your DMs."
  );

  assert.equal(result, false);
  assert.deepEqual(calls, [{ content: "fallback with the saved package" }]);
});
