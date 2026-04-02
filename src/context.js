const fs = require("node:fs");
const path = require("node:path");
const process = require("node:process");

const PROJECT_STORE_NAME = ".st.json";
const PROJECT_MARKERS = [
  ".git",
  "package.json",
  "pyproject.toml",
  "requirements.txt",
  "go.mod",
  "Cargo.toml",
  "Makefile",
  "justfile",
  "docker-compose.yml",
  "docker-compose.yaml",
  "compose.yml",
  "compose.yaml",
];

function pathExists(targetPath) {
  return fs.existsSync(targetPath);
}

function tokenizePath(text) {
  return String(text || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/i)
    .map((part) => part.trim())
    .filter(Boolean);
}

function findProjectRoot(startDir = process.cwd(), options = {}) {
  const cwd = path.resolve(startDir);
  const fallbackToCwd = options.fallbackToCwd === true;
  let current = cwd;

  while (true) {
    if (pathExists(path.join(current, PROJECT_STORE_NAME))) {
      return current;
    }

    if (PROJECT_MARKERS.some((marker) => pathExists(path.join(current, marker)))) {
      return current;
    }

    const parent = path.dirname(current);

    if (parent === current) {
      return fallbackToCwd ? cwd : null;
    }

    current = parent;
  }
}

function resolveProjectStoreFile(startDir = process.cwd(), options = {}) {
  const projectRoot = findProjectRoot(startDir, {
    fallbackToCwd: options.createIfMissing === true,
  });

  if (!projectRoot) {
    return null;
  }

  return path.join(projectRoot, PROJECT_STORE_NAME);
}

function detectProjectSignals(projectRoot) {
  if (!projectRoot) {
    return {
      hasNode: false,
      hasPython: false,
      hasGo: false,
      hasRust: false,
      hasDocker: false,
      hasMake: false,
      hasJust: false,
    };
  }

  const hasFile = (name) => pathExists(path.join(projectRoot, name));

  return {
    hasNode: hasFile("package.json"),
    hasPython: hasFile("pyproject.toml") || hasFile("requirements.txt"),
    hasGo: hasFile("go.mod"),
    hasRust: hasFile("Cargo.toml"),
    hasDocker:
      hasFile("docker-compose.yml") ||
      hasFile("docker-compose.yaml") ||
      hasFile("compose.yml") ||
      hasFile("compose.yaml"),
    hasMake: hasFile("Makefile"),
    hasJust: hasFile("justfile"),
  };
}

function buildRankContext(startDir = process.cwd(), options = {}) {
  const cwd = path.resolve(startDir);
  const now = options.now || new Date().toISOString();
  const projectRoot = findProjectRoot(cwd);
  const projectStoreFile = projectRoot ? path.join(projectRoot, PROJECT_STORE_NAME) : null;
  const relativeCwd = projectRoot ? path.relative(projectRoot, cwd) : "";

  return {
    cwd,
    cwdName: path.basename(cwd),
    cwdTokens: tokenizePath(relativeCwd || path.basename(cwd)),
    now,
    projectName: projectRoot ? path.basename(projectRoot) : null,
    projectRoot,
    projectStoreFile,
    relativeCwd,
    signals: detectProjectSignals(projectRoot),
  };
}

module.exports = {
  PROJECT_MARKERS,
  PROJECT_STORE_NAME,
  buildRankContext,
  detectProjectSignals,
  findProjectRoot,
  resolveProjectStoreFile,
  tokenizePath,
};
