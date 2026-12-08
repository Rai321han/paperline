export const SUPPORTED_CODE_LANGUAGES = [
  "javascript",
  "typescript",
  "python",
  "rust",
  "bash",
  "json",
  "html",
  "css",
  "sql",
  "yaml",
  "markdown",
] as const;

export type CodeLanguage = (typeof SUPPORTED_CODE_LANGUAGES)[number];

const ALIASES: Record<string, CodeLanguage> = {
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  ts: "typescript",
  tsx: "typescript",
  py: "python",
  python3: "python",
  rs: "rust",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  console: "bash",
  jsonc: "json",
  json5: "json",
  htm: "html",
  xhtml: "html",
  xml: "html",
  scss: "css",
  less: "css",
  postgres: "sql",
  postgresql: "sql",
  mysql: "sql",
  yml: "yaml",
  md: "markdown",
  mdx: "markdown",
};

const DISPLAY_NAMES: Record<CodeLanguage, string> = {
  javascript: "JavaScript",
  typescript: "TypeScript",
  python: "Python",
  rust: "Rust",
  bash: "Shell",
  json: "JSON",
  html: "HTML",
  css: "CSS",
  sql: "SQL",
  yaml: "YAML",
  markdown: "Markdown",
};

const SUPPORTED = new Set<string>(SUPPORTED_CODE_LANGUAGES);

export function normalizeCodeLanguage(
  value: string | null | undefined,
): CodeLanguage | null {
  const normalized = value?.trim().toLowerCase().split(/\s+/, 1)[0] ?? "";
  if (!normalized) {
    return null;
  }

  if (SUPPORTED.has(normalized)) {
    return normalized as CodeLanguage;
  }

  return ALIASES[normalized] ?? null;
}

export function codeLanguageLabel(
  original: string | null | undefined,
  normalized: CodeLanguage | null,
): string {
  if (normalized) {
    return DISPLAY_NAMES[normalized];
  }

  const candidate = original?.trim().split(/\s+/, 1)[0] ?? "";
  return candidate ? candidate.slice(0, 24) : "Code";
}
