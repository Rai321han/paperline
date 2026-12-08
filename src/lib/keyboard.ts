export type ShortcutAction =
  | "open"
  | "search"
  | "increase-font"
  | "decrease-font"
  | "reset-font"
  | "close";

export function getShortcutAction(event: KeyboardEvent): ShortcutAction | null {
  if (event.defaultPrevented || event.isComposing) {
    return null;
  }

  if (event.key === "Escape") {
    return "close";
  }

  if (!(event.ctrlKey || event.metaKey) || event.altKey) {
    return null;
  }

  switch (event.key.toLowerCase()) {
    case "o":
      return "open";
    case "f":
      return "search";
    case "=":
    case "+":
      return "increase-font";
    case "-":
    case "_":
      return "decrease-font";
    case "0":
      return "reset-font";
    default:
      return null;
  }
}

export function shortcutHints(platform: string): Array<{
  keys: string;
  label: string;
}> {
  const modifier = /mac|iphone|ipad/i.test(platform) ? "⌘" : "Ctrl";
  return [
    { keys: `${modifier} O`, label: "Open a document" },
    { keys: `${modifier} F`, label: "Find in document" },
    { keys: `${modifier} + / ${modifier} −`, label: "Adjust text size" },
    { keys: `${modifier} 0`, label: "Reset text size" },
    { keys: "Esc", label: "Close search" },
  ];
}
