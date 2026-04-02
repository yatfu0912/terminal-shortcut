const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const {
  addCommand,
  createExportPayload,
  deleteCommand,
  importCommands,
  listCommands,
  loadStore,
  markCommandUsed,
  mergeCommandCollections,
  parseImportedCommands,
} = require("../src/storage");

function makeStoreFile() {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), "st-test-")), "commands.json");
}

test("addCommand stores unique commands", () => {
  const storeFile = makeStoreFile();
  const first = addCommand("git status", storeFile);
  const second = addCommand("git status", storeFile);

  assert.equal(first.added, true);
  assert.equal(second.added, false);
  assert.equal(listCommands(storeFile).length, 1);
});

test("deleteCommand removes stored commands", () => {
  const storeFile = makeStoreFile();
  addCommand("npm test", storeFile);

  assert.equal(deleteCommand("npm test", storeFile), true);
  assert.equal(deleteCommand("npm test", storeFile), false);
});

test("markCommandUsed updates sort priority", async () => {
  const storeFile = makeStoreFile();
  addCommand("first command", storeFile);
  await new Promise((resolve) => setTimeout(resolve, 10));
  addCommand("second command", storeFile);
  markCommandUsed("first command", storeFile);

  assert.equal(listCommands(storeFile)[0].text, "first command");
  assert.equal(listCommands(storeFile)[0].useCount, 1);
});

test("importCommands merges history stats without duplicating entries", () => {
  const storeFile = makeStoreFile();
  addCommand("npm test", storeFile);

  const result = importCommands(
    [
      {
        text: "npm test",
        lastUsedAt: "2026-04-01T00:00:00.000Z",
        source: "history",
        useCount: 12,
      },
      {
        text: "npm run dev",
        lastUsedAt: "2026-04-02T00:00:00.000Z",
        source: "history",
        useCount: 8,
      },
    ],
    storeFile,
  );

  const commands = listCommands(storeFile);

  assert.deepEqual(
    commands.map((entry) => ({
      text: entry.text,
      useCount: entry.useCount,
    })),
    [
      { text: "npm run dev", useCount: 8 },
      { text: "npm test", useCount: 12 },
    ],
  );
  assert.deepEqual(result, {
    added: 1,
    total: 2,
    updated: 1,
  });
});

test("mergeCommandCollections prefers project entries for duplicate commands", () => {
  const merged = mergeCommandCollections([
    [
      {
        text: "npm test",
        scope: "project",
        storeFile: "/tmp/project/.st.json",
        useCount: 2,
      },
    ],
    [
      {
        text: "npm test",
        scope: "global",
        storeFile: "/tmp/global.json",
        useCount: 9,
      },
      {
        text: "git status",
        scope: "global",
        storeFile: "/tmp/global.json",
        useCount: 1,
      },
    ],
  ]);

  assert.deepEqual(
    merged.map((entry) => ({
      scope: entry.scope,
      storeFile: entry.storeFile,
      text: entry.text,
      useCount: entry.useCount,
    })),
    [
      {
        scope: "project",
        storeFile: "/tmp/project/.st.json",
        text: "npm test",
        useCount: 9,
      },
      {
        scope: "global",
        storeFile: "/tmp/global.json",
        text: "git status",
        useCount: 1,
      },
    ],
  );
});

test("loadStore reports invalid JSON with the store path", () => {
  const storeFile = makeStoreFile();
  fs.writeFileSync(storeFile, "{not valid json}\n");

  assert.throws(() => loadStore(storeFile), {
    message: new RegExp(`Invalid JSON in store file ${storeFile}`),
  });
});

test("parseImportedCommands accepts export payloads and normalizes entries", () => {
  const payload = createExportPayload([
    {
      text: " npm test ",
      useCount: 3,
    },
  ]);

  assert.deepEqual(parseImportedCommands(JSON.stringify(payload)), [
    {
      createdAt: payload.commands[0].createdAt,
      lastUsedAt: null,
      source: "manual",
      text: "npm test",
      useCount: 3,
    },
  ]);
});
