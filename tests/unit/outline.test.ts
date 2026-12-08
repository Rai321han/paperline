import { describe, expect, it, vi } from "vitest";
import {
  OutlineController,
  extractOutline,
} from "../../src/document/outline";
import type { OutlineEntry } from "../../src/types";

function buildDocument() {
  const container = document.createElement("nav");
  const article = document.createElement("article");
  const scrollRoot = document.createElement("div");
  article.innerHTML = `
    <h1 id="h-first">First <em>chapter</em></h1>
    <h2 id="h-second">  Second
      chapter </h2>
    <h3>Missing ID</h3>
  `;
  scrollRoot.append(article);
  document.body.append(container, scrollRoot);
  return { container, article, scrollRoot };
}

describe("extractOutline", () => {
  it("collects headings with IDs and normalized text", () => {
    const { article } = buildDocument();
    expect(extractOutline(article)).toEqual<OutlineEntry[]>([
      { id: "h-first", text: "First chapter", level: 1 },
      { id: "h-second", text: "Second chapter", level: 2 },
    ]);
  });

  it("returns an empty outline when no headings have IDs", () => {
    const article = document.createElement("article");
    article.innerHTML = "<h1>No id</h1>";
    expect(extractOutline(article)).toEqual([]);
  });
});

describe("OutlineController", () => {
  it("renders an empty state", () => {
    const { container, article, scrollRoot } = buildDocument();
    const outline = new OutlineController(container, article, scrollRoot);
    outline.setEntries([]);

    expect(container.querySelector(".sidebar-empty")?.textContent).toBe(
      "No headings in this document.",
    );
    outline.destroy();
  });

  it("renders accessible outline links with depth", () => {
    const { container, article, scrollRoot } = buildDocument();
    const outline = new OutlineController(container, article, scrollRoot);
    outline.setEntries(extractOutline(article));

    const links = container.querySelectorAll<HTMLAnchorElement>(
      "[data-outline-id]",
    );
    expect(links).toHaveLength(2);
    expect(links[0]?.getAttribute("href")).toBe("#h-first");
    expect(links[0]?.title).toBe("First chapter");
    expect(links[1]?.closest("li")?.style.getPropertyValue("--outline-depth")).toBe(
      "1",
    );
    outline.destroy();
  });

  it("scrolls to a heading when a link is clicked", () => {
    const { container, article, scrollRoot } = buildDocument();
    const outline = new OutlineController(container, article, scrollRoot);
    outline.setEntries(extractOutline(article));

    scrollRoot.scrollTop = 50;
    vi.spyOn(scrollRoot, "getBoundingClientRect").mockReturnValue({
      top: 0,
      bottom: 500,
      left: 0,
      right: 500,
      width: 500,
      height: 500,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    const secondHeading = document.getElementById("h-second");
    vi.spyOn(secondHeading!, "getBoundingClientRect").mockReturnValue({
      top: 100,
      bottom: 130,
      left: 0,
      right: 300,
      width: 300,
      height: 30,
      x: 0,
      y: 100,
      toJSON: () => ({}),
    });
    const scrollTo = vi.spyOn(scrollRoot, "scrollTo");

    container
      .querySelector<HTMLAnchorElement>('[data-outline-id="h-second"]')
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(scrollTo).toHaveBeenCalledWith({
      top: 126,
      behavior: "smooth",
    });
    outline.destroy();
  });

  it("ignores clicks and missing headings", () => {
    const { container, article, scrollRoot } = buildDocument();
    const outline = new OutlineController(container, article, scrollRoot);
    outline.setEntries(extractOutline(article));
    const scrollTo = vi.spyOn(scrollRoot, "scrollTo");

    expect(() => outline.scrollTo("missing")).not.toThrow();
    container.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(scrollTo).not.toHaveBeenCalled();
    outline.destroy();
  });

  it("marks the current section on scroll", async () => {
    const { container, article, scrollRoot } = buildDocument();
    const outline = new OutlineController(container, article, scrollRoot);
    outline.setEntries(extractOutline(article));

    vi.spyOn(scrollRoot, "getBoundingClientRect").mockReturnValue({
      top: 0,
      bottom: 500,
      left: 0,
      right: 500,
      width: 500,
      height: 500,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    for (const id of ["h-first", "h-second"]) {
      vi.spyOn(document.getElementById(id)!, "getBoundingClientRect").mockReturnValue({
        top: 10,
        bottom: 40,
        left: 0,
        right: 300,
        width: 300,
        height: 30,
        x: 0,
        y: 10,
        toJSON: () => ({}),
      });
    }

    scrollRoot.dispatchEvent(new Event("scroll"));
    await new Promise((resolve) => window.setTimeout(resolve, 60));

    const current = container.querySelector('[aria-current="location"]');
    expect(current?.getAttribute("data-outline-id")).toBe("h-second");
    outline.destroy();
  });
});
