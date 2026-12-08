import { invoke } from "@tauri-apps/api/core";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { open } from "@tauri-apps/plugin-dialog";
import type { DocumentPayload } from "./types";

export const DOCUMENT_EXTENSIONS = [
  "md",
  "markdown",
  "mdown",
  "mkd",
] as const;

export function isSupportedDocumentPath(path: string): boolean {
  const cleanPath = path.split(/[?#]/, 1)[0] ?? path;
  const filename = cleanPath.replaceAll("\\", "/").split("/").pop() ?? "";
  const extension = filename.includes(".")
    ? filename.split(".").pop()?.toLowerCase()
    : "";
  return DOCUMENT_EXTENSIONS.includes(
    extension as (typeof DOCUMENT_EXTENSIONS)[number],
  );
}

export async function chooseMarkdownFile(): Promise<string | null> {
  const selected = await open({
    title: "Open a Markdown document",
    multiple: false,
    directory: false,
    filters: [
      {
        name: "Markdown documents",
        extensions: [...DOCUMENT_EXTENSIONS],
      },
    ],
  });

  return typeof selected === "string" ? selected : null;
}

export async function readDocument(path: string): Promise<DocumentPayload> {
  return invoke<DocumentPayload>("read_document", { path });
}

export async function takeStartupDocument(): Promise<string | null> {
  return invoke<string | null>("take_startup_document");
}

export async function openExternalUrl(url: string): Promise<void> {
  await invoke("open_external_url", { url });
}

export async function copyText(text: string): Promise<void> {
  await writeText(text);
}

export function validateExternalUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol)) {
      return null;
    }

    if (!url.hostname || url.username || url.password) {
      return null;
    }

    return url;
  } catch {
    return null;
  }
}

export function assetImageUrl(relativePath: string): string {
  const encodedPath = encodeURIComponent(relativePath);
  const onWindows = /Windows/i.test(navigator.userAgent);
  const base = onWindows
    ? "http://paperline-asset.localhost"
    : "paperline-asset://localhost";

  return `${base}/image?path=${encodedPath}`;
}

export function isLocalImageSource(value: string): boolean {
  const source = value.trim();
  if (!source || source.startsWith("//")) {
    return false;
  }

  if (/^[a-z][a-z0-9+.-]*:/i.test(source)) {
    return false;
  }

  return !source.startsWith("/") && !source.startsWith("\\");
}
