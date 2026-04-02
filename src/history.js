const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const process = require("node:process");

function detectShell(shellPath = process.env.SHELL || "") {
  const shellName = path.basename(shellPath).toLowerCase();

  if (shellName === "bash" || shellName === "zsh") {
    return shellName;
  }

  return "zsh";
}

function defaultHistoryFile(shell = detectShell()) {
  return path.join(os.homedir(), shell === "bash" ? ".bash_history" : ".zsh_history");
}

function normalizeHistoryCommand(text) {
  return String(text || "").trim();
}

function shouldSkipHistoryCommand(text) {
  return text === "st" || text.startsWith("st ");
}

function parseBashHistory(content) {
  return String(content || "")
    .split(/\r?\n/)
    .map((line) => ({
      text: normalizeHistoryCommand(line),
      lastUsedAt: null,
    }))
    .filter((entry) => entry.text.length > 0);
}

function parseZshHistory(content) {
  return String(content || "")
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();

      if (!trimmed) {
        return null;
      }

      const extendedMatch = trimmed.match(/^: (\d+):\d+;(.*)$/);

      if (!extendedMatch) {
        return {
          text: normalizeHistoryCommand(trimmed),
          lastUsedAt: null,
        };
      }

      return {
        text: normalizeHistoryCommand(extendedMatch[2]),
        lastUsedAt: new Date(Number(extendedMatch[1]) * 1000).toISOString(),
      };
    })
    .filter((entry) => entry && entry.text.length > 0);
}

function aggregateHistoryEntries(entries, options = {}) {
  const minCount = Number.isInteger(options.minCount) ? options.minCount : 2;
  const limit = Number.isInteger(options.limit) ? options.limit : 200;
  const commands = new Map();

  entries.forEach((entry) => {
    const text = normalizeHistoryCommand(entry.text);

    if (!text || shouldSkipHistoryCommand(text)) {
      return;
    }

    const existing = commands.get(text) || {
      text,
      createdAt: entry.lastUsedAt || null,
      lastUsedAt: entry.lastUsedAt || null,
      source: "history",
      useCount: 0,
    };

    existing.useCount += 1;

    if (entry.lastUsedAt && (!existing.lastUsedAt || entry.lastUsedAt > existing.lastUsedAt)) {
      existing.lastUsedAt = entry.lastUsedAt;
    }

    if (!existing.createdAt && entry.lastUsedAt) {
      existing.createdAt = entry.lastUsedAt;
    }

    commands.set(text, existing);
  });

  return [...commands.values()]
    .filter((entry) => entry.useCount >= minCount)
    .sort((left, right) => {
      if (left.useCount !== right.useCount) {
        return right.useCount - left.useCount;
      }

      const leftTime = left.lastUsedAt || left.createdAt || "";
      const rightTime = right.lastUsedAt || right.createdAt || "";

      if (leftTime === rightTime) {
        return left.text.localeCompare(right.text);
      }

      return rightTime.localeCompare(leftTime);
    })
    .slice(0, limit);
}

function loadHistoryEntries(options = {}) {
  const shell = options.shell || detectShell(options.shellPath);
  const historyFile = options.historyFile || defaultHistoryFile(shell);

  if (!fs.existsSync(historyFile)) {
    throw new Error(`History file not found: ${historyFile}`);
  }

  const content = fs.readFileSync(historyFile, "utf8");

  return shell === "bash" ? parseBashHistory(content) : parseZshHistory(content);
}

module.exports = {
  aggregateHistoryEntries,
  defaultHistoryFile,
  detectShell,
  loadHistoryEntries,
  normalizeHistoryCommand,
  parseBashHistory,
  parseZshHistory,
  shouldSkipHistoryCommand,
};
