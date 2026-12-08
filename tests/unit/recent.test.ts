import { describe, expect, it, vi } from "vitest";
import {
  MAX_RECENT_DOCUMENTS,
  RECENT_STORAGE_KEY,
  RecentDocuments,
  normalizeRecentDocuments,
} from "../../src/lib/recent";

class MemoryStorage {
  private readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

function entry(index: number) {
  return {
    path: `/notes/${index}.md`,
    name: `${index}.md`,
    openedAt: 1_700_000_000_000 + index,
  };
}

describe("normalizeRecentDocuments", () => {
  it("returns an empty list for invalid data", () => {
    expect(normalizeRecentDocuments(null)).toEqual([]);
    expect(normalizeRecentDocuments({})).toEqual([]);
  });

  it("filters invalid entries and duplicates", () => {
    const documents = normalizeRecentDocuments([
      entry(1),
      { path: "", name: "bad.md", openedAt: 1 },
      { path: "/bad.md", name: "", openedAt: 1 },
      { path: "/bad.md", name: "bad.md", openedAt: "now" },
      { path: "/notes/1.md", name: "duplicate.md", openedAt: 1 },
      entry(2),
    ]);

    expect(documents.map((document) => document.path)).toEqual([
      "/notes/1.md",
      "/notes/2.md",
    ]);
  });

  it("caps stored entries", () => {
    const documents = Array.from(
      { length: MAX_RECENT_DOCUMENTS + 5 },
      (_, index) => entry(index),
    );

    expect(normalizeRecentDocuments(documents)).toHaveLength(
      MAX_RECENT_DOCUMENTS,
    );
  });
});

describe("RecentDocuments", () => {
  it("loads and persists recent entries", () => {
    const storage = new MemoryStorage();
    storage.setItem(RECENT_STORAGE_KEY, JSON.stringify([entry(1)]));

    const recents = RecentDocuments.load(storage);
    expect(recents.list()).toEqual([entry(1)]);

    recents.add("/notes/2.md", "2.md", 42);
    expect(JSON.parse(storage.getItem(RECENT_STORAGE_KEY) ?? "[]")).toEqual([
      { path: "/notes/2.md", name: "2.md", openedAt: 42 },
      entry(1),
    ]);
  });

  it("moves reopened documents to the front without duplicates", () => {
    const recents = new RecentDocuments(new MemoryStorage());
    recents.add("/a.md", "a.md", 1);
    recents.add("/b.md", "b.md", 2);
    recents.add("/a.md", "a.md", 3);

    expect(recents.list()).toEqual([
      { path: "/a.md", name: "a.md", openedAt: 3 },
      { path: "/b.md", name: "b.md", openedAt: 2 },
    ]);
  });

  it("ignores empty values and caps the history", () => {
    const recents = new RecentDocuments(new MemoryStorage());
    expect(recents.add("", "empty.md")).toEqual([]);

    for (let index = 0; index < MAX_RECENT_DOCUMENTS + 3; index += 1) {
      recents.add(`/${index}.md`, `${index}.md`, index);
    }

    expect(recents.list()).toHaveLength(MAX_RECENT_DOCUMENTS);
    expect(recents.list()[0]?.path).toBe(
      `/${MAX_RECENT_DOCUMENTS + 2}.md`,
    );
  });

  it("removes and clears documents", () => {
    const recents = new RecentDocuments(new MemoryStorage());
    recents.add("/a.md", "a.md", 1);
    recents.add("/b.md", "b.md", 2);

    expect(recents.remove("/a.md")).toEqual([
      { path: "/b.md", name: "b.md", openedAt: 2 },
    ]);
    expect(recents.clear()).toEqual([]);
  });

  it("notifies subscribers and returns snapshots", () => {
    const recents = new RecentDocuments(new MemoryStorage());
    const listener = vi.fn();
    const unsubscribe = recents.subscribe(listener);

    recents.add("/a.md", "a.md", 1);
    expect(listener).toHaveBeenCalledWith([
      { path: "/a.md", name: "a.md", openedAt: 1 },
    ]);

    const snapshot = recents.list();
    snapshot[0]!.name = "changed.md";
    expect(recents.list()[0]?.name).toBe("a.md");

    unsubscribe();
    recents.add("/b.md", "b.md", 2);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("ignores malformed and unavailable storage", () => {
    const storage = new MemoryStorage();
    storage.setItem(RECENT_STORAGE_KEY, "not-json");
    expect(RecentDocuments.load(storage).list()).toEqual([]);

    const broken = {
      getItem: vi.fn(() => {
        throw new Error("unavailable");
      }),
      setItem: vi.fn(() => {
        throw new Error("unavailable");
      }),
    };

    const recents = RecentDocuments.load(broken);
    expect(() => recents.add("/a.md", "a.md")).not.toThrow();
    expect(recents.list()).toHaveLength(1);
  });
});
