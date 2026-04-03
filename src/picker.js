const readline = require("node:readline");

const { filterCommands } = require("./filter");
const { hasTemplateVariables } = require("./template");
const { colorize, getCommandColor, getHeader, getFooter, colors, stripAnsi } = require("./theme");

const ELLIPSIS = "...";
const MAX_VISIBLE_RESULTS = 8;

function truncateLine(text, width) {
  if (width <= 0) {
    return "";
  }

  const visibleText = stripAnsi(text);

  if (visibleText.length <= width) {
    return text;
  }

  if (width <= ELLIPSIS.length) {
    return visibleText.slice(0, width);
  }

  const targetLength = width - ELLIPSIS.length;
  let currentLength = 0;
  let result = "";

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (char === "\x1b") {
      let escapeSeq = char;
      i++;

      while (i < text.length && text[i] !== "m") {
        escapeSeq += text[i];
        i++;
      }

      if (i < text.length) {
        escapeSeq += text[i];
      }

      result += escapeSeq;
      continue;
    }

    if (currentLength >= targetLength) {
      break;
    }

    result += char;
    currentLength++;
  }

  const hasResetCode = text.includes(colors.reset);
  return hasResetCode ? `${result}${ELLIPSIS}${colors.reset}` : `${result}${ELLIPSIS}`;
}

function wrapSelection(selectedIndex, matchCount, delta) {
  if (matchCount <= 0) {
    return 0;
  }

  return (selectedIndex + delta + matchCount) % matchCount;
}

function clampSelection(selectedIndex, matchCount, delta) {
  if (matchCount <= 0) {
    return 0;
  }

  return Math.max(0, Math.min(matchCount - 1, selectedIndex + delta));
}

function formatCommandLabel(command, width) {
  const badges = [];

  if (command.scope === "project") {
    badges.push(colorize("project", colors.gray));
  }

  if (hasTemplateVariables(command.text)) {
    badges.push(colorize("template", colors.gray));
  }

  if (command.source === "history") {
    badges.push(colorize("learned", colors.gray));
  }

  const commandColor = getCommandColor(command);
  const coloredText = colorize(command.text, commandColor);
  const suffix = badges.length > 0 ? ` [${badges.join(", ")}]` : "";
  const fullText = `${coloredText}${suffix}`;

  return truncateLine(fullText, width);
}

function renderPicker({ write, query, matches, selectedIndex, markedItems }) {
  const columns = write.columns || process.stderr.columns || 80;
  const width = Math.max(20, columns - 2);
  const windowStart = Math.max(
    0,
    Math.min(
      selectedIndex - Math.floor(MAX_VISIBLE_RESULTS / 2),
      Math.max(0, matches.length - MAX_VISIBLE_RESULTS),
    ),
  );
  const visibleMatches = matches.slice(windowStart, windowStart + MAX_VISIBLE_RESULTS);

  write.write("\x1b[?25l");
  write.write("\x1b[H\x1b[2J");
  write.write(`${getHeader()}\n`);
  write.write(`${colorize("Search:", colors.teal)} ${colorize(query || "(type to filter)", colors.gray)}\n`);
  write.write(`${colorize("─".repeat(Math.min(width, 50)), colors.teal)}\n`);

  if (visibleMatches.length === 0) {
    write.write(`  ${colorize("No matching commands", colors.gray)}\n`);
  } else {
    visibleMatches.forEach((command, index) => {
      const actualIndex = windowStart + index;
      const isMarked = markedItems && markedItems.has(actualIndex);
      const checkbox = isMarked ? colorize("☑", colors.teal) : "☐";
      const pointer = actualIndex === selectedIndex ? colorize("▸", colors.amber) : " ";
      const line = formatCommandLabel(command, Math.max(10, width - 5));

      if (actualIndex === selectedIndex) {
        write.write(`\x1b[7m${pointer}${checkbox} ${line}\x1b[0m\n`);
        return;
      }

      write.write(`${pointer}${checkbox} ${line}\n`);
    });
  }

  write.write(getFooter());
}

function runPicker(commands, context = {}, options = {}) {
  if (!process.stdin.isTTY || !process.stderr.isTTY) {
    throw new Error("Interactive picker requires a TTY.");
  }

  return new Promise((resolve, reject) => {
    const onDelete = options.onDelete || null;
    let query = "";
    let matches = filterCommands(commands, query, context);
    let selectedIndex = 0;
    let markedItems = new Set();

    const stdin = process.stdin;
    const stderr = process.stderr;
    let settled = false;

    function cleanup() {
      stdin.removeListener("keypress", onKeypress);

      if (stdin.isTTY) {
        stdin.setRawMode(false);
      }

      stdin.pause();
      stderr.write("\x1b[?25h");
      stderr.write("\x1b[?1049l");
      stderr.write("\x1b[2K\r");
    }

    function finish(callback) {
      if (settled) {
        return;
      }

      settled = true;
      cleanup();
      callback();
    }

    function refresh() {
      matches = filterCommands(commands, query, context);

      if (matches.length === 0) {
        selectedIndex = 0;
      } else if (selectedIndex >= matches.length) {
        selectedIndex = matches.length - 1;
      }

      renderPicker({
        write: stderr,
        query,
        matches,
        selectedIndex,
        markedItems,
      });
    }

    async function onKeypress(char, key) {
      if (key?.sequence === "\u0003") {
        finish(() => {
          const error = new Error("Interrupted");
          error.code = "SIGINT";
          reject(error);
        });
        return;
      }

      if (key?.name === "escape") {
        finish(() => resolve(null));
        return;
      }

      if (key?.name === "return") {
        const selected = matches[selectedIndex];
        finish(() => resolve(selected || null));
        return;
      }

      if (key?.name === "space") {
        if (matches.length > 0) {
          if (markedItems.has(selectedIndex)) {
            markedItems.delete(selectedIndex);
          } else {
            markedItems.add(selectedIndex);
          }
          refresh();
        }
        return;
      }

      if (key?.name === "delete" || (key?.name === "backspace" && key?.shift)) {
        if (onDelete && markedItems.size > 0) {
          const itemsToDelete = [];
          for (const index of markedItems) {
            if (index < matches.length) {
              itemsToDelete.push(matches[index]);
            }
          }

          try {
            for (const item of itemsToDelete) {
              const deleted = await onDelete(item);
              if (deleted) {
                const commandIndex = commands.findIndex(
                  cmd => cmd.text === item.text &&
                         cmd.storeFile === item.storeFile
                );

                if (commandIndex !== -1) {
                  commands = commands.filter((_, i) => i !== commandIndex);
                }
              }
            }

            markedItems.clear();
            matches = filterCommands(commands, query, context);
            if (selectedIndex >= matches.length) {
              selectedIndex = Math.max(0, matches.length - 1);
            }

            refresh();
          } catch (error) {
            stderr.write(`\n\x1b[31mError deleting: ${error.message}\x1b[0m\n`);
            setTimeout(() => refresh(), 1500);
          }
        }
        return;
      }

      if (key?.name === "backspace" && !key?.shift) {
        query = query.slice(0, -1);
        selectedIndex = 0;
        refresh();
        return;
      }

      if (key?.ctrl && key?.name === "u") {
        query = "";
        selectedIndex = 0;
        refresh();
        return;
      }

      if (key?.name === "home") {
        if (matches.length > 0) {
          selectedIndex = 0;
          refresh();
        }

        return;
      }

      if (key?.name === "end") {
        if (matches.length > 0) {
          selectedIndex = matches.length - 1;
          refresh();
        }

        return;
      }

      if (key?.name === "pageup") {
        if (matches.length > 0) {
          selectedIndex = clampSelection(selectedIndex, matches.length, -MAX_VISIBLE_RESULTS);
          refresh();
        }

        return;
      }

      if (key?.name === "pagedown") {
        if (matches.length > 0) {
          selectedIndex = clampSelection(selectedIndex, matches.length, MAX_VISIBLE_RESULTS);
          refresh();
        }

        return;
      }

      if (key?.name === "up" || (key?.ctrl && (key?.name === "p" || key?.name === "k"))) {
        if (matches.length > 0) {
          selectedIndex = wrapSelection(selectedIndex, matches.length, -1);
          refresh();
        }

        return;
      }

      if (key?.name === "down" || (key?.ctrl && (key?.name === "n" || key?.name === "j"))) {
        if (matches.length > 0) {
          selectedIndex = wrapSelection(selectedIndex, matches.length, 1);
          refresh();
        }

        return;
      }

      if (key?.ctrl || key?.meta) {
        return;
      }

      if (typeof char === "string" && char >= " " && char !== "\u007f") {
        query += char;
        selectedIndex = 0;
        refresh();
      }
    }

    readline.emitKeypressEvents(stdin);
    stdin.setRawMode(true);
    stdin.resume();
    stderr.write("\x1b[?1049h");
    refresh();
    stdin.on("keypress", onKeypress);
  });
}

module.exports = {
  runPicker,
  clampSelection,
  truncateLine,
  wrapSelection,
  formatCommandLabel,
  renderPicker,
};
