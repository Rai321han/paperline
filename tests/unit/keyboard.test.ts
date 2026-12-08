import { describe, expect, it } from "vitest";
import {
  getShortcutAction,
  shortcutHints,
} from "../../src/lib/keyboard";

function keydown(
  key: string,
  options: KeyboardEventInit = {},
): KeyboardEvent {
  return new KeyboardEvent("keydown", { key, ...options });
}

describe("getShortcutAction", () => {
  it.each([
    ["o", "open"],
    ["O", "open"],
    ["f", "search"],
    ["=", "increase-font"],
    ["+", "increase-font"],
    ["-", "decrease-font"],
    ["_", "decrease-font"],
    ["0", "reset-font"],
  ] as const)("maps Ctrl+%s to %s", (key, action) => {
    expect(getShortcutAction(keydown(key, { ctrlKey: true }))).toBe(action);
  });

  it("supports the platform meta modifier", () => {
    expect(getShortcutAction(keydown("o", { metaKey: true }))).toBe("open");
  });

  it("closes on Escape", () => {
    expect(getShortcutAction(keydown("Escape"))).toBe("close");
  });

  it("ignores unmodified keys, Alt combinations, and other keys", () => {
    expect(getShortcutAction(keydown("o"))).toBeNull();
    expect(
      getShortcutAction(keydown("o", { ctrlKey: true, altKey: true })),
    ).toBeNull();
    expect(getShortcutAction(keydown("p", { ctrlKey: true }))).toBeNull();
  });

  it("ignores composing and already handled events", () => {
    const composing = keydown("o", { ctrlKey: true });
    Object.defineProperty(composing, "isComposing", { value: true });
    expect(getShortcutAction(composing)).toBeNull();

    const prevented = keydown("o", { ctrlKey: true, cancelable: true });
    prevented.preventDefault();
    expect(getShortcutAction(prevented)).toBeNull();
  });
});

describe("shortcutHints", () => {
  it("uses the command symbol on Apple platforms", () => {
    const hints = shortcutHints("Mozilla/5.0 (Macintosh; Intel Mac OS X)");
    expect(hints[0]).toEqual({
      keys: "⌘ O",
      label: "Open a document",
    });
  });

  it("uses Ctrl elsewhere", () => {
    const hints = shortcutHints("Linux x86_64");
    expect(hints.map((hint) => hint.keys)).toContain("Ctrl F");
    expect(hints.map((hint) => hint.keys)).toContain("Ctrl 0");
  });
});
