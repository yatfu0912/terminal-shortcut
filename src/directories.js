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

function listDirectories() {
  const store = loadDirectoriesStore();
  return sortDirectories(store.directories);
}

function addDirectory(inputPath) {
  const resolvedPath = inputPath === "current" ? process.cwd() : path.resolve(inputPath);

  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`Directory does not exist: ${resolvedPath}`);
  }

  const stats = fs.statSync(resolvedPath);
  if (!stats.isDirectory()) {
    throw new Error(`Not a directory: ${resolvedPath}`);
  }

  const store = loadDirectoriesStore();
  const existing = store.directories.find((entry) => entry.path === resolvedPath);

  if (existing) {
    return {
      added: false,
      directory: existing,
    };
  }

  const directory = normalizeDirectory({
    path: resolvedPath,
    createdAt: nowIso(),
    lastUsedAt: null,
    useCount: 0,
  });

  const nextDirectories = [...store.directories, directory];
  saveDirectoriesStore({ ...store, directories: nextDirectories });

  return {
    added: true,
    directory,
  };
}

function deleteDirectory(dirPath) {
  const store = loadDirectoriesStore();
  const nextDirectories = store.directories.filter((entry) => entry.path !== dirPath);

  if (nextDirectories.length === store.directories.length) {
    return false;
  }

  saveDirectoriesStore({ ...store, directories: nextDirectories });
  return true;
}

function markDirectoryUsed(dirPath) {
  const store = loadDirectoriesStore();
  const index = store.directories.findIndex((entry) => entry.path === dirPath);

  if (index === -1) {
    return false;
  }

  const updatedDirectory = {
    ...store.directories[index],
    lastUsedAt: nowIso(),
    useCount: (store.directories[index].useCount || 0) + 1,
  };

  const nextDirectories = [
    ...store.directories.slice(0, index),
    updatedDirectory,
    ...store.directories.slice(index + 1),
  ];

  saveDirectoriesStore({ ...store, directories: nextDirectories });
  return true;
}

module.exports = {
  addDirectory,
  deleteDirectory,
  DIRECTORIES_FILE,
  defaultDirectoriesStore,
  listDirectories,
  loadDirectoriesStore,
  markDirectoryUsed,
  normalizeDirectory,
  normalizeDirectoriesStore,
  saveDirectoriesStore,
  sortDirectories,
};
