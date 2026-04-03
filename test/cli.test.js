const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const process = require("node:process");
const { spawnSync } = require("node:child_process");
const test = require("node:test");
const assert = require("node:assert/strict");

const BIN_PATH = path.join(__dirname, "..", "bin", "st.js");

function makeWorkspace() {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "st-cli-"));
  const storeFile = path.join(cwd, "commands.json");

  return {
    cwd,
    storeFile,
  };
}

function runCli(args, options = {}) {
  const result = spawnSync(process.execPath, [BIN_PATH, ...args], {
    cwd: options.cwd,
    encoding: "utf8",
    env: {
      ...process.env,
      SHELL: "/bin/zsh",
      ST_STORAGE_FILE: options.storeFile,
    },
    input: options.input,
  });

  if (result.error) {
    throw result.error;
  }

  return result;
}

test("cli export can round-trip through cli import", () => {
  const source = makeWorkspace();
  let result = runCli(["--add", "git status"], source);
  assert.equal(result.status, 0);
  result = runCli(["--add", "npm test"], source);
  assert.equal(result.status, 0);

  result = runCli(["--export"], source);
  assert.equal(result.status, 0);

  const payload = JSON.parse(result.stdout);
  assert.deepEqual(
    payload.commands.map((entry) => entry.text).sort(),
    ["git status", "npm test"],
  );

  const destination = makeWorkspace();
  result = runCli(["--import", "-"], {
    ...destination,
    input: JSON.stringify(payload),
  });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Imported 2 commands into the global store/);

  result = runCli(["--list"], destination);
  assert.equal(result.status, 0);
  assert.deepEqual(result.stdout.trim().split("\n").sort(), ["git status", "npm test"]);
});

test("cli project export writes a portable JSON file", () => {
  const workspace = makeWorkspace();
  const exportFile = path.join(workspace.cwd, "project-export.json");

  fs.writeFileSync(path.join(workspace.cwd, "package.json"), "{}\n");

  let result = runCli(["--project", "--add", "npm run dev"], workspace);
  assert.equal(result.status, 0);

  result = runCli(["--project", "--export", exportFile], workspace);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Exported 1 commands/);

  const payload = JSON.parse(fs.readFileSync(exportFile, "utf8"));
  assert.equal(payload.scope, "project");
  assert.deepEqual(payload.commands.map((entry) => entry.text), ["npm run dev"]);
});

test("cli help displays colored text", () => {
  const workspace = makeWorkspace();
  const result = runCli(["--help"], workspace);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /\x1b\[38;5;/, "expected stdout to contain ANSI color codes");
});
