#!/usr/bin/env node

const fs = require("node:fs");
const path = require("node:path");
const process = require("node:process");
const readline = require("node:readline");
const { tree } = require("tree-node-cli");

const { buildRankContext, resolveProjectStoreFile } = require("../src/context");
const { addDirectory, deleteDirectory, listDirectories, markDirectoryUsed } = require("../src/directories");
const { aggregateHistoryEntries, detectShell, loadHistoryEntries } = require("../src/history");
const { runPicker } = require("../src/picker");
const { extractTemplateVariables, fillTemplateVariables } = require("../src/template");
const { colorize, colors } = require("../src/theme");
const {
  STORAGE_FILE,
  addCommand,
  createExportPayload,
  deleteCommand,
  importCommands,
  listCommands,
  markCommandUsed,
  mergeCommandCollections,
  parseImportedCommands,
} = require("../src/storage");

function printHelp() {
  const header = colorize("ST - TERMINAL SHORTCUT", colors.teal);
  const section = (title) => colorize(title, colors.purple);
  const command = (cmd) => colorize(cmd, colors.amber);
  const desc = (text) => colorize(text, colors.gray);

  process.stdout.write(`${header}

${section("Usage:")}
  ${command("st --add")} ${desc('"git status"')}
  ${command("st --add -d")} ${desc("~/projects/my-app")}
  ${command("st --project --add")} ${desc('"npm run dev"')}
  ${command("st --del")} ${desc('"git status"')}
  ${command("st --list")}
  ${command("st --project --list")}
  ${command("st --export")} ${desc("[file]")}
  ${command("st --project --export")} ${desc("project-commands.json")}
  ${command("st --import")} ${desc("backup.json")}
  ${command("cat backup.json | st --project --import -")}
  ${command("st --pick")}
  ${command("st --learn")} ${desc("[zsh|bash]")}
  ${command("st --init")} ${desc("zsh")}
  ${command("st --help")}

${section("Scope:")}
  ${command("--project")}  ${desc("Read/write .st.json in the nearest project root")}
  ${command("--global")}   ${desc("Force the global store (default for --add/--del/--learn)")}

${section("Templates:")}
  ${desc("Save commands with variables, for example:")}
    ${command('st --add "git checkout {{branch=main}}"')}

${section("Directories:")}
  ${command("st --add -d /path/to/dir")}    ${desc("Save a directory")}
  ${command("st --add -d current")}         ${desc("Save current directory")}
  ${command("st --cd")}                     ${desc("Pick and navigate to saved directory")}

${section("Tree:")}
  ${command("st --tree")}                   ${desc("Show directory tree (unlimited depth)")}
  ${command("st --tree 2")}                 ${desc("Show directory tree (2 levels)")}

${section("Storage:")}
  ${desc("Global:")}  ${STORAGE_FILE}
  ${desc("Project:")} <project-root>/.st.json
`);
}

function parseCliArgs(args) {
  const options = {
    historyFile: null,
    scope: null,
  };
  const remaining = [];

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];

    if (argument === "--project") {
      options.scope = "project";
      continue;
    }

    if (argument === "--global") {
      options.scope = "global";
      continue;
    }

    if (argument === "--history-file") {
      const historyFile = args[index + 1];

      if (!historyFile) {
        throw new Error("Missing value for --history-file");
      }

      options.historyFile = historyFile;
      index += 1;
      continue;
    }

    remaining.push(argument);
  }

  return {
    options,
    remaining,
  };
}

function commandTextFromArgs(args) {
  return args.join(" ").trim();
}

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

function resolveStoreTarget(scope, cwd, options = {}) {
  if (scope === "project") {
    const storeFile = resolveProjectStoreFile(cwd, {
      createIfMissing: options.allowProjectFallback === true,
    });

    if (!storeFile) {
      return null;
    }

    return {
      label: "project",
      projectRoot: path.dirname(storeFile),
      scope: "project",
      storeFile,
    };
  }

  return {
    label: "global",
    projectRoot: null,
    scope: "global",
    storeFile: STORAGE_FILE,
  };
}

function collectCommands(cwd) {
  const rankContext = buildRankContext(cwd);
  const projectTarget = resolveStoreTarget("project", cwd);
  const projectCommands = projectTarget
    ? listCommands(projectTarget.storeFile, {
        projectRoot: projectTarget.projectRoot,
        scope: "project",
      })
    : [];
  const globalCommands = listCommands(STORAGE_FILE, { scope: "global" });

  return {
    commands: mergeCommandCollections([projectCommands, globalCommands]),
    rankContext,
  };
}

function createQuestionInterface() {
  return readline.createInterface({
    input: process.stdin,
    output: process.stderr,
    terminal: true,
  });
}

function askQuestion(rl, prompt) {
  return new Promise((resolve, reject) => {
    const onSigint = () => {
      const error = new Error("Interrupted");
      error.code = "SIGINT";
      cleanup();
      reject(error);
    };

    const cleanup = () => {
      rl.removeListener("SIGINT", onSigint);
    };

    rl.once("SIGINT", onSigint);
    rl.question(prompt, (answer) => {
      cleanup();
      resolve(answer);
    });
  });
}

async function fillSelectedCommand(commandText) {
  const variables = extractTemplateVariables(commandText);

  if (variables.length === 0) {
    return commandText;
  }

  const rl = createQuestionInterface();
  const values = {};

  try {
    for (const variable of variables) {
      const promptSuffix = variable.defaultValue ? ` [${variable.defaultValue}]` : "";
      const answer = (await askQuestion(rl, `Value for ${variable.name}${promptSuffix}: `)).trim();

      if (!answer && !variable.defaultValue) {
        throw new Error(`Template value required: ${variable.name}`);
      }

      values[variable.name] = answer || variable.defaultValue;
    }
  } finally {
    rl.close();
  }

  return fillTemplateVariables(commandText, values);
}

async function handlePick() {
  const { commands, rankContext } = collectCommands(process.cwd());

  if (commands.length === 0) {
    process.stderr.write(`${colorize("No saved commands.", colors.red)} Use ${colorize("st --add", colors.amber)} first.\n`);
    process.exitCode = 1;
    return;
  }

  const onDelete = async (item) => {
    const deleted = deleteCommand(item.text, item.storeFile);
    if (deleted) {
      process.stderr.write(`${colorize("✓", colors.teal)} Deleted: ${colorize(item.text, colors.white)}\n`);
    }
    return deleted;
  };

  const selected = await runPicker(commands, rankContext, { onDelete });

  if (!selected) {
    return;
  }

  const resolvedCommand = await fillSelectedCommand(selected.text);
  markCommandUsed(selected.text, selected.storeFile);
  process.stdout.write(`${resolvedCommand}\n`);
}

function handleList(scope) {
  const commands = getCommandsForScope(scope);
  process.stdout.write(`${commands.map((entry) => entry.text).join("\n")}${commands.length ? "\n" : ""}`);
}

function getCommandsForScope(scope) {
  if (scope === "project") {
    const target = resolveStoreTarget("project", process.cwd(), {
      allowProjectFallback: true,
    });

    return target
      ? listCommands(target.storeFile, {
          projectRoot: target.projectRoot,
          scope: "project",
        })
      : [];
  }

  if (scope === "global") {
    return listCommands(STORAGE_FILE, { scope: "global" });
  }

  return collectCommands(process.cwd()).commands;
}

function handleAdd(commandText, scope) {
  const target = resolveStoreTarget(scope || "global", process.cwd(), {
    allowProjectFallback: true,
  });

  if (!target) {
    throw new Error("Unable to resolve project store.");
  }

  const result = addCommand(commandText, target.storeFile, {
    projectRoot: target.projectRoot,
    scope: target.scope,
  });

  process.stdout.write(
    result.added
      ? `${colorize("✓", colors.teal)} Added (${target.label}): ${colorize(result.command.text, colors.white)}\n`
      : `${colorize("○", colors.gray)} Already exists (${target.label}): ${colorize(result.command.text, colors.white)}\n`,
  );
}

function handleDelete(commandText, scope) {
  const target = resolveStoreTarget(scope || "global", process.cwd(), {
    allowProjectFallback: true,
  });

  if (!target) {
    throw new Error("Unable to resolve project store.");
  }

  const removed = deleteCommand(commandText, target.storeFile);
  process.stdout.write(
    removed
      ? `${colorize("✓", colors.teal)} Deleted (${target.label}): ${colorize(commandText, colors.white)}\n`
      : `${colorize("✗", colors.red)} Not found (${target.label}): ${colorize(commandText, colors.white)}\n`,
  );
  process.exitCode = removed ? 0 : 1;
}

function handleLearn(scope, shellName, historyFile) {
  const target = resolveStoreTarget(scope || "global", process.cwd(), {
    allowProjectFallback: true,
  });

  if (!target) {
    throw new Error("Unable to resolve project store.");
  }

  const shell = shellName || detectShell();
  const historyEntries = loadHistoryEntries({
    historyFile,
    shell,
  });
  const commands = aggregateHistoryEntries(historyEntries);

  if (commands.length === 0) {
    process.stdout.write(`No commands met the learning threshold in ${shell} history.\n`);
    return;
  }

  const result = importCommands(commands, target.storeFile);
  process.stdout.write(
    `Learned ${commands.length} commands from ${shell} history into the ${target.label} store (${result.added} added, ${result.updated} updated).\n`,
  );
}

function readImportContent(sourcePath) {
  if (sourcePath === "-") {
    return fs.readFileSync(process.stdin.fd, "utf8");
  }

  return fs.readFileSync(path.resolve(process.cwd(), sourcePath), "utf8");
}

function handleExport(scope, outputFile) {
  const normalizedScope = scope || "merged";
  const commands = getCommandsForScope(normalizedScope);
  const payload = createExportPayload(commands, {
    scope: normalizedScope,
  });
  const content = `${JSON.stringify(payload, null, 2)}\n`;

  if (outputFile && outputFile !== "-") {
    const destination = path.resolve(process.cwd(), outputFile);
    fs.writeFileSync(destination, content, "utf8");
    process.stdout.write(`Exported ${payload.commands.length} commands to ${destination}\n`);
    return;
  }

  process.stdout.write(content);
}

function handleImport(scope, inputFile) {
  if (!inputFile) {
    throw new Error("Missing import source. Use: st --import <file|->");
  }

  const target = resolveStoreTarget(scope || "global", process.cwd(), {
    allowProjectFallback: true,
  });

  if (!target) {
    throw new Error("Unable to resolve project store.");
  }

  const sourceLabel = inputFile === "-" ? "stdin" : path.resolve(process.cwd(), inputFile);
  const rawContent = readImportContent(inputFile);
  const commands = parseImportedCommands(rawContent, {
    sourceLabel,
  });
  const result = importCommands(commands, target.storeFile);

  process.stdout.write(
    `Imported ${commands.length} commands into the ${target.label} store (${result.added} added, ${result.updated} updated).\n`,
  );
}

function handleAddDirectory(dirPath) {
  if (!dirPath) {
    throw new Error("Missing directory path. Use: st --add -d <path>");
  }

  try {
    const result = addDirectory(dirPath);
    process.stdout.write(
      result.added
        ? `${colorize("✓", colors.teal)} Added directory: ${colorize(result.directory.path, colors.white)}\n`
        : `${colorize("○", colors.gray)} Already exists: ${colorize(result.directory.path, colors.white)}\n`,
    );
  } catch (error) {
    throw new Error(`Failed to add directory: ${error.message}`);
  }
}

async function handleCd() {
  const directories = listDirectories();

  if (directories.length === 0) {
    process.stderr.write(`${colorize("No saved directories.", colors.red)} Use ${colorize("st --add -d <path>", colors.amber)} first.\n`);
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
      process.stderr.write(`${colorize("✓", colors.teal)} Deleted: ${colorize(item.text, colors.white)}\n`);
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

async function main() {
  const parsed = parseCliArgs(process.argv.slice(2));
  const args = parsed.remaining;
  const command = args[0];
  const scope = parsed.options.scope;

  try {
    if (args.length === 0) {
      await handlePick();
      return;
    }

    if (command === "--help" || command === "-h") {
      printHelp();
      return;
    }

    if (command === "--list") {
      handleList(scope || "merged");
      return;
    }

    if (command === "--export") {
      handleExport(scope, args[1]);
      return;
    }

    if (command === "--import") {
      handleImport(scope, args[1]);
      return;
    }

    if (command === "--add") {
      const nextArg = args[1];

      if (nextArg === "-d") {
        handleAddDirectory(args[2]);
        return;
      }

      handleAdd(commandTextFromArgs(args.slice(1)), scope);
      return;
    }

    if (command === "--del") {
      handleDelete(commandTextFromArgs(args.slice(1)), scope);
      return;
    }

    if (command === "--pick") {
      await handlePick();
      return;
    }

    if (command === "--cd") {
      await handleCd();
      return;
    }

    if (command === "--tree") {
      handleTree(args[1]);
      return;
    }

    if (command === "--learn") {
      handleLearn(scope, args[1], parsed.options.historyFile);
      return;
    }

    if (command === "--init") {
      const shell = args[1];

      if (shell !== "zsh") {
        throw new Error("Only zsh init is supported right now. Use: st --init zsh");
      }

      process.stdout.write(buildZshInit());
      return;
    }

    throw new Error(`Unknown argument: ${command}`);
  } catch (error) {
    if (error.code === "SIGINT") {
      process.exitCode = 130;
      return;
    }

    process.stderr.write(`${colorize("✗", colors.red)} ${error.message}\n`);
    process.exitCode = 1;
  }
}

main();
