import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_STORAGE_KEY,
  PreferencesStore,
  normalizePreferences,
} from "../../src/lib/preferences";

class MemoryStorage {
  private readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }

  raw(key: string): string | null {
    return this.getItem(key);
  }
}

describe("normalizePreferences", () => {
  it("returns defaults for invalid input", () => {
    expect(normalizePreferences(null)).toEqual(DEFAULT_PREFERENCES);
    expect(normalizePreferences("nope")).toEqual(DEFAULT_PREFERENCES);
  });

  it("clamps numeric preferences", () => {
    expect(
      normalizePreferences({
        fontSize: 100,
        lineHeight: 0.2,
        contentWidth: 100,
      }),
    ).toMatchObject({
      fontSize: 27,
      lineHeight: 1.4,
      contentWidth: 560,
    });

    expect(
      normalizePreferences({
        fontSize: 5,
        lineHeight: 9,
        contentWidth: 5000,
      }),
    ).toMatchObject({
      fontSize: 15,
      lineHeight: 2.2,
      contentWidth: 960,
    });
  });

  it("rounds sizes and rejects invalid themes and booleans", () => {
    const normalized = normalizePreferences({
      theme: "sepia",
      fontSize: 20.6,
      contentWidth: 721.4,
      sidebarVisible: "yes",
    });

    expect(normalized.theme).toBe("system");
    expect(normalized.fontSize).toBe(21);
    expect(normalized.contentWidth).toBe(721);
    expect(normalized.sidebarVisible).toBe(true);
  });

  it("accepts all valid themes", () => {
    expect(normalizePreferences({ theme: "light" }).theme).toBe("light");
    expect(normalizePreferences({ theme: "dark" }).theme).toBe("dark");
    expect(normalizePreferences({ theme: "system" }).theme).toBe("system");
  });
});

describe("PreferencesStore", () => {
  it("loads defaults from empty storage", () => {
    const store = PreferencesStore.load(new MemoryStorage());
    expect(store.get()).toEqual(DEFAULT_PREFERENCES);
  });

  it("loads and normalizes persisted values", () => {
    const storage = new MemoryStorage();
    storage.setItem(
      PREFERENCES_STORAGE_KEY,
      JSON.stringify({ theme: "dark", fontSize: 44, sidebarVisible: false }),
    );

    expect(PreferencesStore.load(storage).get()).toEqual({
      ...DEFAULT_PREFERENCES,
      theme: "dark",
      fontSize: 27,
      sidebarVisible: false,
    });
  });

  it("survives malformed persisted JSON", () => {
    const storage = new MemoryStorage();
    storage.setItem(PREFERENCES_STORAGE_KEY, "{not json");

    expect(PreferencesStore.load(storage).get()).toEqual(DEFAULT_PREFERENCES);
  });

  it("updates, persists, notifies, and returns snapshots", () => {
    const storage = new MemoryStorage();
    const store = new PreferencesStore(storage);
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    const updated = store.update({ theme: "dark", fontSize: 21 });

    expect(updated).toMatchObject({ theme: "dark", fontSize: 21 });
    expect(listener).toHaveBeenCalledWith(updated);
    expect(JSON.parse(storage.raw(PREFERENCES_STORAGE_KEY) ?? "{}")).toMatchObject(
      { theme: "dark", fontSize: 21 },
    );

    const snapshot = store.get();
    snapshot.fontSize = 10;
    expect(store.get().fontSize).toBe(21);

    unsubscribe();
    store.update({ fontSize: 22 });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("resets all preferences", () => {
    const store = new PreferencesStore(new MemoryStorage(), {
      ...DEFAULT_PREFERENCES,
      theme: "dark",
    });

    expect(store.reset()).toEqual(DEFAULT_PREFERENCES);
  });

  it("continues when storage writes fail", () => {
    const storage = {
      getItem: vi.fn(() => null),
      setItem: vi.fn(() => {
        throw new Error("storage disabled");
      }),
    };

    const store = new PreferencesStore(storage);
    expect(() => store.update({ theme: "dark" })).not.toThrow();
    expect(store.get().theme).toBe("dark");
  });
});
