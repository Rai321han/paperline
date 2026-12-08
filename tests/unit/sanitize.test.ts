import { describe, expect, it } from "vitest";
import {
  sanitizeDiagramSvg,
  sanitizeDocumentHtml,
} from "../../src/markdown/sanitize";

describe("sanitizeDocumentHtml", () => {
  it("removes scripts, frames, forms, and dangerous attributes", () => {
    const html = sanitizeDocumentHtml(`
      <script>alert(1)</script>
      <iframe src="https://example.com"></iframe>
      <object data="x"></object>
      <form action="https://example.com"><input name="x"></form>
      <p onclick="alert(1)" style="background:url(javascript:alert(1))">Text</p>
      <a href="javascript:alert(1)" target="_blank">Bad link</a>
    `);
    const container = document.createElement("div");
    container.innerHTML = html;

    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("iframe")).toBeNull();
    expect(container.querySelector("object")).toBeNull();
    expect(container.querySelector("form")).toBeNull();
    expect(container.querySelector("p")?.hasAttribute("onclick")).toBe(false);
    expect(container.querySelector("p")?.hasAttribute("style")).toBe(false);
    expect(container.querySelector("a")?.hasAttribute("href")).toBe(false);
    expect(container.querySelector("a")?.hasAttribute("target")).toBe(false);
  });

  it("keeps safe links and relative images", () => {
    const html = sanitizeDocumentHtml(`
      <a href="https://example.com/path">External</a>
      <a href="#section">Internal</a>
      <img src="./images/diagram.png" alt="Diagram">
    `);
    const container = document.createElement("div");
    container.innerHTML = html;

    expect(container.querySelector('a[href="https://example.com/path"]')).not.toBeNull();
    expect(container.querySelector('a[href="#section"]')).not.toBeNull();

    const image = container.querySelector("img");
    expect(image?.getAttribute("src")).toBe("./images/diagram.png");
    expect(image?.getAttribute("loading")).toBe("lazy");
    expect(image?.getAttribute("decoding")).toBe("async");
    expect(image?.getAttribute("referrerpolicy")).toBe("no-referrer");
  });

  it("blocks remote, absolute, and data image sources", () => {
    const html = sanitizeDocumentHtml(`
      <img src="https://example.com/a.png">
      <img src="//example.com/a.png">
      <img src="/absolute.png">
      <img src="data:image/svg+xml,<svg></svg>">
      <img src="C:\\images\\a.png">
    `);
    const container = document.createElement("div");
    container.innerHTML = html;

    for (const image of container.querySelectorAll("img")) {
      expect(image.hasAttribute("src")).toBe(false);
    }
  });

  it("disables task list inputs and removes identifying attributes", () => {
    const html = sanitizeDocumentHtml(
      '<input type="checkbox" checked name="task" value="1" form="x">',
    );
    const container = document.createElement("div");
    container.innerHTML = html;

    const input = container.querySelector("input");
    expect(input?.type).toBe("checkbox");
    expect(input?.disabled).toBe(true);
    expect(input?.hasAttribute("name")).toBe(false);
    expect(input?.hasAttribute("value")).toBe(false);
    expect(input?.hasAttribute("form")).toBe(false);
  });

  it("does not retain style tags", () => {
    const html = sanitizeDocumentHtml(
      "<style>body { background: red }</style><p>Safe</p>",
    );
    expect(html).not.toContain("<style");
    expect(html).toContain("<p>Safe</p>");
  });
});

describe("sanitizeDiagramSvg", () => {
  it("removes scripts, foreign objects, and event handlers", () => {
    const svg = sanitizeDiagramSvg(`
      <svg xmlns="http://www.w3.org/2000/svg">
        <script>alert(1)</script>
        <foreignObject><div>HTML</div></foreignObject>
        <path d="M0 0" onclick="alert(1)" />
        <rect width="10" height="10" />
      </svg>
    `);
    const container = document.createElement("div");
    container.innerHTML = svg;

    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("foreignObject")).toBeNull();
    expect(container.querySelector("path")?.hasAttribute("onclick")).toBe(false);
    expect(container.querySelector("rect")).not.toBeNull();
  });

  it("removes external references but keeps local fragments", () => {
    const svg = sanitizeDiagramSvg(`
      <svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">
        <defs><linearGradient id="paint"></linearGradient></defs>
        <use href="https://example.com/icon.svg#icon"></use>
        <use xlink:href="#paint"></use>
        <image href="data:image/png;base64,abc"></image>
      </svg>
    `);
    const container = document.createElement("div");
    container.innerHTML = svg;

    const uses = container.querySelectorAll("use");
    expect(uses[0]?.hasAttribute("href")).toBe(false);
    expect(uses[1]?.getAttribute("xlink:href")).toBe("#paint");
    expect(container.querySelector("image")?.hasAttribute("href")).toBe(false);
  });

  it("preserves diagram geometry so the SVG is not blank", () => {
    const svg = sanitizeDiagramSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="4 4 360 56" role="graphics-document document"><rect width="10" height="10" /></svg>',
    );
    const container = document.createElement("div");
    container.innerHTML = svg;

    const element = container.querySelector("svg");
    expect(element?.getAttribute("width")).toBe("100%");
    expect(element?.getAttribute("viewBox")).toBe("4 4 360 56");
  });

  it("removes CSS URLs from inline styles", () => {
    const svg = sanitizeDiagramSvg(
      '<svg xmlns="http://www.w3.org/2000/svg"><rect style="fill:url(https://example.com/x)" /></svg>',
    );
    expect(svg).not.toContain("url(");
  });
});
