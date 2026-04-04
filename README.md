# terminal-shortcut

English | [繁體中文](./README.zh-TW.md)

`terminal-shortcut` is a lightweight terminal command picker for recurring commands.
You save commands once, press `st`, search with the keyboard, and send the selected command back to your shell prompt for review or execution.

## Why This Exists

Shell history is noisy, aliases are rigid, and project scripts are often scattered.
`terminal-shortcut` gives you a searchable command palette for the terminal, with project awareness and reusable command templates.

## Features

- Search and pick saved commands with an interactive TTY picker
- Insert the selected command back into your `zsh` prompt instead of running it immediately
- Keep both a global command store and a project-local `.st.json` command pack
- Rank results with context-aware scoring based on project type, current directory, recency, and usage count
- Save template commands with variables such as `{{branch}}` or `{{service=api}}`
- Learn commands from `zsh` or `bash` history to avoid manual cold start
- Export or import command packs as portable JSON backups
- Save and quickly navigate to frequently used directories with `st --cd`
- Visualize directory structure with `st --tree [depth]`
- Multi-select items with Space key and batch delete with Delete key
- Delete saved items directly from the picker interface

## Requirements

- Node.js with npm
- `zsh` if you want prompt insertion

Without shell integration, `st --pick` still works, but it prints the selected command to stdout instead of inserting it into the prompt.

## Installation

From the project directory:

```bash
npm link
```

Add shell integration to `~/.zshrc`:

```bash
echo 'eval "$(st --init zsh)"' >> ~/.zshrc
source ~/.zshrc
```

## Quick Start

```bash
st --add "git status"
st --add "npm test"
st --project --add "npm run dev"
st
```

## Usage

### Basic Commands

```bash
st --add "git status"
st --del "git status"
st --list
st --project --list
st --export
st --import backup.json
st --pick
st --help
```

### Interactive Picker

1. Run `st`
2. Type to filter commands
3. Use the arrow keys to move
4. Press `Space` to mark/unmark items for batch operations
5. Press `Enter` to select (or execute batch delete if items are marked)
6. Press `Delete` or `Fn+Backspace` to delete marked items
7. The selected command is inserted back into your `zsh` prompt

Press `Esc` or `Ctrl+C` to cancel.

Extra controls:

- `Ctrl+N` / `Ctrl+P` also move selection
- `Home` / `End` jump to the first or last result
- `PageUp` / `PageDown` jump by one visible page
- `Ctrl+U` clears the current query
- `Space` toggles selection for batch operations
- `Delete` or `Fn+Backspace` deletes all marked items

### Global vs Project Store

Global commands are stored in:

```text
~/.config/st/commands.json
```

Project commands are stored in:

```text
<project-root>/.st.json
```

The project root is detected from the nearest parent directory that contains one of these markers:

- `.st.json`
- `.git`
- `package.json`
- `pyproject.toml`
- `requirements.txt`
- `go.mod`
- `Cargo.toml`
- `Makefile`
- `justfile`
- `docker-compose.yml`
- `docker-compose.yaml`
- `compose.yml`
- `compose.yaml`

Directories are stored globally in:

```text
~/.config/st/directories.json
```

Directory storage tracks usage statistics (useCount, lastUsedAt) to show frequently used directories first.

Examples:

```bash
st --add "git status"
st --project --add "docker compose up -d"
st --global --list
st --project --list
```

When you open the picker, `st` merges project and global commands and prefers project-relevant commands automatically.

### Backup and Restore

Export commands as JSON:

```bash
st --export
st --global --export global-backup.json
st --project --export project-commands.json
```

Import commands back into a store:

```bash
st --import global-backup.json
cat project-commands.json | st --project --import -
```

Behavior:

- `--export` defaults to the merged view unless you pass `--global` or `--project`
- `--import` merges by command text instead of duplicating entries
- Usage counts and timestamps are preserved when available

### Template Variables

You can save reusable commands with placeholders:

```bash
st --add "git checkout {{branch=main}}"
st --project --add "docker logs {{service=api}} --tail {{lines=100}}"
```

When you select a template command, `st` prompts for each variable before sending the final command back to the shell.

Rules:

- Variable syntax is `{{name}}` or `{{name=default}}`
- Variable names must start with a letter
- Repeated variables are prompted once and reused

### Directory Management

Save frequently used directories and navigate to them quickly:

```bash
st --add -d
st --add -d ~/projects/my-app
st --cd
```

The `st --cd` picker shows saved directories with usage statistics and lets you select one to navigate to.

To integrate directory navigation with your shell, add the `st-cd` function to `~/.zshrc`:

```bash
st-cd() {
  local dir=$(st --cd --pick)
  if [ -n "$dir" ]; then
    cd "$dir"
  fi
}
```

Then use `st-cd` to open the picker and change to the selected directory.

You can also visualize directory structure with the tree command:

```bash
st --tree
st --tree 3
st --tree ~/projects/my-app 2
```

The tree command shows the directory structure with configurable depth (default: 2).

## UI Theme

terminal-shortcut features a cyberpunk-inspired interface with:

- **Muted neon colors** - Desaturated teal, purple, and amber for comfortable viewing
- **ASCII art borders** - Decorative headers and dividers
- **Color-coded commands** - Visual hierarchy by command type:
  - Teal: Project-scoped commands
  - Purple: Template commands with variables
  - Amber: Learned commands from history
  - White: Standard commands
- **Styled feedback** - Colored success/error messages with symbols

The theme uses 256-color ANSI codes for terminal compatibility.

### Learn From History

Import frequently used commands from shell history:

```bash
st --learn
st --learn zsh
st --learn bash
st --learn zsh --history-file ~/.zsh_history
st --project --learn
```

Behavior:

- `zsh` is the default shell if `SHELL` is not `zsh` or `bash`
- Only commands that appear at least twice are imported
- `st` commands are skipped during learning
- Imported commands are marked as `history` entries and keep usage statistics

## Screenshots

The picker interface features:
- ASCII art header with tool branding
- Color-coded command list with visual hierarchy
- Styled keyboard shortcuts in footer
- Reverse video selection highlight

Run `st --pick` or just `st` to see the interface.

## Ranking Behavior

`terminal-shortcut` does not rank commands by text match alone.
It also considers:

- Whether the command belongs to the active project store
- Whether the current project looks like Node, Python, Go, Rust, Docker, Make, or Just
- Whether command tokens match the current project name or subdirectory
- How often you used the command
- How recently you used the command

This means `npm`, `docker`, or `pytest` commands tend to rise automatically in the right project context even before you type a long query.

## Environment Variables

- `ST_STORAGE_DIR`
- `ST_STORAGE_FILE`

Use these when you want to override the global storage location.

## Limitations

- Prompt insertion is currently implemented for `zsh` only
- The interactive picker requires a TTY
- History learning currently supports `zsh` and `bash`

## Development

Run tests:

```bash
npm test
```

## License

MIT
