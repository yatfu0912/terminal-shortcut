const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const STORAGE_DIR = process.env.ST_STORAGE_DIR || path.join(os.homedir(), ".config", "st");
const STORAGE_FILE = process.env.ST_STORAGE_FILE || path.join(STORAGE_DIR, "commands.json");
const STORE_VERSION = 2;
const EXPORT_SCHEMA_VERSION = 1;

function nowIso() {
  return new Date().toISOString();
}

function ensureStoreDir(storeFile = STORAGE_FILE) {
  fs.mkdirSync(path.dirname(storeFile), { recursive: true });
}

function defaultStore() {
  return {
    version: STORE_VERSION,
    commands: [],
  };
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

function normalizeCommand(entry) {
  const text = typeof entry?.text === "string" ? entry.text.trim() : "";

  if (!text) {
    return null;
  }

  const createdAt = normalizeDate(entry.createdAt, nowIso());
  const lastUsedAt = normalizeDate(entry.lastUsedAt, null);
  const useCount = Number.isFinite(entry.useCount) && entry.useCount > 0 ? Math.floor(entry.useCount) : 0;
  const source = typeof entry.source === "string" && entry.source.trim() ? entry.source.trim() : "manual";

  return {
    text,
    createdAt,
    lastUsedAt,
    source,
    useCount,
  };
}

function normalizeStore(store) {
  if (!store || typeof store !== "object") {
    return defaultStore();
  }

  const commands = Array.isArray(store.commands) ? store.commands : [];

  return {
    version: STORE_VERSION,
    commands: commands.map(normalizeCommand).filter(Boolean),
  };
}

function parseJsonContent(content, sourceLabel) {
  try {
    return JSON.parse(content);
  } catch (error) {
    throw new Error(`Invalid JSON in ${sourceLabel}: ${error.message}`);
  }
}

function loadStore(storeFile = STORAGE_FILE) {
  if (!fs.existsSync(storeFile)) {
    return defaultStore();
  }

  const raw = fs.readFileSync(storeFile, "utf8");

  if (!raw.trim()) {
    return defaultStore();
  }

  return normalizeStore(parseJsonContent(raw, `store file ${storeFile}`));
}

function saveStore(store, storeFile = STORAGE_FILE) {
  ensureStoreDir(storeFile);
  const normalized = normalizeStore(store);
  const nextContent = `${JSON.stringify(normalized, null, 2)}\n`;
  const tempFile = `${storeFile}.${process.pid}.${Date.now()}.tmp`;

  fs.writeFileSync(tempFile, nextContent, "utf8");
  fs.renameSync(tempFile, storeFile);
}

function sortCommands(commands) {
  return [...commands].sort((left, right) => {
    const leftTime = left.lastUsedAt || left.createdAt;
    const rightTime = right.lastUsedAt || right.createdAt;

    if (leftTime !== rightTime) {
      return rightTime.localeCompare(leftTime);
    }

    if ((left.useCount || 0) !== (right.useCount || 0)) {
      return (right.useCount || 0) - (left.useCount || 0);
    }

    return left.text.localeCompare(right.text);
  });
}

function listCommands(storeFile = STORAGE_FILE, options = {}) {
  const store = loadStore(storeFile);

  return sortCommands(store.commands).map((command) => ({
    ...command,
    projectRoot: options.projectRoot || null,
    scope: options.scope || "global",
    storeFile,
  }));
}

function addCommand(text, storeFile = STORAGE_FILE, options = {}) {
  const commandText = String(text || "").trim();

  if (!commandText) {
    throw new Error("Command cannot be empty.");
  }

  const store = loadStore(storeFile);
  const existing = store.commands.find((entry) => entry.text === commandText);

  if (existing) {
    return {
      added: false,
      command: normalizeCommand({
        ...existing,
        scope: options.scope,
        storeFile,
      }),
    };
  }

  const command = normalizeCommand({
    createdAt: options.createdAt || nowIso(),
    lastUsedAt: options.lastUsedAt || null,
    source: options.source || "manual",
    text: commandText,
    useCount: options.useCount || 0,
  });

  store.commands.push(command);
  saveStore(store, storeFile);

  return {
    added: true,
    command: {
      ...command,
      projectRoot: options.projectRoot || null,
      scope: options.scope || "global",
      storeFile,
    },
  };
}

function deleteCommand(text, storeFile = STORAGE_FILE) {
  const commandText = String(text || "").trim();

  if (!commandText) {
    throw new Error("Command cannot be empty.");
  }

  const store = loadStore(storeFile);
  const nextCommands = store.commands.filter((entry) => entry.text !== commandText);

  if (nextCommands.length === store.commands.length) {
    return false;
  }

  store.commands = nextCommands;
  saveStore(store, storeFile);
  return true;
}

function mergeImportedCommand(existing, incoming) {
  existing.useCount = Math.max(existing.useCount || 0, incoming.useCount || 0);
  existing.source = existing.source || incoming.source || "manual";

  const nextLastUsedAt = normalizeDate(incoming.lastUsedAt, null);

  if (nextLastUsedAt && (!existing.lastUsedAt || nextLastUsedAt > existing.lastUsedAt)) {
    existing.lastUsedAt = nextLastUsedAt;
  }

  const nextCreatedAt = normalizeDate(incoming.createdAt, existing.createdAt);

  if (nextCreatedAt && (!existing.createdAt || nextCreatedAt < existing.createdAt)) {
    existing.createdAt = nextCreatedAt;
  }
}

function importCommands(commands, storeFile = STORAGE_FILE) {
  const store = loadStore(storeFile);
  let added = 0;
  let updated = 0;

  commands.forEach((entry) => {
    const normalized = normalizeCommand(entry);

    if (!normalized) {
      return;
    }

    const existing = store.commands.find((command) => command.text === normalized.text);

    if (!existing) {
      store.commands.push(normalized);
      added += 1;
      return;
    }

    const before = JSON.stringify(existing);
    mergeImportedCommand(existing, normalized);

    if (JSON.stringify(existing) !== before) {
      updated += 1;
    }
  });

  saveStore(store, storeFile);

  return {
    added,
    total: commands.length,
    updated,
  };
}

function createExportPayload(commands, options = {}) {
  return {
    commands: commands.map(normalizeCommand).filter(Boolean),
    exportedAt: options.exportedAt || nowIso(),
    schemaVersion: EXPORT_SCHEMA_VERSION,
    scope: options.scope || "merged",
  };
}

function parseImportedCommands(input, options = {}) {
  const sourceLabel = options.sourceLabel || "import data";
  const payload = typeof input === "string" ? parseJsonContent(input, sourceLabel) : input;
  const commands = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.commands)
      ? payload.commands
      : null;

  if (!commands) {
    throw new Error(
      `Unsupported import format in ${sourceLabel}. Expected a command array or an object with a commands array.`,
    );
  }

  return commands.map(normalizeCommand).filter(Boolean);
}

function markCommandUsed(text, storeFile = STORAGE_FILE) {
  const commandText = String(text || "").trim();

  if (!commandText) {
    return false;
  }

  const store = loadStore(storeFile);
  const command = store.commands.find((entry) => entry.text === commandText);

  if (!command) {
    return false;
  }

  command.lastUsedAt = nowIso();
  command.useCount = (command.useCount || 0) + 1;
  saveStore(store, storeFile);
  return true;
}

function mergeCommandCollections(commandCollections) {
  const merged = new Map();

  commandCollections.forEach((commands) => {
    commands.forEach((command) => {
      if (!merged.has(command.text)) {
        merged.set(command.text, { ...command });
        return;
      }

      const existing = merged.get(command.text);
      existing.useCount = Math.max(existing.useCount || 0, command.useCount || 0);

      const existingTime = existing.lastUsedAt || existing.createdAt || "";
      const commandTime = command.lastUsedAt || command.createdAt || "";

      if (commandTime > existingTime) {
        existing.lastUsedAt = command.lastUsedAt;
        existing.createdAt = command.createdAt;
      }
    });
  });

  return [...merged.values()];
}

module.exports = {
  STORAGE_DIR,
  STORAGE_FILE,
  STORE_VERSION,
  addCommand,
  defaultStore,
  deleteCommand,
  importCommands,
  listCommands,
  loadStore,
  markCommandUsed,
  mergeCommandCollections,
  createExportPayload,
  normalizeStore,
  parseImportedCommands,
  saveStore,
  sortCommands,
};
