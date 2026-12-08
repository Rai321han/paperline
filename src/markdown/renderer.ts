import { footnote } from "@mdit/plugin-footnote";
import { katex } from "@mdit/plugin-katex";
import { tasklist } from "@mdit/plugin-tasklist";
import MarkdownIt, {
  type MarkdownIt as MarkdownItInstance,
  type Token,
} from "markdown-it";
import { COPY_ICON } from "../lib/icons";
import { HeadingSlugger } from "../lib/slug";
import { escapeHtml } from "../lib/text";
import type { DiagramSource } from "../types";
import {
  codeLanguageLabel,
  normalizeCodeLanguage,
} from "../highlight/languages";
import { sanitizeDocumentHtml } from "./sanitize";

export interface RenderResult {
  html: string;
  diagrams: DiagramSource[];
}

function renderPlainFence(token: Token): string {
  const info = token.info.trim();
  const rawLanguage = info.split(/\s+/, 1)[0] ?? "";
  const language = normalizeCodeLanguage(rawLanguage);
  const label = codeLanguageLabel(rawLanguage, language);
  const languageAttribute = language ?? "";

  return `<figure class="code-block" data-code-block data-code-language="${escapeHtml(languageAttribute)}"><figcaption class="code-toolbar"><span class="code-language">${escapeHtml(label)}</span><button class="copy-code" type="button" data-copy-code aria-label="Copy code">${COPY_ICON}<span>Copy</span></button></figcaption><pre class="code-content"><code>${escapeHtml(token.content)}</code></pre></figure>`;
}

export class MarkdownRenderer {
  private readonly md: MarkdownItInstance;

  constructor() {
    this.md = new MarkdownIt({
      html: false,
      linkify: true,
      typographer: false,
      breaks: false,
    });

    this.md.use(footnote);
    this.md.use(tasklist, {
      disabled: true,
      label: false,
    });
    this.md.use(katex, {
      throwOnError: false,
      strict: "warn",
      trust: false,
    });

    this.installHeadingIds();
    this.installTableWrapping();
    this.installFences();
  }

  render(markdown: string): RenderResult {
    const diagrams: DiagramSource[] = [];
    let diagramCount = 0;
    const env: Record<string, unknown> = {};

    const previousFence = this.md.renderer.rules.fence;
    this.md.renderer.rules.fence = (tokens, index) => {
      const token = tokens[index];
      if (!token) {
        return "";
      }

      const info = token.info.trim();
      const rawLanguage = info.split(/\s+/, 1)[0] ?? "";
      if (rawLanguage.toLowerCase() === "mermaid") {
        diagramCount += 1;
        const id = `diagram-${diagramCount}`;
        diagrams.push({ id, source: token.content.trimEnd() });
        return `<figure class="diagram-block" data-diagram-id="${id}" data-diagram-state="pending" aria-busy="true" aria-label="Mermaid diagram"><div class="diagram-stage"><div class="diagram-loading" role="status"><span class="spinner" aria-hidden="true"></span><span>Rendering diagram</span></div></div><button class="diagram-open" type="button" data-open-diagram aria-label="Open Mermaid diagram full screen" title="Open full screen"></button><button class="diagram-copy" type="button" data-copy-diagram aria-label="Copy Mermaid source" title="Copy Mermaid source">${COPY_ICON}</button></figure>`;
      }

      return renderPlainFence(token);
    };

    try {
      const rendered = this.md.render(markdown, env);
      return {
        html: sanitizeDocumentHtml(rendered),
        diagrams,
      };
    } finally {
      if (previousFence) {
        this.md.renderer.rules.fence = previousFence;
      } else {
        delete this.md.renderer.rules.fence;
      }
    }
  }

  private installHeadingIds(): void {
    this.md.core.ruler.push("paperline_heading_ids", (state) => {
      const slugger = new HeadingSlugger();

      for (let index = 0; index < state.tokens.length; index += 1) {
        const token = state.tokens[index];
        if (!token || token.type !== "heading_open") {
          continue;
        }

        const inline = state.tokens[index + 1];
        const text = inline?.content ?? "";
        token.attrSet("id", slugger.slug(text));
      }
    });
  }

  private installTableWrapping(): void {
    const defaultOpen = this.md.renderer.rules.table_open;
    const defaultClose = this.md.renderer.rules.table_close;

    this.md.renderer.rules.table_open = (
      tokens,
      index,
      options,
      env,
      self,
    ) => {
      const html = defaultOpen
        ? defaultOpen(tokens, index, options, env, self)
        : self.renderToken(tokens, index, options);
      return `<div class="table-scroll">${html}`;
    };

    this.md.renderer.rules.table_close = (
      tokens,
      index,
      options,
      env,
      self,
    ) => {
      const html = defaultClose
        ? defaultClose(tokens, index, options, env, self)
        : self.renderToken(tokens, index, options);
      return `${html}</div>`;
    };
  }

  private installFences(): void {
    this.md.renderer.rules.fence = (tokens, index) => {
      const token = tokens[index];
      return token ? renderPlainFence(token) : "";
    };
  }
}
