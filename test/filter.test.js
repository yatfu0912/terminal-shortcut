const test = require("node:test");
const assert = require("node:assert/strict");

const { filterCommands, scoreCommand } = require("../src/filter");

test("scoreCommand prefers exact match", () => {
  const exact = scoreCommand("git status", "git status");
  const partial = scoreCommand("git status", "git");

  assert.equal(exact.matched, true);
  assert.equal(partial.matched, true);
  assert.ok(exact.score < partial.score);
});

test("filterCommands keeps closer matches first", () => {
  const commands = [
    { text: "git status" },
    { text: "git stash" },
    { text: "docker compose ps" },
  ];

  const results = filterCommands(commands, "git sta");

  assert.deepEqual(results.map((entry) => entry.text), ["git stash", "git status"]);
});

test("filterCommands prefers contiguous matches over sparse matches", () => {
  const commands = [
    { text: "git checkout main" },
    { text: "go test ./..." },
  ];

  const results = filterCommands(commands, "gt");

  assert.deepEqual(results.map((entry) => entry.text), ["go test ./...", "git checkout main"]);
});

test("filterCommands handles empty query", () => {
  const commands = [{ text: "npm test" }, { text: "npm run dev" }];
  const results = filterCommands(commands, "");

  assert.equal(results.length, 2);
});

test("filterCommands prefers project commands in the active project", () => {
  const commands = [
    {
      text: "npm run dev",
      scope: "global",
      useCount: 10,
      lastUsedAt: "2026-03-30T00:00:00.000Z",
    },
    {
      text: "npm run docs",
      scope: "project",
      projectRoot: "/tmp/app",
      useCount: 1,
      lastUsedAt: "2026-04-01T00:00:00.000Z",
    },
  ];

  const results = filterCommands(commands, "npm run d", {
    now: "2026-04-02T00:00:00.000Z",
    projectRoot: "/tmp/app",
    signals: {
      hasNode: true,
    },
  });

  assert.deepEqual(results.map((entry) => entry.text), ["npm run docs", "npm run dev"]);
});

test("filterCommands boosts recently used commands for empty query", () => {
  const commands = [
    {
      text: "npm test",
      useCount: 2,
      lastUsedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      text: "npm run dev",
      useCount: 5,
      lastUsedAt: "2026-04-01T00:00:00.000Z",
    },
  ];

  const results = filterCommands(commands, "", {
    now: "2026-04-02T00:00:00.000Z",
  });

  assert.deepEqual(results.map((entry) => entry.text), ["npm run dev", "npm test"]);
});
