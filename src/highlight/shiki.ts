import type { HighlighterCore } from "shiki/core";
import type { CodeLanguage } from "./languages";

let highlighterPromise: Promise<HighlighterCore> | null = null;

async function createHighlighter(): Promise<HighlighterCore> {
  const [
    { createHighlighterCore },
    { createOnigurumaEngine },
    lightTheme,
    darkTheme,
    javascript,
    typescript,
    python,
    rust,
    bash,
    json,
    html,
    css,
    sql,
    yaml,
    markdown,
  ] = await Promise.all([
    import("shiki/core"),
    import("shiki/engine/oniguruma"),
    import("@shikijs/themes/min-light"),
    import("@shikijs/themes/min-dark"),
    import("@shikijs/langs/javascript"),
    import("@shikijs/langs/typescript"),
    import("@shikijs/langs/python"),
    import("@shikijs/langs/rust"),
    import("@shikijs/langs/bash"),
    import("@shikijs/langs/json"),
    import("@shikijs/langs/html"),
    import("@shikijs/langs/css"),
    import("@shikijs/langs/sql"),
    import("@shikijs/langs/yaml"),
    import("@shikijs/langs/markdown"),
  ]);

  return createHighlighterCore({
    themes: [lightTheme.default, darkTheme.default],
    langs: [
      javascript.default,
      typescript.default,
      python.default,
      rust.default,
      bash.default,
      json.default,
      html.default,
      css.default,
      sql.default,
      yaml.default,
      markdown.default,
    ],
    engine: createOnigurumaEngine(import("shiki/wasm")),
    warnings: false,
  });
}

export function getHighlighter(): Promise<HighlighterCore> {
  highlighterPromise ??= createHighlighter().catch((error: unknown) => {
    highlighterPromise = null;
    throw error;
  });

  return highlighterPromise;
}

export async function highlightCode(
  code: string,
  language: CodeLanguage,
): Promise<string> {
  const highlighter = await getHighlighter();
  return highlighter.codeToHtml(code, {
    lang: language,
    themes: {
      light: "min-light",
      dark: "min-dark",
    },
    defaultColor: false,
  });
}

function applyShikiHtml(pre: HTMLElement, html: string): void {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const highlightedPre = parsed.querySelector("pre");
  if (!highlightedPre) {
    throw new Error("The syntax highlighter returned no code.");
  }

  highlightedPre.classList.add("code-content");
  highlightedPre.dataset.highlighted = "true";
  pre.replaceWith(highlightedPre);
}

export async function highlightCodeBlocks(
  root: HTMLElement,
  isCurrent: () => boolean = () => true,
): Promise<void> {
  const blocks = Array.from(
    root.querySelectorAll<HTMLElement>(
      "figure.code-block[data-code-language]:not([data-highlight-attempted])",
    ),
  ).filter((block) => Boolean(block.dataset.codeLanguage));

  if (blocks.length === 0) {
    return;
  }

  let highlighter: HighlighterCore;
  try {
    highlighter = await getHighlighter();
  } catch (error) {
    console.warn("Syntax highlighting is unavailable.", error);
    return;
  }

  for (const block of blocks) {
    if (!isCurrent() || !block.isConnected) {
      return;
    }

    block.dataset.highlightAttempted = "true";
    const language = block.dataset.codeLanguage as CodeLanguage | undefined;
    const code = block.querySelector("code")?.textContent;
    if (!language || code === undefined) {
      continue;
    }

    try {
      const html = highlighter.codeToHtml(code, {
        lang: language,
        themes: {
          light: "min-light",
          dark: "min-dark",
        },
        defaultColor: false,
      });
      const pre = block.querySelector<HTMLElement>("pre.code-content");
      if (pre && block.isConnected) {
        applyShikiHtml(pre, html);
      }
    } catch (error) {
      block.dataset.highlightAttempted = "failed";
      console.warn(`Could not highlight ${language} code.`, error);
    }

    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => resolve());
    });
  }
}
