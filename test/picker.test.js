const test = require("node:test");
const assert = require("node:assert/strict");

const { clampSelection, truncateLine, wrapSelection } = require("../src/picker");

test("truncateLine respects the requested width when shortening output", () => {
  assert.equal(truncateLine("terminal-shortcut", 8), "termi...");
  assert.equal(truncateLine("terminal-shortcut", 3), "ter");
  assert.equal(truncateLine("short", 8), "short");
});

test("selection helpers wrap single-step moves and clamp page jumps", () => {
  assert.equal(wrapSelection(0, 3, -1), 2);
  assert.equal(wrapSelection(2, 3, 1), 0);
  assert.equal(clampSelection(4, 10, 8), 9);
  assert.equal(clampSelection(4, 10, -8), 0);
});
