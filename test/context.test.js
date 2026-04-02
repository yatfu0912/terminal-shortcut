const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const { buildRankContext, findProjectRoot, resolveProjectStoreFile } = require("../src/context");

function makeProjectDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "st-project-"));
}

test("findProjectRoot detects nearest project marker", () => {
  const rootDir = makeProjectDir();
  const nestedDir = path.join(rootDir, "packages", "app");

  fs.mkdirSync(nestedDir, { recursive: true });
  fs.writeFileSync(path.join(rootDir, "package.json"), "{}\n");

  assert.equal(findProjectRoot(nestedDir), rootDir);
  assert.equal(resolveProjectStoreFile(nestedDir), path.join(rootDir, ".st.json"));
});

test("buildRankContext includes project signals and cwd tokens", () => {
  const rootDir = makeProjectDir();
  const nestedDir = path.join(rootDir, "services", "api");

  fs.mkdirSync(nestedDir, { recursive: true });
  fs.writeFileSync(path.join(rootDir, "pyproject.toml"), "[project]\n");
  fs.writeFileSync(path.join(rootDir, "docker-compose.yml"), "services:\n");

  const context = buildRankContext(nestedDir, {
    now: "2026-04-02T00:00:00.000Z",
  });

  assert.equal(context.projectRoot, rootDir);
  assert.equal(context.projectName, path.basename(rootDir));
  assert.deepEqual(context.cwdTokens, ["services", "api"]);
  assert.deepEqual(context.signals, {
    hasDocker: true,
    hasGo: false,
    hasJust: false,
    hasMake: false,
    hasNode: false,
    hasPython: true,
    hasRust: false,
  });
});
