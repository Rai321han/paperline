import type {
  Preferences,
  ResolvedTheme,
  ThemePreference,
} from "../types";

type ThemeListener = (
  resolved: ResolvedTheme,
  preference: ThemePreference,
) => void;

const THEME_COLORS: Record<ResolvedTheme, string> = {
  light: "#f6f3ec",
  dark: "#171512",
};

export function resolveTheme(
  preference: ThemePreference,
  systemPrefersDark: boolean,
): ResolvedTheme {
  if (preference === "system") {
    return systemPrefersDark ? "dark" : "light";
  }

  return preference;
}

export class ThemeController {
  private preference: ThemePreference;
  private media: MediaQueryList | null;
  private readonly listeners = new Set<ThemeListener>();

  constructor(
    preference: ThemePreference,
    private readonly root: HTMLElement = document.documentElement,
    mediaQuery: MediaQueryList | null = getDarkMediaQuery(),
  ) {
    this.preference = preference;
    this.media = mediaQuery;
    this.media?.addEventListener("change", this.handleSystemChange);
    this.apply();
  }

  getResolved(): ResolvedTheme {
    return resolveTheme(this.preference, this.systemPrefersDark());
  }

  getPreference(): ThemePreference {
    return this.preference;
  }

  setPreference(preference: ThemePreference): ResolvedTheme {
    this.preference = preference;
    this.apply();
    this.emit();
    return this.getResolved();
  }

  setFromPreferences(preferences: Preferences): void {
    if (preferences.theme !== this.preference) {
      this.preference = preferences.theme;
      this.apply();
      this.emit();
    }
  }

  subscribe(listener: ThemeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  destroy(): void {
    this.media?.removeEventListener("change", this.handleSystemChange);
    this.listeners.clear();
  }

  private readonly handleSystemChange = (): void => {
    if (this.preference === "system") {
      this.apply();
      this.emit();
    }
  };

  private systemPrefersDark(): boolean {
    return this.media?.matches ?? false;
  }

  private apply(): void {
    const resolved = this.getResolved();
    this.root.dataset.theme = resolved;
    this.root.style.colorScheme = resolved;

    const meta = document.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"]',
    );
    meta?.setAttribute("content", THEME_COLORS[resolved]);
  }

  private emit(): void {
    const resolved = this.getResolved();
    for (const listener of this.listeners) {
      listener(resolved, this.preference);
    }
  }
}

function getDarkMediaQuery(): MediaQueryList | null {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return null;
  }

  return window.matchMedia("(prefers-color-scheme: dark)");
}
