import type { RecentDocument } from "../types";

export const RECENT_STORAGE_KEY = "paperline.recents.v1";
export const MAX_RECENT_DOCUMENTS = 8;

type StorageLike = Pick<Storage, "getItem" | "setItem">;
type RecentListener = (documents: RecentDocument[]) => void;

function isRecentDocument(value: unknown): value is RecentDocument {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.path === "string" &&
    candidate.path.length > 0 &&
    typeof candidate.name === "string" &&
    candidate.name.length > 0 &&
    typeof candidate.openedAt === "number" &&
    Number.isFinite(candidate.openedAt)
  );
}

export function normalizeRecentDocuments(value: unknown): RecentDocument[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const seen = new Set<string>();
  const documents: RecentDocument[] = [];

  for (const entry of value) {
    if (!isRecentDocument(entry) || seen.has(entry.path)) {
      continue;
    }

    seen.add(entry.path);
    documents.push({
      path: entry.path,
      name: entry.name,
      openedAt: entry.openedAt,
    });

    if (documents.length === MAX_RECENT_DOCUMENTS) {
      break;
    }
  }

  return documents;
}

export class RecentDocuments {
  private documents: RecentDocument[];
  private readonly listeners = new Set<RecentListener>();

  constructor(private readonly storage: StorageLike | null = getLocalStorage()) {
    this.documents = [];
  }

  static load(
    storage: StorageLike | null = getLocalStorage(),
  ): RecentDocuments {
    const recents = new RecentDocuments(storage);
    let parsed: unknown = null;

    try {
      const raw = storage?.getItem(RECENT_STORAGE_KEY);
      parsed = raw ? JSON.parse(raw) : null;
    } catch {
      parsed = null;
    }

    recents.documents = normalizeRecentDocuments(parsed);
    return recents;
  }

  list(): RecentDocument[] {
    return this.documents.map((document) => ({ ...document }));
  }

  add(path: string, name: string, openedAt = Date.now()): RecentDocument[] {
    if (!path || !name) {
      return this.list();
    }

    this.documents = [
      { path, name, openedAt },
      ...this.documents.filter((document) => document.path !== path),
    ].slice(0, MAX_RECENT_DOCUMENTS);

    this.persist();
    this.emit();
    return this.list();
  }

  remove(path: string): RecentDocument[] {
    this.documents = this.documents.filter(
      (document) => document.path !== path,
    );
    this.persist();
    this.emit();
    return this.list();
  }

  clear(): RecentDocument[] {
    this.documents = [];
    this.persist();
    this.emit();
    return this.list();
  }

  subscribe(listener: RecentListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private persist(): void {
    try {
      this.storage?.setItem(RECENT_STORAGE_KEY, JSON.stringify(this.documents));
    } catch {
      // Losing recent history is preferable to interrupting the reader.
    }
  }

  private emit(): void {
    const snapshot = this.list();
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
