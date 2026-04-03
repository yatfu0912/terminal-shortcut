const { hasTemplateVariables } = require("./template");

const colors = {
  teal: "\x1b[38;5;80m",      // #5FCDCD - project commands
  purple: "\x1b[38;5;141m",   // #B794F6 - templates
  amber: "\x1b[38;5;215m",    // #F5A962 - learned commands
  red: "\x1b[38;5;204m",      // #FF6B9D - errors
  dark: "\x1b[38;5;235m",     // #0A0E27 - background
  gray: "\x1b[38;5;240m",     // Dim text
  white: "\x1b[38;5;255m",    // Bright text
  reset: "\x1b[0m",
};

function colorize(text, color) {
  return `${color}${text}${colors.reset}`;
}

function stripAnsi(text) {
  return text.replace(/\x1b\[[0-9;]*m/g, "");
}

function getHeader() {
  const border = colorize("╔═══════════════════════════════════════╗", colors.teal);
  const title = `${colorize("║", colors.teal)}  ${colorize("ST", colors.purple)} ${colorize("▸", colors.amber)} TERMINAL SHORTCUT         ${colorize("║", colors.teal)}`;
  const subtitle = `${colorize("║", colors.teal)}  ${colorize("command picker", colors.gray)}                   ${colorize("║", colors.teal)}`;
  const bottom = colorize("╚═══════════════════════════════════════╝", colors.teal);

  return `${border}\n${title}\n${subtitle}\n${bottom}`;
}

function getCommandColor(command) {
  if (command.scope === "project") {
    return colors.teal;
  }

  if (command.text && hasTemplateVariables(command.text)) {
    return colors.purple;
  }

  if (command.source === "history") {
    return colors.amber;
  }

  return colors.white;
}

function getFooter() {
  const line1 = `${colorize("↑↓", colors.teal)} ${colorize("Ctrl+N/P", colors.gray)} move  ${colorize("Space", colors.teal)} mark  ${colorize("Enter", colors.teal)} select  ${colorize("Esc", colors.teal)} cancel`;
  const line2 = `${colorize("Home/End", colors.gray)} jump  ${colorize("PgUp/PgDn", colors.gray)} page  ${colorize("Ctrl+U", colors.gray)} clear  ${colorize("Fn+Backspace", colors.red)} delete marked`;

  return `\n${line1}\n${line2}`;
}

module.exports = {
  colors,
  colorize,
  stripAnsi,
  getHeader,
  getCommandColor,
  getFooter,
};
