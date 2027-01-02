const test = require("node:test");
const assert = require("node:assert/strict");
const {
  ApplicationCommandType,
  ApplicationIntegrationType,
  InteractionContextType
} = require("discord.js");
const { commands } = require("../src/register-commands");

test("registers exactly the two message actions and three private slash commands", () => {
  const payloads = commands.map(command => command.toJSON());
  assert.equal(payloads.length, 5);
  assert.deepEqual(
    payloads.filter(command => command.type === ApplicationCommandType.Message).map(command => command.name),
    ["Save Evidence", "Create Infraction Log"]
  );
  assert.deepEqual(
    payloads.filter(command => command.type === ApplicationCommandType.ChatInput).map(command => command.name),
    ["info", "mylogs", "getlog"]
  );
});

test("every command is restricted to USER_INSTALL", () => {
  for (const command of commands) {
    const payload = command.toJSON();
    assert.deepEqual(payload.integration_types, [ApplicationIntegrationType.UserInstall]);
    assert.equal(payload.integration_types.includes(ApplicationIntegrationType.GuildInstall), false);
  }
});

test("every command is available in servers and user private channels", () => {
  for (const command of commands) {
    const payload = command.toJSON();
    assert.deepEqual(payload.contexts, [
      InteractionContextType.Guild,
      InteractionContextType.PrivateChannel
    ]);
  }
});

test("getlog requires an evidence ID", () => {
  const getlog = commands.find(command => command.name === "getlog").toJSON();
  assert.equal(getlog.options.length, 1);
  assert.equal(getlog.options[0].name, "evidence_id");
  assert.equal(getlog.options[0].required, true);
});

test("info requires a message ID", () => {
  const info = commands.find(command => command.name === "info").toJSON();
  assert.equal(info.options.length, 1);
  assert.equal(info.options[0].name, "message_id");
  assert.equal(info.options[0].required, true);
});
