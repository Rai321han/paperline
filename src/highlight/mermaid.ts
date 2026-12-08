import { sanitizeDiagramSvg } from "../markdown/sanitize";
import type { DiagramSource, ResolvedTheme } from "../types";

const MAX_CACHED_DIAGRAMS = 60;

export class MermaidRenderer {
  private modulePromise: Promise<typeof import("mermaid")> | null = null;
  private queue: Promise<void> = Promise.resolve();
  private generation = 0;
  private counter = 0;
  private readonly cache = new Map<string, string>();

  renderAll(
    root: HTMLElement,
    diagrams: readonly DiagramSource[],
    theme: ResolvedTheme,
  ): Promise<void> {
    const generation = ++this.generation;

    this.queue = this.queue
      .then(async () => {
        if (generation !== this.generation || diagrams.length === 0) {
          return;
        }

        const mermaid = await this.loadMermaid();
        if (generation !== this.generation) {
          return;
        }

        mermaid.default.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          suppressErrorRendering: true,
          theme: theme === "dark" ? "dark" : "default",
          htmlLabels: false,
          fontFamily: "Inter Variable, Noto Serif Bengali Variable, sans-serif",
          maxTextSize: 100_000,
          flowchart: {
            htmlLabels: false,
            useMaxWidth: true,
          },
          sequence: {
            useMaxWidth: true,
          },
          gantt: {
            useMaxWidth: true,
          },
        });

        for (const diagram of diagrams) {
          if (generation !== this.generation) {
            return;
          }

          const block = root.querySelector<HTMLElement>(
            `[data-diagram-id="${cssEscape(diagram.id)}"]`,
          );
          if (!block || !block.isConnected) {
            continue;
          }

          const cacheKey = `${theme}\u0000${diagram.source}`;
          const cached = this.cache.get(cacheKey);
          if (cached) {
            this.showSvg(block, cached);
            continue;
          }

          try {
            this.counter += 1;
            const result = await mermaid.default.render(
              `paperline-mermaid-${this.counter}`,
              diagram.source,
            );
            if (generation !== this.generation) {
              return;
            }

            const svg = sanitizeDiagramSvg(result.svg);
            this.remember(cacheKey, svg);
            this.showSvg(block, svg);
          } catch (error) {
            console.warn("Could not render Mermaid diagram.", error);
            if (generation === this.generation) {
              this.showError(block, diagram.source);
            }
          }
        }
      })
      .catch((error: unknown) => {
        console.warn("Mermaid is unavailable.", error);
      });

    return this.queue;
  }

  private async loadMermaid(): Promise<typeof import("mermaid")> {
    this.modulePromise ??= import("mermaid").catch((error: unknown) => {
      this.modulePromise = null;
      throw error;
    });

    return this.modulePromise;
  }

  private showSvg(block: HTMLElement, svg: string): void {
    const stage = block.querySelector<HTMLElement>(".diagram-stage");
    if (!stage) {
      return;
    }

    stage.innerHTML = svg;
    block.dataset.diagramState = "ready";
    block.removeAttribute("aria-busy");
    block.setAttribute("tabindex", "0");
    block.setAttribute("role", "button");
    block.setAttribute(
      "aria-label",
      "Mermaid diagram. Open full screen view.",
    );
    const svgElement = stage.querySelector("svg");
    svgElement?.setAttribute("role", "img");
  }

  private showError(block: HTMLElement, source: string): void {
    const stage = block.querySelector<HTMLElement>(".diagram-stage");
    if (!stage) {
      return;
    }

    const doc = block.ownerDocument;
    const fallback = doc.createElement("div");
    fallback.className = "diagram-error";

    const message = doc.createElement("p");
    message.textContent = "This diagram could not be rendered.";

    const details = doc.createElement("details");
    const summary = doc.createElement("summary");
    summary.textContent = "Show diagram source";
    const pre = doc.createElement("pre");
    const code = doc.createElement("code");
    code.textContent = source;
    pre.append(code);
    details.append(summary, pre);
    fallback.append(message, details);

    stage.replaceChildren(fallback);
    block.dataset.diagramState = "error";
    block.removeAttribute("aria-busy");
    block.removeAttribute("tabindex");
    block.removeAttribute("role");
    block.setAttribute("aria-label", "Mermaid diagram");
  }

  private remember(key: string, svg: string): void {
    if (this.cache.size >= MAX_CACHED_DIAGRAMS) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) {
        this.cache.delete(oldest);
      }
    }

    this.cache.set(key, svg);
  }
}

function cssEscape(value: string): string {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
    return CSS.escape(value);
  }

  return value.replace(/["\\]/g, "\\$&");
}
