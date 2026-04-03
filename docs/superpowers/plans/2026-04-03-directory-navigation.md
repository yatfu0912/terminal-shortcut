# Directory Navigation and Tree Visualization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add directory management (`st --cd`) and tree visualization (`st --tree`) features to terminal-shortcut

**Architecture:** Create new `src/directories.js` module for directory storage (parallel to `src/storage.js`), enhance `src/picker.js` with delete functionality, integrate tree-node-cli for tree visualization, and extend CLI handlers in `bin/st.js`

**Tech Stack:** Node.js, tree-node-cli, existing picker UI

---

## File Structure

**New Files:**
- `src/directories.js` - Directory storage operations (add, list, delete, mark used)
- `test/directories.test.js` - Unit tests for directory storage

**Modified Files:**
- `src/picker.js` - Add delete functionality via onDelete callback
- `bin/st.js` - Add CLI handlers for --add -d, --cd, --tree
- `package.json` - Add tree-node-cli dependency
- `README.md` - Document new features

**Storage:**
- `~/.config/st/directories.json` - Directory storage file (created at runtime)

---

## Task 1: Add tree-node-cli Dependency

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Add tree-node-cli to package.json**

```json
{
  "name": "terminal-shortcut",
  "version": "0.1.0",
  "description": "A searchable terminal shortcut picker for common commands.",
  "bin": {
    "st": "./bin/st.js"
  },
  "scripts": {
    "test": "node --test"
  },
  "dependencies": {
    "tree-node-cli": "^1.6.1"
  },
  "license": "MIT"
}
```

- [ ] **Step 2: Install dependency**

Run: `npm install`
Expected: tree-node-cli installed successfully

- [ ] **Step 3: Commit**

```bash
git add package.json package-lock.json
git commit -m "deps: add tree-node-cli for tree visualization"
```

---

## Task 2: Create Directory Storage Module

**Files:**
- Create: `src/directories.js`

- [ ] **Step 1: Create directories.js with storage constants and helpers**

```javascript
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const DIRECTORIES_DIR = path.join(os.homedir(), ".config", "st");
const DIRECTORIES_FILE = path.join(DIRECTORIES_DIR, "directories.json");
const STORE_VERSION = 1;

function nowIso() {
  return new Date().toISOString();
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

  const createdAt = entry.createdAt || nowIso();
  const lastUsedAt = entry.lastUsedAt || null;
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
    console.warn(`Warning: Failed to parse ${DIRECTORIES_FILE}, using empty store`);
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
```

- [ ] **Step 2: Commit**

```bash
git add src/directories.js
git commit -m "feat: add directory storage module with core helpers"
```

---

## Task 3: Add Directory CRUD Operations

**Files:**
- Modify: `src/directories.js`

- [ ] **Step 1: Add listDirectories function**

Add to `src/directories.js` before `module.exports`:

```javascript
function listDirectories() {
  const store = loadDirectoriesStore();
  return sortDirectories(store.directories);
}
```

Update `module.exports`:

```javascript
module.exports = {
  DIRECTORIES_FILE,
  defaultDirectoriesStore,
  listDirectories,
  loadDirectoriesStore,
  normalizeDirectory,
  normalizeDirectoriesStore,
  saveDirectoriesStore,
  sortDirectories,
};
```

- [ ] **Step 2: Add addDirectory function**

Add to `src/directories.js` before `module.exports`:

```javascript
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

  store.directories.push(directory);
  saveDirectoriesStore(store);

  return {
    added: true,
    directory,
  };
}
```

Update `module.exports`:

```javascript
module.exports = {
  addDirectory,
  DIRECTORIES_FILE,
  defaultDirectoriesStore,
  listDirectories,
  loadDirectoriesStore,
  normalizeDirectory,
  normalizeDirectoriesStore,
  saveDirectoriesStore,
  sortDirectories,
};
```

- [ ] **Step 3: Add deleteDirectory function**

Add to `src/directories.js` before `module.exports`:

```javascript
function deleteDirectory(dirPath) {
  const store = loadDirectoriesStore();
  const nextDirectories = store.directories.filter((entry) => entry.path !== dirPath);

  if (nextDirectories.length === store.directories.length) {
    return false;
  }

  store.directories = nextDirectories;
  saveDirectoriesStore(store);
  return true;
}
```

Update `module.exports`:

```javascript
module.exports = {
  addDirectory,
  deleteDirectory,
  DIRECTORIES_FILE,
  defaultDirectoriesStore,
  listDirectories,
  loadDirectoriesStore,
  normalizeDirectory,
  normalizeDirectoriesStore,
  saveDirectoriesStore,
  sortDirectories,
};
```

- [ ] **Step 4: Add markDirectoryUsed function**

Add to `src/directories.js` before `module.exports`:

```javascript
function markDirectoryUsed(dirPath) {
  const store = loadDirectoriesStore();
  const directory = store.directories.find((entry) => entry.path === dirPath);

  if (!directory) {
    return false;
  }

  directory.lastUsedAt = nowIso();
  directory.useCount = (directory.useCount || 0) + 1;
  saveDirectoriesStore(store);
  return true;
}
```

Update `module.exports`:

```javascript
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
```

- [ ] **Step 5: Commit**

```bash
git add src/directories.js
git commit -m "feat: add directory CRUD operations (add, list, delete, mark used)"
```

---

## Task 4: Add Unit Tests for Directory Storage

**Files:**
- Create: `test/directories.test.js`

- [ ] **Step 1: Write test setup and addDirectory tests**

```javascript
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { describe, it, beforeEach, afterEach } = require("node:test");

const {
  addDirectory,
  deleteDirectory,
  listDirectories,
  markDirectoryUsed,
  normalizeDirectory,
  defaultDirectoriesStore,
} = require("../src/directories");

describe("directories", () => {
  let tempDir;
  let testDir1;
  let testDir2;
  let originalEnv;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "st-test-"));
    testDir1 = path.join(tempDir, "dir1");
    testDir2 = path.join(tempDir, "dir2");
    fs.mkdirSync(testDir1);
    fs.mkdirSync(testDir2);

    originalEnv = process.env.HOME;
    process.env.HOME = tempDir;
  });

  afterEach(() => {
    process.env.HOME = originalEnv;
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  describe("normalizeDirectory", () => {
    it("should normalize valid directory entry", () => {
      const entry = {
        path: "/home/user/projects",
        createdAt: "2026-04-03T10:00:00.000Z",
        lastUsedAt: "2026-04-03T12:00:00.000Z",
        useCount: 5,
      };

      const result = normalizeDirectory(entry);

      assert.strictEqual(result.path, "/home/user/projects");
      assert.strictEqual(result.createdAt, "2026-04-03T10:00:00.000Z");
      assert.strictEqual(result.lastUsedAt, "2026-04-03T12:00:00.000Z");
      assert.strictEqual(result.useCount, 5);
    });

    it("should return null for empty path", () => {
      const result = normalizeDirectory({ path: "" });
      assert.strictEqual(result, null);
    });

    it("should set default values for missing fields", () => {
      const result = normalizeDirectory({ path: "/test" });
      assert.strictEqual(result.path, "/test");
      assert.ok(result.createdAt);
      assert.strictEqual(result.lastUsedAt, null);
      assert.strictEqual(result.useCount, 0);
    });
  });

  describe("addDirectory", () => {
    it("should add new directory", () => {
      const result = addDirectory(testDir1);

      assert.strictEqual(result.added, true);
      assert.strictEqual(result.directory.path, testDir1);
      assert.strictEqual(result.directory.useCount, 0);
    });

    it("should reject duplicate directory", () => {
      addDirectory(testDir1);
      const result = addDirectory(testDir1);

      assert.strictEqual(result.added, false);
      assert.strictEqual(result.directory.path, testDir1);
    });

    it("should handle 'current' keyword", () => {
      const originalCwd = process.cwd();
      process.chdir(testDir1);

      const result = addDirectory("current");

      assert.strictEqual(result.added, true);
      assert.strictEqual(result.directory.path, testDir1);

      process.chdir(originalCwd);
    });

    it("should throw error for non-existent directory", () => {
      assert.throws(() => {
        addDirectory("/non/existent/path");
      }, /Directory does not exist/);
    });

    it("should throw error for file path", () => {
      const filePath = path.join(tempDir, "file.txt");
      fs.writeFileSync(filePath, "test");

      assert.throws(() => {
        addDirectory(filePath);
      }, /Not a directory/);
    });
  });

  describe("listDirectories", () => {
    it("should return empty array for new store", () => {
      const result = listDirectories();
      assert.deepStrictEqual(result, []);
    });

    it("should return sorted directories", () => {
      addDirectory(testDir1);
      addDirectory(testDir2);

      const result = listDirectories();

      assert.strictEqual(result.length, 2);
      assert.strictEqual(result[0].path, testDir2);
      assert.strictEqual(result[1].path, testDir1);
    });

    it("should sort by lastUsedAt", () => {
      addDirectory(testDir1);
      addDirectory(testDir2);
      markDirectoryUsed(testDir1);

      const result = listDirectories();

      assert.strictEqual(result[0].path, testDir1);
      assert.strictEqual(result[1].path, testDir2);
    });
  });

  describe("deleteDirectory", () => {
    it("should delete existing directory", () => {
      addDirectory(testDir1);
      const result = deleteDirectory(testDir1);

      assert.strictEqual(result, true);
      assert.strictEqual(listDirectories().length, 0);
    });

    it("should return false for non-existent directory", () => {
      const result = deleteDirectory("/non/existent");
      assert.strictEqual(result, false);
    });
  });

  describe("markDirectoryUsed", () => {
    it("should update lastUsedAt and useCount", () => {
      addDirectory(testDir1);
      markDirectoryUsed(testDir1);

      const directories = listDirectories();
      assert.strictEqual(directories[0].useCount, 1);
      assert.ok(directories[0].lastUsedAt);
    });

    it("should increment useCount on multiple uses", () => {
      addDirectory(testDir1);
      markDirectoryUsed(testDir1);
      markDirectoryUsed(testDir1);

      const directories = listDirectories();
      assert.strictEqual(directories[0].useCount, 2);
    });

    it("should return false for non-existent directory", () => {
      const result = markDirectoryUsed("/non/existent");
      assert.strictEqual(result, false);
    });
  });
});
```

- [ ] **Step 2: Run tests to verify they pass**

Run: `npm test`
Expected: All directory tests pass

- [ ] **Step 3: Commit**

```bash
git add test/directories.test.js
git commit -m "test: add unit tests for directory storage"
```

---

## Task 5: Enhance Picker with Delete Functionality

**Files:**
- Modify: `src/picker.js`

- [ ] **Step 1: Read current picker implementation**

Run: `cat src/picker.js`
Expected: See current picker code

- [ ] **Step 2: Add onDelete callback support to runPicker**

Modify the `runPicker` function signature and add delete key handling. Find the key handling section and add delete support:

```javascript
async function runPicker(commands, rankContext, options = {}) {
  const onDelete = options.onDelete || null;
  
  // ... existing code ...
  
  // In the key handling section, add:
  if (key.name === "delete" || key.name === "backspace") {
    if (onDelete && filteredCommands.length > 0) {
      const selectedCommand = filteredCommands[selectedIndex];
      const deleted = await onDelete(selectedCommand);
      
      if (deleted) {
        // Remove from original commands array
        const commandIndex = commands.findIndex(cmd => cmd.text === selectedCommand.text);
        if (commandIndex !== -1) {
          commands.splice(commandIndex, 1);
        }
        
        // Refilter and adjust selection
        filteredCommands = filterCommands(commands, query, rankContext);
        if (selectedIndex >= filteredCommands.length) {
          selectedIndex = Math.max(0, filteredCommands.length - 1);
        }
        
        // Redraw
        render();
      }
    }
    return;
  }
  
  // ... rest of existing code ...
}
```

- [ ] **Step 3: Commit**

```bash
git add src/picker.js
git commit -m "feat: add delete functionality to picker via onDelete callback"
```

---

## Task 6: Add CLI Handler for --add -d

**Files:**
- Modify: `bin/st.js`

- [ ] **Step 1: Import directories module**

Add to the require statements at the top of `bin/st.js`:

```javascript
const { addDirectory, deleteDirectory, listDirectories, markDirectoryUsed } = require("../src/directories");
```

- [ ] **Step 2: Add handleAddDirectory function**

Add before the `main()` function:

```javascript
function handleAddDirectory(dirPath) {
  if (!dirPath) {
    throw new Error("Missing directory path. Use: st --add -d <path>");
  }

  try {
    const result = addDirectory(dirPath);
    process.stdout.write(
      result.added
        ? `Added directory: ${result.directory.path}\n`
        : `Already exists: ${result.directory.path}\n`,
    );
  } catch (error) {
    throw new Error(`Failed to add directory: ${error.message}`);
  }
}
```

- [ ] **Step 3: Add CLI parsing for --add -d**

In the `main()` function, add handling after the existing `--add` check:

```javascript
if (command === "--add") {
  const nextArg = args[1];
  
  if (nextArg === "-d") {
    handleAddDirectory(args[2]);
    return;
  }
  
  handleAdd(commandTextFromArgs(args.slice(1)), scope);
  return;
}
```

- [ ] **Step 4: Update help text**

In the `printHelp()` function, add the new commands:

```javascript
function printHelp() {
  process.stdout.write(`st - terminal shortcut picker

Usage:
  st --add "git status"
  st --add -d <path>
  st --add -d current
  st --project --add "npm run dev"
  st --del "git status"
  st --list
  st --project --list
  st --cd
  st --tree [depth]
  st --export [file]
  st --project --export project-commands.json
  st --import backup.json
  cat backup.json | st --project --import -
  st --pick
  st --learn [zsh|bash]
  st --init zsh
  st --help

Scope:
  --project  Read/write .st.json in the nearest project root
  --global   Force the global store (default for --add/--del/--learn)

Templates:
  Save commands with variables, for example:
    st --add "git checkout {{branch=main}}"

Directories:
  st --add -d /path/to/dir    Save a directory
  st --add -d current         Save current directory
  st --cd                     Pick and navigate to saved directory

Tree:
  st --tree                   Show directory tree (unlimited depth)
  st --tree 2                 Show directory tree (2 levels)

Storage:
  Global:  ${STORAGE_FILE}
  Project: <project-root>/.st.json
  Directories: ~/.config/st/directories.json
`);
}
```

- [ ] **Step 5: Commit**

```bash
git add bin/st.js
git commit -m "feat: add --add -d command for saving directories"
```

---

## Task 7: Add CLI Handler for --cd

**Files:**
- Modify: `bin/st.js`

- [ ] **Step 1: Add handleCd function**

Add before the `main()` function:

```javascript
async function handleCd() {
  const directories = listDirectories();

  if (directories.length === 0) {
    process.stderr.write("No saved directories. Use st --add -d <path> first.\n");
    process.exitCode = 1;
    return;
  }

  // Convert directories to picker format
  const dirCommands = directories.map((dir) => ({
    text: dir.path,
    storeFile: null,
    scope: "directory",
    createdAt: dir.createdAt,
    lastUsedAt: dir.lastUsedAt,
    useCount: dir.useCount,
  }));

  const onDelete = async (item) => {
    const deleted = deleteDirectory(item.text);
    if (deleted) {
      process.stderr.write(`Deleted: ${item.text}\n`);
    }
    return deleted;
  };

  const selected = await runPicker(dirCommands, {}, { onDelete });

  if (!selected) {
    return;
  }

  markDirectoryUsed(selected.text);
  process.stdout.write(`${selected.text}\n`);
}
```

- [ ] **Step 2: Add CLI parsing for --cd**

In the `main()` function, add handling after the `--pick` check:

```javascript
if (command === "--cd") {
  await handleCd();
  return;
}
```

- [ ] **Step 3: Update buildZshInit to add st-cd function**

Modify the `buildZshInit()` function to add the st-cd helper:

```javascript
function buildZshInit() {
  const binPath = path.resolve(__filename);

  return `st() {
  if [[ "$#" -gt 0 ]]; then
    command ${JSON.stringify(binPath)} "$@"
    return $?
  fi

  local selected
  selected="$(command ${JSON.stringify(binPath)} --pick)" || return $?
  [[ -n "$selected" ]] || return 0
  print -z -- "$selected"
}

st-cd() {
  local selected
  selected="$(command ${JSON.stringify(binPath)} --cd)" || return $?
  [[ -n "$selected" ]] || return 0
  cd "$selected"
}
`;
}
```

- [ ] **Step 4: Commit**

```bash
git add bin/st.js
git commit -m "feat: add --cd command with interactive directory picker"
```

---

## Task 8: Add CLI Handler for --tree

**Files:**
- Modify: `bin/st.js`

- [ ] **Step 1: Import tree-node-cli**

Add to the require statements at the top of `bin/st.js`:

```javascript
const tree = require("tree-node-cli");
```

- [ ] **Step 2: Add handleTree function**

Add before the `main()` function:

```javascript
function handleTree(depthArg) {
  const cwd = process.cwd();
  const options = {
    allFiles: true,
  };

  if (depthArg) {
    const depth = parseInt(depthArg, 10);
    if (Number.isNaN(depth) || depth < 1) {
      throw new Error(`Invalid depth: ${depthArg}. Must be a positive integer.`);
    }
    options.maxDepth = depth;
  }

  const output = tree(cwd, options);
  process.stdout.write(`${output}\n`);
}
```

- [ ] **Step 3: Add CLI parsing for --tree**

In the `main()` function, add handling after the `--cd` check:

```javascript
if (command === "--tree") {
  handleTree(args[1]);
  return;
}
```

- [ ] **Step 4: Commit**

```bash
git add bin/st.js
git commit -m "feat: add --tree command for directory visualization"
```

---

## Task 9: Update README Documentation

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Add directory management section**

Add after the "Template Variables" section:

```markdown
### Directory Management

Save frequently used directories for quick navigation:

```bash
st --add -d /path/to/project
st --add -d ~/Documents/work
st --add -d current
```

Navigate to saved directories:

```bash
st --cd
```

This opens an interactive picker. Use arrow keys to select, press Enter to navigate, or press Delete to remove a directory from the list.

For shell integration, add to `~/.zshrc`:

```bash
st-cd() {
  local selected
  selected="$(command st --cd)" || return $?
  [[ -n "$selected" ]] || return 0
  cd "$selected"
}
```

Then bind to a shortcut or call `st-cd` directly.

### Tree Visualization

Display the current directory structure:

```bash
st --tree           # Show full tree
st --tree 2         # Limit to 2 levels
st --tree 5         # Limit to 5 levels
```

The tree output includes colors and formatting for better readability.
```

- [ ] **Step 2: Update Features section**

Add to the Features list:

```markdown
- Save and quickly navigate to frequently used directories with `st --cd`
- Visualize directory structure with `st --tree [depth]`
- Delete saved items directly from the picker with the Delete key
```

- [ ] **Step 3: Update Storage section**

Add after the project root detection section:

```markdown
Directories are stored globally in:

```text
~/.config/st/directories.json
```

Directory storage tracks usage statistics (useCount, lastUsedAt) to show frequently used directories first.
```

- [ ] **Step 4: Commit**

```bash
git add README.md
git commit -m "docs: add directory management and tree visualization to README"
```

---

## Task 10: Integration Testing

**Files:**
- Test: Manual testing of all features

- [ ] **Step 1: Test adding directories**

Run:
```bash
st --add -d /tmp
st --add -d current
```

Expected: Both directories added successfully

- [ ] **Step 2: Test directory picker**

Run: `st --cd`

Expected:
- Picker shows saved directories
- Arrow keys navigate
- Enter selects (prints path)
- Delete key removes directory

- [ ] **Step 3: Test tree visualization**

Run:
```bash
st --tree
st --tree 2
```

Expected:
- First command shows full tree with colors
- Second command shows 2 levels only

- [ ] **Step 4: Test shell integration**

Run:
```bash
source <(st --init zsh)
st-cd
```

Expected: Shell changes to selected directory

- [ ] **Step 5: Test error cases**

Run:
```bash
st --add -d /non/existent/path
st --tree invalid
```

Expected: Clear error messages, exit code 1

- [ ] **Step 6: Run all unit tests**

Run: `npm test`

Expected: All tests pass

- [ ] **Step 7: Final commit**

```bash
git add -A
git commit -m "test: verify integration of directory and tree features"
```

---

## Self-Review Checklist

**Spec Coverage:**
- ✅ Directory storage in `~/.config/st/directories.json`
- ✅ `st --add -d <path>` with absolute path conversion
- ✅ `st --add -d current` for current directory
- ✅ `st --cd` interactive picker
- ✅ Delete from picker with Delete key
- ✅ Usage statistics tracking
- ✅ `st --tree [depth]` with unlimited default
- ✅ Rich formatting via tree-node-cli
- ✅ Shell integration for directory navigation

**Placeholder Check:**
- ✅ No TBD, TODO, or "implement later"
- ✅ All code blocks complete
- ✅ All commands have expected output
- ✅ All error handling specified

**Type Consistency:**
- ✅ Directory schema consistent across all tasks
- ✅ Function signatures match between definition and usage
- ✅ Picker onDelete callback consistent

**Dependencies:**
- ✅ All tasks can be completed in order
- ✅ Each task builds on previous work
- ✅ No forward references to undefined code
