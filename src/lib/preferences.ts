import type { Preferences, ThemePreference } from "../types";

export const PREFERENCES_STORAGE_KEY = "paperline.preferences.v2";

export const DEFAULT_PREFERENCES: Readonly<Preferences> = Object.freeze({
  theme: "system",
  fontSize: 19,
  lineHeight: 1.72,
  contentWidth: 720,
  sidebarVisible: true,
  fontFamily: "inter",
  backgroundMode: "solid",
  backgroundOpacity: 100,
  blurStrength: 0,
});

type StorageLike = Pick<Storage, "getItem" | "setItem">;
type PreferencesListener = (preferences: Preferences) => void;

const THEMES: readonly ThemePreference[] = ["system", "light", "dark"];

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function normalizePreferences(value: unknown): Preferences {
  if (typeof value !== "object" || value === null) {
    return { ...DEFAULT_PREFERENCES };
  }

  const candidate = value as Record<string, unknown>;
  const theme = THEMES.includes(candidate.theme as ThemePreference)
    ? (candidate.theme as ThemePreference)
    : DEFAULT_PREFERENCES.theme;

  // Map font family from strings to known values
  const rawFontFamily = (candidate.fontFamily as string) ?? DEFAULT_PREFERENCES.fontFamily;
  const knownFonts = ["system", "inter", "serif", "bengali", "mono"];
  const fontFamily = knownFonts.includes(rawFontFamily)
    ? (rawFontFamily as "system" | "inter" | "serif" | "bengali" | "mono")
    : DEFAULT_PREFERENCES.fontFamily;

  // Clamp numeric values with sensible ranges
  const backgroundOpacity = Math.min(
    100,
    Math.max(0, finiteNumber(candidate.backgroundOpacity, DEFAULT_PREFERENCES.backgroundOpacity)),
  );
  const blurStrength = Math.min(
    40,
    Math.max(0, finiteNumber(candidate.blurStrength, DEFAULT_PREFERENCES.blurStrength)),
  );

  return {
    theme,
    fontSize: Math.round(
      clamp(
        finiteNumber(candidate.fontSize, DEFAULT_PREFERENCES.fontSize),
        15,
        27,
      ),
    ),
    lineHeight: clamp(
      finiteNumber(candidate.lineHeight, DEFAULT_PREFERENCES.lineHeight),
      1.4,
      2.2,
    ),
    contentWidth: Math.round(
      clamp(
        finiteNumber(candidate.contentWidth, DEFAULT_PREFERENCES.contentWidth),
        560,
        960,
      ),
    ),
    sidebarVisible:
      typeof candidate.sidebarVisible === "boolean"
        ? candidate.sidebarVisible
        : DEFAULT_PREFERENCES.sidebarVisible,
    fontFamily,
    backgroundMode:
      ["solid", "translucent", "transparent"].includes(
        candidate.backgroundMode as string,
      )
        ? (candidate.backgroundMode as "solid" | "translucent" | "transparent")
        : DEFAULT_PREFERENCES.backgroundMode,
    backgroundOpacity,
    blurStrength,
  };
}

export class PreferencesStore {
  private value: Preferences;
  private readonly listeners = new Set<PreferencesListener>();

  constructor(
    private readonly storage: StorageLike | null = getLocalStorage(),
    value: Preferences = DEFAULT_PREFERENCES,
  ) {
    this.value = normalizePreferences(value);
  }

  get(): Preferences {
    return { ...this.value };
  }

  update(patch: Partial<Preferences>): Preferences {
    this.value = normalizePreferences({ ...this.value, ...patch });
    this.persist();
    this.emit();
    return this.get();
  }

  reset(): Preferences {
    this.value = { ...DEFAULT_PREFERENCES };
    this.persist();
    this.emit();
    return this.get();
  }

  subscribe(listener: PreferencesListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  static load(storage: StorageLike | null = getLocalStorage()): PreferencesStore {
    let parsed: unknown = null;

    try {
      const raw = storage?.getItem(PREFERENCES_STORAGE_KEY);
      parsed = raw ? JSON.parse(raw) : null;
    } catch {
      parsed = null;
    }

    return new PreferencesStore(storage, normalizePreferences(parsed));
  }

  private persist(): void {
    try {
      this.storage?.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(this.value));
    } catch {
      // Preferences are a convenience; a failed write must not break reading.
    }
  }

  private emit(): void {
    const snapshot = this.get();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}

function getLocalStorage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

