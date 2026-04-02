#!/usr/bin/env node

const path = require("node:path");
const process = require("node:process");
const readline = require("node:readline");

const { buildRankContext, resolveProjectStoreFile } = require("../src/context");
const { aggregateHistoryEntries, detectShell, loadHistoryEntries } = require("../src/history");
const { runPicker } = require("../src/picker");
const { extractTemplateVariables, fillTemplateVariables } = require("../src/template");
const {
  STORAGE_FILE,
  addCommand,
  deleteCommand,
  importCommands,
  listCommands,
  markCommandUsed,
  mergeCommandCollections,
} = require("../src/storage");

function printHelp() {
  process.stdout.write(`st - terminal shortcut picker

Usage:
  st --add "git status"
  st --project --add "npm run dev"
  st --del "git status"
  st --list
  st --project --list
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

Storage:
  Global:  ${STORAGE_FILE}
  Project: <project-root>/.st.json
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
    process.stderr.write("No saved commands. Use st --add \"some command\" first.\n");
    process.exitCode = 1;
    return;
  }

  const selected = await runPicker(commands, rankContext);

  if (!selected) {
    return;
  }

  const resolvedCommand = await fillSelectedCommand(selected.text);
  markCommandUsed(selected.text, selected.storeFile);
  process.stdout.write(`${resolvedCommand}\n`);
}

function handleList(scope) {
  if (scope === "project") {
    const target = resolveStoreTarget("project", process.cwd(), {
      allowProjectFallback: true,
    });
    const commands = target
      ? listCommands(target.storeFile, {
          projectRoot: target.projectRoot,
          scope: "project",
        })
      : [];

    process.stdout.write(`${commands.map((entry) => entry.text).join("\n")}${commands.length ? "\n" : ""}`);
    return;
  }

  if (scope === "global") {
    const commands = listCommands(STORAGE_FILE, { scope: "global" });
    process.stdout.write(`${commands.map((entry) => entry.text).join("\n")}${commands.length ? "\n" : ""}`);
    return;
  }

  const { commands } = collectCommands(process.cwd());
  process.stdout.write(`${commands.map((entry) => entry.text).join("\n")}${commands.length ? "\n" : ""}`);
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
      ? `Added (${target.label}): ${result.command.text}\n`
      : `Already exists (${target.label}): ${result.command.text}\n`,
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
  process.stdout.write(removed ? `Deleted (${target.label}): ${commandText}\n` : `Not found (${target.label}): ${commandText}\n`);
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

    if (command === "--add") {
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

    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}

main();
