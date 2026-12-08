import { describe, expect, it } from "vitest";
import { MermaidRenderer } from "../../src/highlight/mermaid";
import { MarkdownRenderer } from "../../src/markdown/renderer";

describe("MermaidRenderer", () => {
  it("lazily renders and sanitizes a Mermaid diagram", async () => {
    const article = document.createElement("article");
    document.body.append(article);
    const { html, diagrams } = new MarkdownRenderer().render(
      "```mermaid\nflowchart LR\n  Write[Write Markdown] --> Read[Read quietly]\n```",
    );
    article.innerHTML = html;

    const renderer = new MermaidRenderer();
    await renderer.renderAll(article, diagrams, "light");

    const block = article.querySelector<HTMLElement>(".diagram-block");
    expect(block?.dataset.diagramState).toBe("ready");
    expect(block?.hasAttribute("aria-busy")).toBe(false);
    expect(
      block?.querySelector("[data-copy-diagram] svg"),
    ).not.toBeNull();
    const svg = block?.querySelector(".diagram-stage svg");
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute("role")).toBe("img");
    expect(svg?.querySelector("script")).toBeNull();
    expect(svg?.querySelector("foreignObject")).toBeNull();
    expect(svg?.getAttribute("viewBox")).toBeTruthy();
    expect(svg?.textContent).toContain("Read quietly");
  });

  it("shows a source fallback for invalid diagrams", async () => {
    const article = document.createElement("article");
    document.body.append(article);
    const { html, diagrams } = new MarkdownRenderer().render(
      "```mermaid\nthis is not valid mermaid syntax ###\n```",
    );
    article.innerHTML = html;

    const renderer = new MermaidRenderer();
    await renderer.renderAll(article, diagrams, "light");

    const block = article.querySelector<HTMLElement>(".diagram-block");
    expect(block?.dataset.diagramState).toBe("error");
    expect(block?.querySelector(".diagram-error")?.textContent).toContain(
      "This diagram could not be rendered.",
    );
    expect(block?.querySelector("pre")?.textContent).toContain(
      "this is not valid mermaid syntax",
    );
  });

  it("re-renders cached diagrams when the theme changes", async () => {
    const article = document.createElement("article");
    document.body.append(article);
    const { html, diagrams } = new MarkdownRenderer().render(
      "```mermaid\nflowchart TD\n  A[Start] --> B[Finish]\n```",
    );
    article.innerHTML = html;

    const renderer = new MermaidRenderer();
    await renderer.renderAll(article, diagrams, "light");
    const lightSvg = article.querySelector(".diagram-stage svg")?.outerHTML;

    await renderer.renderAll(article, diagrams, "dark");
    const darkSvg = article.querySelector(".diagram-stage svg")?.outerHTML;

    expect(lightSvg).toBeTruthy();
    expect(darkSvg).toBeTruthy();
    expect(darkSvg).not.toBe(lightSvg);
  });
});
