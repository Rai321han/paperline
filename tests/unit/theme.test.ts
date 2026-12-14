import { describe, expect, it, vi } from "vitest";
import { ThemeController, resolveTheme, resolveThemeName } from "../../src/lib/theme";
import { DEFAULT_PREFERENCES } from "../../src/lib/preferences";

function fakeMedia(matches: boolean) {
  let listener: ((event: MediaQueryListEvent) => void) | null = null;
  const media = {
    matches,
    media: "(prefers-color-scheme: dark)",
    onchange: null,
    addEventListener: vi.fn(
      (_type: string, callback: (event: MediaQueryListEvent) => void) => {
        listener = callback;
      },
    ),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  } as unknown as MediaQueryList;

  return {
    media,
    setMatches(next: boolean) {
      (media as { matches: boolean }).matches = next;
      listener?.({ matches: next } as MediaQueryListEvent);
    },
  };
}

describe("resolveTheme", () => {
  it("resolves system preference", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
  });

  it("honors explicit preferences", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });

  it("returns the tone for named themes", () => {
    expect(resolveTheme("catppuccin-mocha", false)).toBe("dark");
    expect(resolveTheme("catppuccin-latte", true)).toBe("light");
    expect(resolveTheme("tokyo-night-light", true)).toBe("light");
    expect(resolveTheme("gruvbox-dark", false)).toBe("dark");
  });
});

describe("resolveThemeName", () => {
  it("maps named themes to themselves", () => {
    expect(resolveThemeName("catppuccin-mocha", false)).toBe(
      "catppuccin-mocha",
    );
    expect(resolveThemeName("gruvbox-light", true)).toBe("gruvbox-light");
  });

  it("resolves system to the base palette", () => {
    expect(resolveThemeName("system", true)).toBe("dark");
    expect(resolveThemeName("system", false)).toBe("light");
  });
});

describe("ThemeController", () => {
  it("applies the resolved theme and theme color", () => {
    document.head.innerHTML =
      '<meta name="theme-color" content="#000000">';
    const root = document.documentElement;
    const controller = new ThemeController("system", root, fakeMedia(true).media);

    expect(controller.getResolved()).toBe("dark");
    expect(root.dataset.theme).toBe("dark");
    expect(root.style.colorScheme).toBe("dark");
    expect(
      document.querySelector('meta[name="theme-color"]')?.getAttribute("content"),
    ).toBe("#171512");

    controller.destroy();
    document.head.innerHTML = "";
  });

  it("applies a named theme with its tone and theme color", () => {
    document.head.innerHTML =
      '<meta name="theme-color" content="#000000">';
    const root = document.documentElement;
    const controller = new ThemeController(
      "catppuccin-mocha",
      root,
      fakeMedia(false).media,
    );

    expect(controller.getResolved()).toBe("dark");
    expect(controller.getTheme()).toBe("catppuccin-mocha");
    expect(root.dataset.theme).toBe("catppuccin-mocha");
    expect(root.dataset.tone).toBe("dark");
    expect(root.style.colorScheme).toBe("dark");
    expect(
      document.querySelector('meta[name="theme-color"]')?.getAttribute("content"),
    ).toBe("#1e1e2e");

    controller.destroy();
    document.head.innerHTML = "";
  });

  it("changes preference, applies it, and notifies", () => {
    const media = fakeMedia(false);
    const controller = new ThemeController("system", document.documentElement, media.media);
    const listener = vi.fn();
    controller.subscribe(listener);

    expect(controller.setPreference("dark")).toBe("dark");
    expect(listener).toHaveBeenCalledWith("dark", "dark");
    expect(controller.getPreference()).toBe("dark");
    controller.destroy();
  });

  it("reacts to system changes only in system mode", () => {
    const media = fakeMedia(false);
    const controller = new ThemeController("system", document.documentElement, media.media);
    const listener = vi.fn();
    controller.subscribe(listener);

    media.setMatches(true);
    expect(controller.getResolved()).toBe("dark");
    expect(listener).toHaveBeenCalledWith("dark", "system");

    controller.setPreference("light");
    listener.mockClear();
    media.setMatches(false);
    expect(listener).not.toHaveBeenCalled();
    controller.destroy();
  });

  it("follows preferences without emitting when unchanged", () => {
    const media = fakeMedia(false);
    const controller = new ThemeController("light", document.documentElement, media.media);
    const listener = vi.fn();
    controller.subscribe(listener);

    controller.setFromPreferences({ ...DEFAULT_PREFERENCES, theme: "light" });
    expect(listener).not.toHaveBeenCalled();

    controller.setFromPreferences({ ...DEFAULT_PREFERENCES, theme: "dark" });
    expect(listener).toHaveBeenCalledWith("dark", "dark");
    controller.destroy();
  });

  it("removes media listeners on destroy", () => {
    const media = fakeMedia(false);
    const controller = new ThemeController("system", document.documentElement, media.media);
    controller.destroy();

    expect(media.media.removeEventListener).toHaveBeenCalledWith(
      "change",
      expect.any(Function),
    );
  });
});
