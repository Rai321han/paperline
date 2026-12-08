import { describe, expect, it } from "vitest";
import { highlightCodeBlocks } from "../../src/highlight/shiki";
import { MarkdownRenderer } from "../../src/markdown/renderer";

describe("Shiki highlighting", () => {
  it("highlights supported code blocks in place", async () => {
    const article = document.createElement("article");
    document.body.append(article);
    const { html } = new MarkdownRenderer().render(
      '```rust\nfn main() {\n    println!("Hello");\n}\n```\n\n```js\nconst answer = 42;\n```',
    );
    article.innerHTML = html;

    await highlightCodeBlocks(article);

    const blocks = article.querySelectorAll<HTMLElement>(
      "figure.code-block[data-code-language]",
    );
    expect(blocks).toHaveLength(2);
    expect(blocks[0]?.dataset.highlightAttempted).toBe("true");
    expect(blocks[0]?.querySelector<HTMLElement>("pre")?.dataset.highlighted).toBe(
      "true",
    );
    expect(blocks[0]?.querySelector(".shiki")).not.toBeNull();
    expect(blocks[0]?.querySelectorAll("span").length).toBeGreaterThan(0);
    expect(blocks[1]?.querySelector<HTMLElement>("pre")?.dataset.highlighted).toBe(
      "true",
    );
  });

  it("leaves unknown languages readable and unhighlighted", async () => {
    const article = document.createElement("article");
    document.body.append(article);
    const { html } = new MarkdownRenderer().render(
      "```unknown\nplain text\n```",
    );
    article.innerHTML = html;

    await highlightCodeBlocks(article);

    const block = article.querySelector<HTMLElement>("figure.code-block");
    expect(block?.dataset.highlightAttempted).toBeUndefined();
    expect(block?.querySelector("code")?.textContent).toBe("plain text\n");
    expect(block?.querySelector(".shiki")).toBeNull();
  });
});
