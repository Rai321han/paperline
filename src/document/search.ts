export interface SearchState {
  query: string;
  total: number;
  activeIndex: number;
  truncated: boolean;
}

const MAX_SEARCH_MATCHES = 2000;
const IGNORED_ANCESTORS =
  ".diagram-block, .katex, script, style, svg, [data-search-ignore]";

export class DocumentSearch {
  private marks: HTMLElement[] = [];
  private activeIndex = -1;
  private query = "";
  private truncated = false;

  constructor(private readonly root: HTMLElement) {}

  getState(): SearchState {
    return {
      query: this.query,
      total: this.marks.length,
      activeIndex: this.activeIndex,
      truncated: this.truncated,
    };
  }

  search(query: string, scrollToFirst = true): SearchState {
    const normalized = query.trim();
    this.clear();

    if (!normalized) {
      return this.getState();
    }

    this.query = normalized;
    const expression = new RegExp(escapeRegExp(normalized), "giu");
    const textNodes = collectTextNodes(this.root);

    for (const node of textNodes) {
      if (this.marks.length >= MAX_SEARCH_MATCHES) {
        this.truncated = true;
        break;
      }

      const text = node.nodeValue ?? "";
      const matches: RegExpExecArray[] = [];
      expression.lastIndex = 0;

      for (
        let match = expression.exec(text);
        match !== null;
        match = expression.exec(text)
      ) {
        matches.push(match);
        if (this.marks.length + matches.length >= MAX_SEARCH_MATCHES) {
          this.truncated = true;
          break;
        }
      }

      if (matches.length > 0) {
        this.wrapMatches(node, matches);
      }
    }

    if (this.marks.length > 0) {
      this.setActive(0, scrollToFirst);
    }

    return this.getState();
  }

  next(): SearchState {
    if (this.marks.length === 0) {
      return this.getState();
    }

    this.setActive((this.activeIndex + 1) % this.marks.length, true);
    return this.getState();
  }

  previous(): SearchState {
    if (this.marks.length === 0) {
      return this.getState();
    }

    const nextIndex =
      (this.activeIndex - 1 + this.marks.length) % this.marks.length;
    this.setActive(nextIndex, true);
    return this.getState();
  }

  clear(): SearchState {
    for (const mark of this.marks) {
      const parent = mark.parentNode;
      if (!parent) {
        continue;
      }

      parent.replaceChild(
        this.root.ownerDocument.createTextNode(mark.textContent ?? ""),
        mark,
      );
      parent.normalize();
    }

    this.marks = [];
    this.activeIndex = -1;
    this.query = "";
    this.truncated = false;
    return this.getState();
  }

  private wrapMatches(
    node: Text,
    matches: RegExpExecArray[],
  ): void {
    const doc = this.root.ownerDocument;
    const fragment = doc.createDocumentFragment();
    let cursor = 0;

    for (const match of matches) {
      const index = match.index;
      const matchedText = match[0];

      if (index > cursor) {
        fragment.append(
          doc.createTextNode((node.nodeValue ?? "").slice(cursor, index)),
        );
      }

      const mark = doc.createElement("mark");
      mark.className = "search-match";
      mark.textContent = matchedText;
      fragment.append(mark);
      this.marks.push(mark);
      cursor = index + matchedText.length;
    }

    if (cursor < (node.nodeValue ?? "").length) {
      fragment.append(
        doc.createTextNode((node.nodeValue ?? "").slice(cursor)),
      );
    }

    node.replaceWith(fragment);
  }

  private setActive(index: number, scroll: boolean): void {
    const previous = this.marks[this.activeIndex];
    previous?.classList.remove("is-active");

    this.activeIndex = index;
    const current = this.marks[index];
    current?.classList.add("is-active");

    if (scroll && current) {
      current.scrollIntoView({
        block: "center",
        inline: "nearest",
        behavior: "auto",
      });
    }
  }
}

function collectTextNodes(root: HTMLElement): Text[] {
  const nodes: Text[] = [];
  const walker = root.ownerDocument.createTreeWalker(
    root,
    NodeFilter.SHOW_TEXT,
    {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent || !node.nodeValue?.trim()) {
          return NodeFilter.FILTER_REJECT;
        }

        if (parent.closest(IGNORED_ANCESTORS)) {
          return NodeFilter.FILTER_REJECT;
        }

        return NodeFilter.FILTER_ACCEPT;
      },
    },
  );

  while (walker.nextNode()) {
    if (walker.currentNode instanceof Text) {
      nodes.push(walker.currentNode);
    }
  }

  return nodes;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
