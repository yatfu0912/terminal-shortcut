const test = require("node:test");
const assert = require("node:assert/strict");

const { clampSelection, truncateLine, wrapSelection, formatCommandLabel, renderPicker } = require("../src/picker");
const { colors } = require("../src/theme");

test("truncateLine respects the requested width when shortening output", () => {
  assert.equal(truncateLine("terminal-shortcut", 8), "termi...");
  assert.equal(truncateLine("terminal-shortcut", 3), "ter");
  assert.equal(truncateLine("short", 8), "short");
});

test("truncateLine handles ANSI escape codes correctly", () => {
  const coloredText = `${colors.teal}npm run dev${colors.reset}`;
  const result = truncateLine(coloredText, 8);

  // Should truncate to "npm r..." (8 visible chars including ellipsis) with ANSI codes preserved
  assert.match(result, /\x1b\[38;5;80m/);
  assert.match(result, /npm r\.\.\./);
  assert.match(result, /\x1b\[0m/);
});

test("truncateLine measures visible length excluding ANSI codes", () => {
  const coloredText = `${colors.purple}git checkout {{branch}}${colors.reset}`;
  const result = truncateLine(coloredText, 15);

  // Should truncate to "git checkout..." (15 visible chars)
  assert.match(result, /\x1b\[38;5;141m/);
  assert.match(result, /git checkout\.\.\./);
});

test("selection helpers wrap single-step moves and clamp page jumps", () => {
  assert.equal(wrapSelection(0, 3, -1), 2);
  assert.equal(wrapSelection(2, 3, 1), 0);
  assert.equal(clampSelection(4, 10, 8), 9);
  assert.equal(clampSelection(4, 10, -8), 0);
});

test("formatCommandLabel applies teal color for project commands", () => {
  const projectCmd = { text: "npm run dev", scope: "project" };
  const result = formatCommandLabel(projectCmd, 50);
  assert.match(result, /\x1b\[38;5;80m/);
});

test("formatCommandLabel applies purple color for templates", () => {
  const templateCmd = { text: "git checkout {{branch}}" };
  const result = formatCommandLabel(templateCmd, 50);
  assert.match(result, /\x1b\[38;5;141m/);
});

test("formatCommandLabel applies amber color for learned commands", () => {
  const learnedCmd = { text: "ls -la", source: "history" };
  const result = formatCommandLabel(learnedCmd, 50);
  assert.match(result, /\x1b\[38;5;215m/);
});

test("renderPicker renders header with ASCII art", () => {
  const mockWrite = {
    write: function(text) {
      this.output = (this.output || "") + text;
    },
    columns: 80,
    output: "",
  };

  renderPicker({
    write: mockWrite,
    query: "",
    matches: [],
    selectedIndex: 0,
  });

  assert.match(mockWrite.output, /╔/);
  assert.match(mockWrite.output, /ST/);
});

test("renderPicker renders footer with styled keybindings", () => {
  const mockWrite = {
    write: function(text) {
      this.output = (this.output || "") + text;
    },
    columns: 80,
    output: "",
  };

  renderPicker({
    write: mockWrite,
    query: "",
    matches: [],
    selectedIndex: 0,
  });

  assert.match(mockWrite.output, /↑↓/);
  assert.match(mockWrite.output, /Enter/);
});
