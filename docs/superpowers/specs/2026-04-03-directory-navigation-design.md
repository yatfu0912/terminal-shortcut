# Directory Navigation and Tree Visualization Design

**Date:** 2026-04-03  
**Status:** Approved

## Overview

Add two new features to terminal-shortcut:
1. **Directory Management** (`st --cd`) - Save and quickly navigate to frequently used directories
2. **Tree Visualization** (`st --tree [depth]`) - Display folder structure with configurable depth

## Requirements

### Directory Management
- Save directories globally in `~/.config/st/directories.json`
- Support `st --add -d <path>` to save directories (converts to absolute path)
- Support `st --add -d current` to save current working directory
- Interactive picker (`st --cd`) to select and navigate to saved directories
- Delete directories from picker using Delete key
- Track usage statistics (useCount, lastUsedAt) for intelligent sorting

### Tree Visualization
- Display directory tree from current working directory
- Default to unlimited depth when no parameter specified
- Support `st --tree <depth>` to limit tree depth (e.g., `st --tree 2`)
- Use rich formatting with colors via `tree-node-cli` package

## Architecture

### Module Structure

```
src/
  directories.js    (new) - Directory storage operations
  storage.js        (existing) - Command storage
  picker.js         (modified) - Add delete functionality
bin/
  st.js            (modified) - Add CLI handlers for new features
```

### Data Model

**Directory Storage Schema** (`~/.config/st/directories.json`):
```json
{
  "version": 1,
  "directories": [
    {
      "path": "/absolute/path/to/directory",
      "createdAt": "2026-04-03T10:30:00.000Z",
      "lastUsedAt": "2026-04-03T12:45:00.000Z",
      "useCount": 5
    }
  ]
}
```

## Components

### 1. Directory Storage Module (`src/directories.js`)

Provides directory storage operations following the same patterns as `src/storage.js`:

**Functions:**
- `addDirectory(path)` - Add directory to store
  - Converts relative paths to absolute using `path.resolve()`
  - Handles special keyword "current" by resolving to `process.cwd()`
  - Rejects duplicates (returns existing entry)
  - Creates storage directory if missing
  
- `listDirectories()` - Return sorted array of directories
  - Sort by lastUsedAt (most recent first)
  - Secondary sort by useCount (most used first)
  - Tertiary sort by path (alphabetical)
  
- `deleteDirectory(path)` - Remove directory from store
  - Returns true if deleted, false if not found
  
- `markDirectoryUsed(path)` - Update usage statistics
  - Increments useCount
  - Updates lastUsedAt to current timestamp

**Storage Location:**
- Global: `~/.config/st/directories.json`
- Uses same atomic write pattern as commands (temp file + rename)

### 2. Picker Enhancement (`src/picker.js`)

Add delete functionality to existing picker:

**New Feature:**
- Listen for Delete or Backspace key press
- When pressed on selected item, remove it from the list
- Call appropriate delete function based on item type (command vs directory)
- Update display immediately without closing picker
- No confirmation prompt (direct deletion for speed)

**Implementation:**
- Add `onDelete` callback parameter to `runPicker()`
- Caller provides delete handler function
- Picker handles key binding and UI update

### 3. CLI Integration (`bin/st.js`)

**New Command Handlers:**

1. `handleAddDirectory(path)`
   - Parse path argument
   - Handle "current" keyword
   - Call `addDirectory()`
   - Print confirmation message

2. `handleCd()`
   - Load directories via `listDirectories()`
   - Show picker with delete support
   - On selection: mark directory used, output path
   - Shell integration handles actual `cd`

3. `handleTree(depth)`
   - Parse optional depth parameter
   - Execute `tree-node-cli` with appropriate options
   - Default to unlimited depth if not specified

**Shell Integration (zsh):**

Extend `buildZshInit()` to add `st-cd` function:
```bash
st-cd() {
  local selected
  selected="$(command st --cd)" || return $?
  [[ -n "$selected" ]] || return 0
  cd "$selected"
}
```

Users can bind this to a shortcut or call directly.

### 4. Tree Visualization

**Implementation:**
- Add `tree-node-cli` as dependency in `package.json`
- Use programmatic API to generate tree output
- Pass depth parameter to limit levels
- Output to stdout with colors enabled

**Command Examples:**
```bash
st --tree           # Full tree
st --tree 2         # 2 levels deep
st --tree 5         # 5 levels deep
```

## CLI Commands Summary

| Command | Description |
|---------|-------------|
| `st --add -d <path>` | Add directory (converts to absolute path) |
| `st --add -d current` | Add current working directory |
| `st --cd` | Interactive picker to navigate to saved directory |
| `st --tree [depth]` | Display directory tree (default: unlimited) |

## Error Handling

- Invalid paths in `--add -d`: Print error, exit code 1
- Empty directory list in `--cd`: Print "No saved directories", exit code 1
- Invalid depth in `--tree`: Print error, exit code 1
- Non-existent saved directory: Remove from list automatically on next access
- Storage file corruption: Fall back to empty store, log warning

## Testing Strategy

**Unit Tests:**
- `test/directories.test.js` - Storage operations (add, list, delete, mark used)
- `test/picker.test.js` - Delete functionality in picker

**Integration Tests:**
- `test/cli.test.js` - CLI command parsing and execution
- Test `--add -d` with various paths
- Test `--add -d current` resolves correctly
- Test `--tree` with and without depth parameter

**Manual Testing:**
- Verify picker delete works correctly
- Verify shell integration changes directory
- Verify tree output formatting

## Dependencies

**New:**
- `tree-node-cli` - Rich tree visualization with colors

**Existing:**
- Node.js built-ins: `fs`, `path`, `os`, `readline`

## Migration

No migration needed - this is a new feature with separate storage file.

## Future Enhancements (Out of Scope)

- Directory aliases/labels
- Project-local directory storage
- Fuzzy search in directory picker
- Recent directories auto-learning
- Directory bookmarks with tags
