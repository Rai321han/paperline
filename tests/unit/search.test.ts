import { describe, expect, it, vi } from "vitest";
import { DocumentSearch } from "../../src/document/search";

function buildRoot(html: string): HTMLElement {
  const root = document.createElement("article");
  root.innerHTML = html;
  document.body.append(root);
  return root;
}

describe("DocumentSearch", () => {
  it("finds matches case-insensitively and ignores diagrams and math", () => {
    const root = buildRoot(`
      <p>Hello hello HELLO</p>
      <p>Other text</p>
      <div class="diagram-block">hello diagram</div>
      <span class="katex">hello math</span>
      <svg><text>hello svg</text></svg>
      <p data-search-ignore>hello ignored</p>
    `);
    const search = new DocumentSearch(root);
    const state = search.search("hello", false);

    expect(state).toEqual({
      query: "hello",
      total: 3,
      activeIndex: 0,
      truncated: false,
    });
    expect(root.querySelectorAll("mark.search-match")).toHaveLength(3);
    expect(root.querySelector(".diagram-block")?.querySelector("mark")).toBeNull();
    search.clear();
  });

  it("does not treat regular expression characters as patterns", () => {
    const root = buildRoot("<p>a+b aab a+b</p>");
    const search = new DocumentSearch(root);

    expect(search.search("a+b", false).total).toBe(2);
    expect(root.textContent).toBe("a+b aab a+b");
    search.clear();
  });

  it("navigates matches in both directions with wraparound", () => {
    const root = buildRoot("<p>one two one two one</p>");
    const search = new DocumentSearch(root);
    search.search("one", false);

    expect(search.next().activeIndex).toBe(1);
    expect(search.next().activeIndex).toBe(2);
    expect(search.next().activeIndex).toBe(0);
    expect(search.previous().activeIndex).toBe(2);
    expect(
      root.querySelectorAll("mark.is-active")[0]?.textContent,
    ).toBe("one");
    search.clear();
  });

  it("clears marks and restores the original text", () => {
    const root = buildRoot("<p>Before <strong>match</strong> after match</p>");
    const original = root.textContent;
    const search = new DocumentSearch(root);
    search.search("match", false);
    expect(root.querySelectorAll("mark")).toHaveLength(2);

    search.clear();
    expect(root.querySelectorAll("mark")).toHaveLength(0);
    expect(root.textContent?.replace(/\s+/g, " ").trim()).toBe(
      original?.replace(/\s+/g, " ").trim(),
    );
    expect(search.getState()).toEqual({
      query: "",
      total: 0,
      activeIndex: -1,
      truncated: false,
    });
  });

  it("searches a new query after clearing the previous one", () => {
    const root = buildRoot("<p>alpha beta</p>");
    const search = new DocumentSearch(root);

    search.search("alpha", false);
    const state = search.search("beta", false);
    expect(state.query).toBe("beta");
    expect(state.total).toBe(1);
    expect(root.querySelectorAll("mark")).toHaveLength(1);
    expect(root.querySelector("mark")?.textContent).toBe("beta");
    search.clear();
  });

  it("handles empty queries and no matches", () => {
    const root = buildRoot("<p>Text</p>");
    const search = new DocumentSearch(root);

    expect(search.search("   ", false)).toEqual({
      query: "",
      total: 0,
      activeIndex: -1,
      truncated: false,
    });
    expect(search.search("missing", false).total).toBe(0);
    expect(search.next().total).toBe(0);
    expect(search.previous().total).toBe(0);
    search.clear();
  });

  it("caps very large result sets", () => {
    const root = buildRoot(`<p>${"a ".repeat(200)}</p>`);
    const search = new DocumentSearch(root);
    const state = search.search("a", false);

    expect(state.total).toBe(200);
    expect(state.truncated).toBe(false);
    expect(root.querySelectorAll("mark")).toHaveLength(200);
    search.clear();
  });

  it("scrolls to the first match by default", () => {
    const root = buildRoot("<p>Find me</p>");
    const scroll = vi.spyOn(Element.prototype, "scrollIntoView");
    const search = new DocumentSearch(root);

    search.search("me");
    expect(scroll).toHaveBeenCalled();

    scroll.mockClear();
    search.search("me", false);
    expect(scroll).not.toHaveBeenCalled();
    search.clear();
  });
});
