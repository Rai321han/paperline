import { describe, expect, it } from "vitest";
import { MarkdownRenderer } from "../../src/markdown/renderer";

function container(html: string): HTMLElement {
  const element = document.createElement("div");
  element.innerHTML = html;
  return element;
}

describe("MarkdownRenderer", () => {
  it("renders headings with stable, deduplicated IDs", () => {
    const renderer = new MarkdownRenderer();
    const { html } = renderer.render("# Overview\n\n## Overview\n\n### বাংলা");

    const element = container(html);
    const headings = element.querySelectorAll("h1, h2, h3");
    expect(Array.from(headings, (heading) => heading.id)).toEqual([
      "h-overview",
      "h-overview-2",
      "h-বাংলা",
    ]);
  });

  it("wraps tables for horizontal scrolling", () => {
    const renderer = new MarkdownRenderer();
    const { html } = renderer.render(
      "| Name | Value |\n| --- | ---: |\n| A | 1 |",
    );
    const element = container(html);

    expect(element.querySelector(".table-scroll > table")).not.toBeNull();
    expect(element.querySelector("th")?.textContent).toBe("Name");
  });

  it("renders plain fenced code with labels and safely escaped content", () => {
    const renderer = new MarkdownRenderer();
    const { html, diagrams } = renderer.render(
      '```rust\nfn main() { println!("<hello>"); }\n```',
    );
    const element = container(html);

    expect(diagrams).toEqual([]);
    expect(
      element.querySelector("figure.code-block")?.getAttribute(
        "data-code-language",
      ),
    ).toBe("rust");
    expect(element.querySelector(".code-language")?.textContent).toBe("Rust");
    expect(element.querySelector("button[data-copy-code]")).not.toBeNull();
    expect(element.querySelector("code")?.textContent).toContain("<hello>");
    expect(element.querySelector("code")?.querySelector("hello")).toBeNull();
  });

  it("normalizes aliases and falls back for unknown languages", () => {
    const renderer = new MarkdownRenderer();
    const { html } = renderer.render(
      "```js\nalert(1)\n```\n\n```brainfuck\n+++\n```",
    );
    const element = container(html);
    const blocks = element.querySelectorAll("figure.code-block");

    expect(blocks[0]?.getAttribute("data-code-language")).toBe("javascript");
    expect(blocks[0]?.querySelector(".code-language")?.textContent).toBe(
      "JavaScript",
    );
    expect(blocks[1]?.getAttribute("data-code-language")).toBe("");
    expect(blocks[1]?.querySelector(".code-language")?.textContent).toBe(
      "brainfuck",
    );
  });

  it("extracts Mermaid diagrams without rendering them inline", () => {
    const renderer = new MarkdownRenderer();
    const { html, diagrams } = renderer.render(
      "```mermaid\nflowchart LR\n  A --> B\n\n```\n\n```mermaid\ngraph TD\n  C --> D\n```",
    );
    const element = container(html);

    expect(diagrams).toEqual([
      { id: "diagram-1", source: "flowchart LR\n  A --> B" },
      { id: "diagram-2", source: "graph TD\n  C --> D" },
    ]);
    expect(element.querySelectorAll(".diagram-block")).toHaveLength(2);
    const first = element.querySelector<HTMLElement>(
      '[data-diagram-id="diagram-1"]',
    );
    expect(first?.getAttribute("data-diagram-state")).toBe("pending");
    expect(first?.querySelector("[data-open-diagram]")).not.toBeNull();
    expect(first?.querySelector("[data-copy-diagram]")).not.toBeNull();
    expect(element.querySelector(".diagram-block svg")).toBeNull();
  });

  it("sanitizes hostile Markdown and raw HTML", () => {
    const renderer = new MarkdownRenderer();
    const { html } = renderer.render(`
[bad](javascript:alert(1))
<img src="https://example.com/tracker.png" onerror="alert(1)">
<script>alert(1)</script>
<iframe src="https://example.com"></iframe>

[good](https://example.com/read)
![Local](./local.png)
`);
    const element = container(html);

    expect(element.querySelector("script")).toBeNull();
    expect(element.querySelector("iframe")).toBeNull();
    expect(element.querySelector("img[onerror]")).toBeNull();
    expect(element.querySelector('a[href^="javascript"]')).toBeNull();
    expect(element.querySelector('a[href="https://example.com/read"]')).not.toBeNull();
    expect(element.querySelector('img[src="./local.png"]')).not.toBeNull();
    expect(element.querySelector('img[src^="https:"]')).toBeNull();
  });

  it("supports task lists, footnotes, math, and automatic links", () => {
    const renderer = new MarkdownRenderer();
    const { html } = renderer.render(`
- [x] Finished
- [ ] Waiting

A note.[^1]

[^1]: The footnote.

Inline math $x^2 + y^2$.

$$\\int_0^1 x\\,dx$$

https://example.com
`);
    const element = container(html);
    const checkboxes = element.querySelectorAll<HTMLInputElement>(
      'input[type="checkbox"]',
    );

    expect(checkboxes).toHaveLength(2);
    expect(checkboxes[0]?.checked).toBe(true);
    expect(checkboxes[1]?.checked).toBe(false);
    expect(element.querySelector(".footnotes")).not.toBeNull();
    expect(element.querySelectorAll(".katex").length).toBeGreaterThan(0);
    expect(element.querySelector('a[href="https://example.com"]')).not.toBeNull();
  });

  it("can render repeatedly without leaking fence state", () => {
    const renderer = new MarkdownRenderer();
    const first = renderer.render("```mermaid\ngraph LR\n A --> B\n```");
    const second = renderer.render("```js\nconst x = 1;\n```");
    const third = renderer.render("```mermaid\ngraph LR\n C --> D\n```");

    expect(first.diagrams).toHaveLength(1);
    expect(second.diagrams).toHaveLength(0);
    expect(second.html).toContain("javascript");
    expect(third.diagrams).toHaveLength(1);
    expect(third.diagrams[0]?.id).toBe("diagram-1");
  });
});
