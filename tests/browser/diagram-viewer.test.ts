import { afterEach, describe, expect, it, vi } from "vitest";
import { DiagramViewer } from "../../src/document/diagram-viewer";

let viewer: DiagramViewer | null = null;

afterEach(() => {
  viewer?.destroy();
  viewer = null;
});

function createDiagramBlock(): HTMLElement {
  const article = document.createElement("article");
  article.innerHTML = `
    <figure class="diagram-block" data-diagram-state="ready">
      <div class="diagram-stage">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200" width="100%">
          <rect width="400" height="200" fill="none"></rect>
          <text x="20" y="40">Diagram</text>
        </svg>
      </div>
    </figure>
  `;
  document.body.append(article);
  const block = article.querySelector<HTMLElement>(".diagram-block");
  if (!block) {
    throw new Error("Missing test diagram block");
  }

  return block;
}

function zoomValue(overlay: HTMLElement): number {
  const label = overlay.querySelector(".diagram-zoom-label")?.textContent ?? "";
  return Number.parseFloat(label);
}

describe("DiagramViewer", () => {
  it("opens, zooms, fits, and closes", () => {
    const block = createDiagramBlock();
    viewer = new DiagramViewer();
    viewer.open(block);

    const overlay = document.querySelector<HTMLElement>("#diagram-viewer");
    expect(overlay).not.toBeNull();
    expect(overlay?.hidden).toBe(false);
    expect(overlay?.querySelector(".diagram-viewer-content svg")).not.toBeNull();
    expect(viewer.isOpen()).toBe(true);

    const fitted = zoomValue(overlay as HTMLElement);
    const svg = overlay?.querySelector<SVGSVGElement>(
      ".diagram-viewer-content svg",
    );
    const fittedWidth = Number.parseFloat(svg?.style.width ?? "0");
    const zoomIn = overlay?.querySelector<HTMLButtonElement>(
      '[data-viewer-action="zoom-in"]',
    );
    zoomIn?.click();
    expect(zoomValue(overlay as HTMLElement)).toBeGreaterThan(fitted);
    expect(Number.parseFloat(svg?.style.width ?? "0")).toBeGreaterThan(
      fittedWidth,
    );
    expect(
      overlay?.querySelector<HTMLElement>(".diagram-viewer-content")?.style
        .transform,
    ).not.toContain("scale(");

    overlay
      ?.querySelector<HTMLButtonElement>('[data-viewer-action="fit"]')
      ?.click();
    expect(zoomValue(overlay as HTMLElement)).toBeCloseTo(fitted, 5);

    viewer.handleKeyDown(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(viewer.isOpen()).toBe(false);
    expect(overlay?.hidden).toBe(true);
  });

  it("pans when dragged and zooms with the wheel", () => {
    const block = createDiagramBlock();
    viewer = new DiagramViewer();
    viewer.open(block);

    const overlay = document.querySelector<HTMLElement>("#diagram-viewer");
    const viewport = overlay?.querySelector<HTMLElement>(
      ".diagram-viewer-viewport",
    );
    const content = overlay?.querySelector<HTMLElement>(
      ".diagram-viewer-content",
    );
    if (!overlay || !viewport || !content) {
      throw new Error("Viewer did not render");
    }

    const beforeDrag = content.style.transform;
    viewport.dispatchEvent(
      new PointerEvent("pointerdown", {
        bubbles: true,
        pointerId: 1,
        pointerType: "mouse",
        button: 0,
        clientX: 300,
        clientY: 200,
      }),
    );
    viewport.dispatchEvent(
      new PointerEvent("pointermove", {
        bubbles: true,
        pointerId: 1,
        pointerType: "mouse",
        clientX: 340,
        clientY: 230,
      }),
    );
    viewport.dispatchEvent(
      new PointerEvent("pointerup", {
        bubbles: true,
        pointerId: 1,
        pointerType: "mouse",
        clientX: 340,
        clientY: 230,
      }),
    );
    expect(content.style.transform).not.toBe(beforeDrag);

    const beforeWheel = zoomValue(overlay);
    viewport.dispatchEvent(
      new WheelEvent("wheel", {
        bubbles: true,
        cancelable: true,
        deltaY: -120,
        clientX: 400,
        clientY: 300,
      }),
    );
    expect(zoomValue(overlay)).toBeGreaterThan(beforeWheel);
  });


  it("copies the Mermaid source from the viewer toolbar", async () => {
    const block = createDiagramBlock();
    const copyText = vi.fn(async () => undefined);
    viewer = new DiagramViewer({ copyText });
    viewer.open(block, "flowchart LR\n  A --> B");

    const overlay = document.querySelector<HTMLElement>("#diagram-viewer");
    const copyButton = overlay?.querySelector<HTMLButtonElement>(
      '[data-viewer-action="copy"]',
    );
    copyButton?.click();

    await vi.waitFor(() => {
      expect(copyText).toHaveBeenCalledWith("flowchart LR\n  A --> B");
    });
    expect(copyButton?.textContent).toContain("Copied");

    viewer.close();
    viewer.open(block, "flowchart LR\n  B --> C");
    expect(copyButton?.textContent).toContain("Copy");
  });

  it("does nothing when there is no rendered diagram", () => {
    const block = document.createElement("figure");
    block.className = "diagram-block";
    block.dataset.diagramState = "ready";
    document.body.append(block);

    viewer = new DiagramViewer();
    viewer.open(block);

    expect(viewer.isOpen()).toBe(false);
  });
});
