const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const DIRECTORIES_DIR = process.env.ST_DIRECTORIES_DIR || path.join(os.homedir(), ".config", "st");
const DIRECTORIES_FILE = process.env.ST_DIRECTORIES_FILE || path.join(DIRECTORIES_DIR, "directories.json");
const STORE_VERSION = 1;

function nowIso() {
  return new Date().toISOString();
}

function normalizeDate(value, fallbackValue = null) {
  if (!value) {
    return fallbackValue;
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return fallbackValue;
  }

  return date.toISOString();
}

function ensureDirectoriesDir() {
  fs.mkdirSync(DIRECTORIES_DIR, { recursive: true });
}

function defaultDirectoriesStore() {
  return {
    version: STORE_VERSION,
    directories: [],
  };
}

function normalizeDirectory(entry) {
  const dirPath = typeof entry?.path === "string" ? entry.path.trim() : "";

  if (!dirPath) {
    return null;
  }

  const createdAt = normalizeDate(entry.createdAt, nowIso());
  const lastUsedAt = normalizeDate(entry.lastUsedAt, null);
  const useCount = Number.isFinite(entry.useCount) && entry.useCount > 0 ? Math.floor(entry.useCount) : 0;

  return {
    path: dirPath,
    createdAt,
    lastUsedAt,
    useCount,
  };
}

function normalizeDirectoriesStore(store) {
  if (!store || typeof store !== "object") {
    return defaultDirectoriesStore();
  }

  const directories = Array.isArray(store.directories) ? store.directories : [];

  return {
    version: STORE_VERSION,
    directories: directories.map(normalizeDirectory).filter(Boolean),
  };
}

function loadDirectoriesStore() {
  if (!fs.existsSync(DIRECTORIES_FILE)) {
    return defaultDirectoriesStore();
  }

  const raw = fs.readFileSync(DIRECTORIES_FILE, "utf8");

  if (!raw.trim()) {
    return defaultDirectoriesStore();
  }

  try {
    return normalizeDirectoriesStore(JSON.parse(raw));
  } catch (error) {
    console.warn(`Warning: Failed to parse ${DIRECTORIES_FILE}: ${error.message}`);
    return defaultDirectoriesStore();
  }
}

function saveDirectoriesStore(store) {
  ensureDirectoriesDir();
  const normalized = normalizeDirectoriesStore(store);
  const nextContent = `${JSON.stringify(normalized, null, 2)}\n`;
  const tempFile = `${DIRECTORIES_FILE}.${process.pid}.${Date.now()}.tmp`;

  fs.writeFileSync(tempFile, nextContent, "utf8");
  fs.renameSync(tempFile, DIRECTORIES_FILE);
}

function sortDirectories(directories) {
  return [...directories].sort((left, right) => {
    const leftTime = left.lastUsedAt || left.createdAt;
    const rightTime = right.lastUsedAt || right.createdAt;

    if (leftTime !== rightTime) {
      return rightTime.localeCompare(leftTime);
    }

    if ((left.useCount || 0) !== (right.useCount || 0)) {
      return (right.useCount || 0) - (left.useCount || 0);
    }

    return left.path.localeCompare(right.path);
  });
}

module.exports = {
  DIRECTORIES_FILE,
  defaultDirectoriesStore,
  loadDirectoriesStore,
  normalizeDirectory,
  normalizeDirectoriesStore,
  saveDirectoriesStore,
  sortDirectories,
};
