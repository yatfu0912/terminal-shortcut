const { extractTemplateVariables } = require("./template");

const TOOLCHAIN_RULES = [
  {
    boost: 28,
    pattern: /\b(node|npm|npx|pnpm|yarn|bun|vite|vitest|jest|tsx|tsc|next|nuxt)\b/i,
    signal: "hasNode",
  },
  {
    boost: 28,
    pattern: /\b(python|pytest|pip|pipenv|poetry|uv|ruff|mypy|django|flask)\b/i,
    signal: "hasPython",
  },
  {
    boost: 24,
    pattern: /\b(go|gofmt|golangci-lint|air)\b/i,
    signal: "hasGo",
  },
  {
    boost: 24,
    pattern: /\b(cargo|rustc|clippy)\b/i,
    signal: "hasRust",
  },
  {
    boost: 20,
    pattern: /\b(docker|docker compose|docker-compose)\b/i,
    signal: "hasDocker",
  },
  {
    boost: 16,
    pattern: /\b(make)\b/i,
    signal: "hasMake",
  },
  {
    boost: 16,
    pattern: /\b(just)\b/i,
    signal: "hasJust",
  },
];

function subsequenceScore(target, query) {
  const targetLower = target.toLowerCase();
  const queryLower = query.toLowerCase();
  let lastIndex = -1;
  let gapPenalty = 0;

  for (const char of queryLower) {
    const nextIndex = targetLower.indexOf(char, lastIndex + 1);

    if (nextIndex === -1) {
      return null;
    }

    if (lastIndex >= 0) {
      gapPenalty += nextIndex - lastIndex - 1;
    }

    lastIndex = nextIndex;
  }

  return gapPenalty;
}

function tokenize(text) {
  return String(text || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/i)
    .map((part) => part.trim())
    .filter(Boolean);
}

function scoreTextMatch(text, query) {
  const normalizedQuery = query.trim().toLowerCase();

  if (!normalizedQuery) {
    return { matched: true, score: 0 };
  }

  const normalizedText = text.toLowerCase();

  if (normalizedText === normalizedQuery) {
    return { matched: true, score: -1000 };
  }

  const startsWithIndex = normalizedText.indexOf(normalizedQuery);

  if (startsWithIndex === 0) {
    return { matched: true, score: -500 + normalizedText.length };
  }

  if (startsWithIndex > 0) {
    return { matched: true, score: startsWithIndex };
  }

  const subsequence = subsequenceScore(text, query);

  if (subsequence === null) {
    return { matched: false, score: Number.POSITIVE_INFINITY };
  }

  return { matched: true, score: 100 + subsequence + normalizedText.length };
}

function parseTimestamp(value) {
  if (!value) {
    return null;
  }

  const timestamp = new Date(value).getTime();
  return Number.isNaN(timestamp) ? null : timestamp;
}

function scoreRecency(command, context, hasQuery) {
  const referenceTime = parseTimestamp(command.lastUsedAt || command.createdAt);
  const now = parseTimestamp(context?.now) || Date.now();

  if (!referenceTime) {
    return 0;
  }

  const ageHours = Math.max(0, (now - referenceTime) / (1000 * 60 * 60));

  if (ageHours < 24) {
    return hasQuery ? -6 : -18;
  }

  if (ageHours < 24 * 7) {
    return hasQuery ? -3 : -10;
  }

  if (ageHours > 24 * 90) {
    return hasQuery ? 6 : 14;
  }

  return 0;
}

function scoreUsage(command, hasQuery) {
  const useCount = command.useCount || 0;

  if (useCount <= 0) {
    return 0;
  }

  return -Math.min(useCount * (hasQuery ? 2 : 6), hasQuery ? 24 : 72);
}

function scoreScope(command, context, hasQuery) {
  if (command.scope !== "project" || !context?.projectRoot) {
    return 0;
  }

  if (command.projectRoot && command.projectRoot === context.projectRoot) {
    return hasQuery ? -28 : -96;
  }

  return hasQuery ? -10 : -36;
}

function scoreProjectKeywords(command, context, hasQuery) {
  const projectName = context?.projectName ? context.projectName.toLowerCase() : "";
  const cwdTokens = Array.isArray(context?.cwdTokens) ? context.cwdTokens : [];
  const variableTokens = extractTemplateVariables(command.text).map((variable) => variable.name.toLowerCase());
  const commandTokens = new Set([...tokenize(command.text), ...variableTokens]);
  let score = 0;

  if (projectName && commandTokens.has(projectName)) {
    score -= hasQuery ? 4 : 12;
  }

  cwdTokens.slice(0, 4).forEach((token) => {
    if (commandTokens.has(token)) {
      score -= hasQuery ? 3 : 8;
    }
  });

  TOOLCHAIN_RULES.forEach((rule) => {
    if (context?.signals?.[rule.signal] && rule.pattern.test(command.text)) {
      score -= hasQuery ? Math.ceil(rule.boost / 3) : rule.boost;
    }
  });

  return score;
}

function scoreContext(command, context, query) {
  const hasQuery = query.trim().length > 0;

  return (
    scoreScope(command, context, hasQuery) +
    scoreProjectKeywords(command, context, hasQuery) +
    scoreUsage(command, hasQuery) +
    scoreRecency(command, context, hasQuery)
  );
}

function scoreCommand(commandOrText, query, context = {}) {
  const command = typeof commandOrText === "string" ? { text: commandOrText } : commandOrText;
  const textMatch = scoreTextMatch(command.text, query);

  if (!textMatch.matched) {
    return textMatch;
  }

  return {
    matched: true,
    score: textMatch.score + scoreContext(command, context, query),
  };
}

function filterCommands(commands, query, context = {}) {
  return commands
    .map((command, index) => {
      const result = scoreCommand(command, query, context);
      return {
        ...command,
        matched: result.matched,
        originalIndex: index,
        score: result.score,
      };
    })
    .filter((command) => command.matched)
    .sort((left, right) => {
      if (left.score === right.score) {
        return left.originalIndex - right.originalIndex;
      }

      return left.score - right.score;
    });
}

module.exports = {
  filterCommands,
  scoreCommand,
  scoreTextMatch,
};
