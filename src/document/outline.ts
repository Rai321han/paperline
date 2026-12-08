import { prefersReducedMotion } from "../lib/text";
import type { OutlineEntry } from "../types";

export function extractOutline(root: HTMLElement): OutlineEntry[] {
  return Array.from(
    root.querySelectorAll<HTMLHeadingElement>("h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]"),
  ).map((heading) => ({
    id: heading.id,
    text:
      heading.textContent?.replace(/\s+/g, " ").trim() ||
      "Untitled section",
    level: Number(heading.tagName.slice(1)),
  }));
}

export class OutlineController {
  private entries: OutlineEntry[] = [];
  private activeId: string | null = null;
  private frame: number | null = null;
  private readonly doc: Document;

  constructor(
    private readonly container: HTMLElement,
    private readonly article: HTMLElement,
    private readonly scrollRoot: HTMLElement,
  ) {
    this.doc = container.ownerDocument;
    this.container.addEventListener("click", this.handleClick);
    this.scrollRoot.addEventListener("scroll", this.scheduleUpdate, {
      passive: true,
    });
  }

  setEntries(entries: OutlineEntry[]): void {
    this.entries = entries;
    this.activeId = null;
    this.render();
    this.scheduleUpdate();
  }

  destroy(): void {
    this.container.removeEventListener("click", this.handleClick);
    this.scrollRoot.removeEventListener("scroll", this.scheduleUpdate);
    if (this.frame !== null) {
      cancelAnimationFrame(this.frame);
      this.frame = null;
    }
  }

  scrollTo(id: string): void {
    const heading = this.doc.getElementById(id);
    if (!heading || !this.article.contains(heading)) {
      return;
    }

    const scrollRect = this.scrollRoot.getBoundingClientRect();
    const headingRect = heading.getBoundingClientRect();
    const target =
      this.scrollRoot.scrollTop +
      headingRect.top -
      scrollRect.top -
      24;

    this.scrollRoot.scrollTo({
      top: Math.max(0, target),
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  }

  private render(): void {
    if (this.entries.length === 0) {
      const empty = this.doc.createElement("p");
      empty.className = "sidebar-empty";
      empty.textContent = "No headings in this document.";
      this.container.replaceChildren(empty);
      return;
    }

    const list = this.doc.createElement("ol");
    list.className = "outline-list";

    for (const entry of this.entries) {
      const item = this.doc.createElement("li");
      item.className = "outline-item";
      item.style.setProperty("--outline-depth", String(entry.level - 1));

      const link = this.doc.createElement("a");
      link.className = "outline-link";
      link.href = `#${entry.id}`;
      link.dataset.outlineId = entry.id;
      link.textContent = entry.text;
      link.title = entry.text;

      item.append(link);
      list.append(item);
    }

    this.container.replaceChildren(list);
  }

  private readonly handleClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }

    const link = target.closest<HTMLAnchorElement>("[data-outline-id]");
    if (!link) {
      return;
    }

    event.preventDefault();
    const id = link.dataset.outlineId;
    if (id) {
      this.scrollTo(id);
    }
  };

  private readonly scheduleUpdate = (): void => {
    if (this.frame !== null) {
      return;
    }

    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      this.updateActive();
    });
  };

  private updateActive(): void {
    if (this.entries.length === 0) {
      return;
    }

    const threshold =
      this.scrollRoot.getBoundingClientRect().top + 96;
    let active: string | null =
      this.entries[0]?.id ?? null;

    for (const entry of this.entries) {
      const heading = this.doc.getElementById(entry.id);
      if (!heading) {
        continue;
      }

      if (heading.getBoundingClientRect().top <= threshold) {
        active = entry.id;
      } else {
        break;
      }
    }

    if (active === this.activeId) {
      return;
    }

    this.activeId = active;
    for (const link of this.container.querySelectorAll<HTMLAnchorElement>(
      "[data-outline-id]",
    )) {
      if (link.dataset.outlineId === active) {
        link.setAttribute("aria-current", "location");
      } else {
        link.removeAttribute("aria-current");
      }
    }
  }
}
