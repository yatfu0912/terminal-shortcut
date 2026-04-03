const { test, describe } = require("node:test");
const assert = require("node:assert");
const { colors, colorize, getHeader, getCommandColor, getFooter } = require("../src/theme");

describe("colors", () => {
  test("should export muted cyberpunk palette", () => {
    assert.strictEqual(colors.teal, "\x1b[38;5;80m");
    assert.strictEqual(colors.purple, "\x1b[38;5;141m");
    assert.strictEqual(colors.amber, "\x1b[38;5;215m");
    assert.strictEqual(colors.red, "\x1b[38;5;204m");
    assert.strictEqual(colors.dark, "\x1b[38;5;235m");
    assert.strictEqual(colors.reset, "\x1b[0m");
  });
});

describe("colorize", () => {
  test("should wrap text with color codes", () => {
    const result = colorize("hello", colors.teal);
    assert.strictEqual(result, "\x1b[38;5;80mhello\x1b[0m");
  });

  test("should handle empty text", () => {
    const result = colorize("", colors.purple);
    assert.strictEqual(result, "\x1b[38;5;141m\x1b[0m");
  });
});

describe("getHeader", () => {
  test("should return cyberpunk-styled header", () => {
    const header = getHeader();
    assert(header.includes("╔"));
    assert(header.includes("╗"));
    assert(header.includes("ST"));
    assert(header.includes("\x1b[38;5;80m")); // Contains teal color
  });
});

describe("getCommandColor", () => {
  test("should return teal for project scope", () => {
    const color = getCommandColor({ scope: "project" });
    assert.strictEqual(color, "\x1b[38;5;80m");
  });

  test("should return purple for templates", () => {
    const color = getCommandColor({ text: "git checkout {{branch}}" });
    assert.strictEqual(color, "\x1b[38;5;141m");
  });

  test("should return amber for learned commands", () => {
    const color = getCommandColor({ source: "history" });
    assert.strictEqual(color, "\x1b[38;5;215m");
  });

  test("should return white for default", () => {
    const color = getCommandColor({});
    assert.strictEqual(color, "\x1b[38;5;255m");
  });
});

describe("getFooter", () => {
  test("should return styled footer with keybindings", () => {
    const footer = getFooter();
    assert(footer.includes("↑↓"));
    assert(footer.includes("Enter"));
    assert(footer.includes("Esc"));
    assert(footer.includes("\x1b[38;5;80m")); // Contains color codes
  });
});
