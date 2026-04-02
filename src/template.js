const TEMPLATE_PATTERN = /{{\s*([a-zA-Z][a-zA-Z0-9_-]*)(?:\s*=\s*([^}]+?))?\s*}}/g;

function extractTemplateVariables(text) {
  const variables = [];
  const seen = new Set();
  const input = String(text || "");

  for (const match of input.matchAll(TEMPLATE_PATTERN)) {
    const name = match[1];

    if (seen.has(name)) {
      continue;
    }

    seen.add(name);
    variables.push({
      name,
      defaultValue: match[2] ? match[2].trim() : null,
    });
  }

  return variables;
}

function hasTemplateVariables(text) {
  return extractTemplateVariables(text).length > 0;
}

function fillTemplateVariables(text, values = {}) {
  return String(text || "").replace(TEMPLATE_PATTERN, (_, name, defaultValue) => {
    if (Object.prototype.hasOwnProperty.call(values, name)) {
      return String(values[name]);
    }

    if (defaultValue) {
      return defaultValue.trim();
    }

    throw new Error(`Missing value for template variable: ${name}`);
  });
}

module.exports = {
  TEMPLATE_PATTERN,
  extractTemplateVariables,
  fillTemplateVariables,
  hasTemplateVariables,
};
