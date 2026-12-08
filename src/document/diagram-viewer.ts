import { COPY_ICON } from "../lib/icons";

const MIN_SCALE = 0.2;
const MAX_SCALE = 8;
const ZOOM_STEP = 1.25;
const VIEWPORT_PADDING_X = 64;
const VIEWPORT_PADDING_TOP = 72;
const VIEWPORT_PADDING_BOTTOM = 64;
const PAN_MARGIN = 72;

interface Point {
  x: number;
  y: number;
}

export interface DiagramViewerOptions {
  copyText?: (text: string) => Promise<void>;
  onCopyError?: (error: unknown) => void;
}

interface PinchState {
  distance: number;
  center: Point;
  scale: number;
  translateX: number;
  translateY: number;
}

export class DiagramViewer {
  private readonly overlay: HTMLDivElement;
  private readonly viewport: HTMLDivElement;
  private readonly content: HTMLDivElement;
  private readonly zoomLabel: HTMLElement;
  private readonly zoomInButton: HTMLButtonElement;
  private readonly zoomOutButton: HTMLButtonElement;
  private readonly resetButton: HTMLButtonElement;
  private readonly copyButton: HTMLButtonElement;
  private readonly copyLabel: HTMLElement;
  private readonly closeButton: HTMLButtonElement;
  private readonly copyText: ((text: string) => Promise<void>) | null;
  private readonly onCopyError: ((error: unknown) => void) | null;
  private readonly app: HTMLElement | null;
  private readonly pointers = new Map<number, Point>();
  private visible = false;
  private returningFocus: HTMLElement | null = null;
  private panPoint: Point | null = null;
  private pinch: PinchState | null = null;
  private scale = 1;
  private renderedScale = 0;
  private translateX = 0;
  private translateY = 0;
  private diagramWidth = 0;
  private diagramHeight = 0;
  private svgElement: SVGSVGElement | null = null;
  private source: string | null = null;
  private copyTimer: number | null = null;

  constructor(options: DiagramViewerOptions = {}) {
    const doc = document;
    this.copyText = options.copyText ?? null;
    this.onCopyError = options.onCopyError ?? null;
    this.overlay = doc.createElement("div");
    this.overlay.id = "diagram-viewer";
    this.overlay.className = "diagram-viewer";
    this.overlay.hidden = true;
    this.overlay.setAttribute("role", "dialog");
    this.overlay.setAttribute("aria-modal", "true");
    this.overlay.setAttribute("aria-label", "Diagram viewer");
    this.overlay.innerHTML = `
      <header class="diagram-viewer-bar">
        <div class="diagram-viewer-title">
          <span class="eyebrow">Diagram</span>
          <span class="diagram-zoom-label" aria-live="polite">100%</span>
        </div>
        <div class="diagram-viewer-actions" role="group" aria-label="Diagram controls">
          <button class="button button-quiet diagram-copy-button" type="button" data-viewer-action="copy" aria-label="Copy Mermaid source" title="Copy Mermaid source">
            ${COPY_ICON}
            <span>Copy</span>
          </button>
          <span class="diagram-viewer-divider" aria-hidden="true"></span>
          <button class="icon-button" type="button" data-viewer-action="zoom-out" aria-label="Zoom out" title="Zoom out">
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="11" cy="11" r="7"></circle>
              <path d="m16 16 4 4M8 11h6"></path>
            </svg>
          </button>
          <button class="button button-quiet diagram-fit-button" type="button" data-viewer-action="fit" title="Fit diagram">Fit</button>
          <button class="icon-button" type="button" data-viewer-action="zoom-in" aria-label="Zoom in" title="Zoom in">
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="11" cy="11" r="7"></circle>
              <path d="m16 16 4 4M8 11h6M11 8v6"></path>
            </svg>
          </button>
          <span class="diagram-viewer-divider" aria-hidden="true"></span>
          <button class="icon-button" type="button" data-viewer-action="close" aria-label="Close diagram" title="Close (Esc)">
            <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18"></path>
            </svg>
          </button>
        </div>
      </header>
      <div class="diagram-viewer-viewport">
        <div class="diagram-viewer-content"></div>
      </div>
      <p class="diagram-viewer-hint">
        Drag to move · Scroll or pinch to zoom · Double-click to fit
      </p>
    `;

    doc.body.append(this.overlay);

    this.viewport = requireElement<HTMLDivElement>(
      this.overlay.querySelector(".diagram-viewer-viewport"),
      ".diagram-viewer-viewport",
    );
    this.content = requireElement<HTMLDivElement>(
      this.overlay.querySelector(".diagram-viewer-content"),
      ".diagram-viewer-content",
    );
    this.zoomLabel = requireElement<HTMLElement>(
      this.overlay.querySelector(".diagram-zoom-label"),
      ".diagram-zoom-label",
    );
    this.zoomInButton = requireElement<HTMLButtonElement>(
      this.overlay.querySelector('[data-viewer-action="zoom-in"]'),
      "zoom in button",
    );
    this.zoomOutButton = requireElement<HTMLButtonElement>(
      this.overlay.querySelector('[data-viewer-action="zoom-out"]'),
      "zoom out button",
    );
    this.resetButton = requireElement<HTMLButtonElement>(
      this.overlay.querySelector('[data-viewer-action="fit"]'),
      "fit button",
    );
    this.copyButton = requireElement<HTMLButtonElement>(
      this.overlay.querySelector('[data-viewer-action="copy"]'),
      "copy button",
    );
    this.copyLabel = requireElement<HTMLElement>(
      this.copyButton.querySelector("span"),
      "copy button label",
    );
    this.closeButton = requireElement<HTMLButtonElement>(
      this.overlay.querySelector('[data-viewer-action="close"]'),
      "close button",
    );
    this.app = doc.getElementById("app");

    this.bindEvents();
  }

  isOpen(): boolean {
    return this.visible;
  }

  open(block: HTMLElement, source: string | null = null): void {
    const svg = block.querySelector<SVGSVGElement>(".diagram-stage svg");
    if (!svg) {
      return;
    }

    this.source = source;
    this.resetCopyState();
    const size = measureDiagram(svg);
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.removeAttribute("style");
    clone.setAttribute("width", String(size.width));
    clone.setAttribute("height", String(size.height));
    clone.style.display = "block";
    clone.style.maxWidth = "none";

    this.diagramWidth = size.width;
    this.diagramHeight = size.height;
    this.svgElement = clone;
    this.renderedScale = 0;
    this.content.replaceChildren(clone);
    this.returningFocus = focusedElement(block.ownerDocument) ?? block;
    this.visible = true;
    this.overlay.hidden = false;
    this.app?.setAttribute("inert", "");
    this.fit();
    this.closeButton.focus({ preventScroll: true });
  }

  close(): void {
    if (!this.visible) {
      return;
    }

    this.visible = false;
    this.overlay.hidden = true;
    this.overlay.dataset.panning = "false";
    this.content.replaceChildren();
    this.svgElement = null;
    this.renderedScale = 0;
    this.source = null;
    this.resetCopyState();
    this.pointers.clear();
    this.pinch = null;
    this.panPoint = null;
    this.app?.removeAttribute("inert");

    const target = this.returningFocus;
    this.returningFocus = null;
    if (target?.isConnected) {
      target.focus({ preventScroll: true });
    }
  }

  handleKeyDown(event: KeyboardEvent): void {
    if (!this.visible) {
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      this.close();
      return;
    }

    if (event.key === "Tab") {
      this.trapFocus(event);
      return;
    }

    if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      this.zoomBy(ZOOM_STEP);
      return;
    }

    if (event.key === "-" || event.key === "_") {
      event.preventDefault();
      this.zoomBy(1 / ZOOM_STEP);
      return;
    }

    if (event.key === "0") {
      event.preventDefault();
      this.fit();
      return;
    }

    const panStep = event.shiftKey ? 120 : 40;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      this.panBy(panStep, 0);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      this.panBy(-panStep, 0);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      this.panBy(0, panStep);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      this.panBy(0, -panStep);
    }
  }

  destroy(): void {
    window.removeEventListener("resize", this.handleResize);
    this.clearCopyTimer();
    this.close();
    this.overlay.remove();
  }

  private bindEvents(): void {
    this.zoomInButton.addEventListener("click", () => {
      this.zoomBy(ZOOM_STEP);
    });
    this.zoomOutButton.addEventListener("click", () => {
      this.zoomBy(1 / ZOOM_STEP);
    });
    this.resetButton.addEventListener("click", () => {
      this.fit();
    });
    this.copyButton.addEventListener("click", () => {
      void this.copySource();
    });
    this.closeButton.addEventListener("click", () => {
      this.close();
    });

    this.viewport.addEventListener("pointerdown", this.handlePointerDown);
    this.viewport.addEventListener("pointermove", this.handlePointerMove);
    this.viewport.addEventListener("pointerup", this.handlePointerUp);
    this.viewport.addEventListener("pointercancel", this.handlePointerUp);
    this.viewport.addEventListener("dblclick", this.handleDoubleClick);
    this.viewport.addEventListener("wheel", this.handleWheel, {
      passive: false,
    });
    window.addEventListener("resize", this.handleResize);
  }

  private fit(): void {
    if (!this.visible) {
      return;
    }

    const rect = this.viewport.getBoundingClientRect();
    const availableWidth = Math.max(
      80,
      rect.width - VIEWPORT_PADDING_X * 2,
    );
    const availableHeight = Math.max(
      80,
      rect.height - VIEWPORT_PADDING_TOP - VIEWPORT_PADDING_BOTTOM,
    );
    const scale = clamp(
      Math.min(
        availableWidth / this.diagramWidth,
        availableHeight / this.diagramHeight,
      ),
      MIN_SCALE,
      MAX_SCALE,
    );

    this.scale = scale;
    this.translateX = (rect.width - this.diagramWidth * scale) / 2;
    this.translateY =
      VIEWPORT_PADDING_TOP +
      (availableHeight - this.diagramHeight * scale) / 2;
    this.applyTransform();
  }

  private zoomBy(factor: number, origin?: Point): void {
    const rect = this.viewport.getBoundingClientRect();
    const point = origin ?? { x: rect.width / 2, y: rect.height / 2 };
    const nextScale = clamp(this.scale * factor, MIN_SCALE, MAX_SCALE);
    if (nextScale === this.scale) {
      return;
    }

    const ratio = nextScale / this.scale;
    this.translateX = point.x - (point.x - this.translateX) * ratio;
    this.translateY = point.y - (point.y - this.translateY) * ratio;
    this.scale = nextScale;
    this.applyTransform();
  }

  private panBy(dx: number, dy: number): void {
    this.translateX += dx;
    this.translateY += dy;
    this.applyTransform();
  }

  private applyTransform(): void {
    const rect = this.viewport.getBoundingClientRect();
    const scaledWidth = this.diagramWidth * this.scale;
    const scaledHeight = this.diagramHeight * this.scale;

    this.translateX = clampTranslation(
      this.translateX,
      scaledWidth,
      rect.width,
    );
    this.translateY = clampTranslation(
      this.translateY,
      scaledHeight,
      rect.height,
    );

    if (this.svgElement && this.scale !== this.renderedScale) {
      this.svgElement.style.width = `${scaledWidth}px`;
      this.svgElement.style.height = `${scaledHeight}px`;
      this.renderedScale = this.scale;
    }

    this.content.style.transform = `translate(${this.translateX}px, ${this.translateY}px)`;
    this.zoomLabel.textContent = `${Math.round(this.scale * 100)}%`;
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    if (!this.visible) {
      return;
    }

    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }

    this.capturePointer(event.pointerId);
    const point = this.localPoint(event);
    this.pointers.set(event.pointerId, point);

    if (this.pointers.size === 1) {
      this.panPoint = point;
      this.overlay.dataset.panning = "true";
    } else if (this.pointers.size === 2) {
      this.startPinch();
    }

    event.preventDefault();
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    if (!this.pointers.has(event.pointerId)) {
      return;
    }

    const point = this.localPoint(event);
    this.pointers.set(event.pointerId, point);

    if (this.pointers.size >= 2 && this.pinch) {
      this.updatePinch();
      event.preventDefault();
      return;
    }

    if (!this.panPoint) {
      return;
    }

    this.translateX += point.x - this.panPoint.x;
    this.translateY += point.y - this.panPoint.y;
    this.panPoint = point;
    this.applyTransform();
    event.preventDefault();
  };

  private readonly handlePointerUp = (event: PointerEvent): void => {
    if (!this.pointers.has(event.pointerId)) {
      return;
    }

    this.pointers.delete(event.pointerId);
    this.releasePointer(event.pointerId);

    if (this.pointers.size === 0) {
      this.panPoint = null;
      this.pinch = null;
      this.overlay.dataset.panning = "false";
      return;
    }

    this.pinch = null;
    const remaining = this.pointers.values().next().value;
    this.panPoint = remaining ?? null;
  };

  private readonly handleDoubleClick = (event: MouseEvent): void => {
    event.preventDefault();
    this.fit();
  };

  private readonly handleWheel = (event: WheelEvent): void => {
    if (!this.visible) {
      return;
    }

    event.preventDefault();
    const factor = clamp(
      Math.exp(-event.deltaY * 0.0015),
      0.5,
      2,
    );
    this.zoomBy(factor, this.localPoint(event));
  };

  private readonly handleResize = (): void => {
    if (this.visible) {
      this.applyTransform();
    }
  };

  private startPinch(): void {
    const [first, second] = Array.from(this.pointers.values());
    if (!first || !second) {
      return;
    }

    this.pinch = {
      distance: Math.max(1, Math.hypot(second.x - first.x, second.y - first.y)),
      center: {
        x: (first.x + second.x) / 2,
        y: (first.y + second.y) / 2,
      },
      scale: this.scale,
      translateX: this.translateX,
      translateY: this.translateY,
    };
    this.panPoint = null;
  }

  private updatePinch(): void {
    const pinch = this.pinch;
    if (!pinch) {
      return;
    }

    const [first, second] = Array.from(this.pointers.values());
    if (!first || !second) {
      return;
    }

    const distance = Math.max(
      1,
      Math.hypot(second.x - first.x, second.y - first.y),
    );
    const center = {
      x: (first.x + second.x) / 2,
      y: (first.y + second.y) / 2,
    };
    const nextScale = clamp(
      pinch.scale * (distance / pinch.distance),
      MIN_SCALE,
      MAX_SCALE,
    );
    const contentX = (pinch.center.x - pinch.translateX) / pinch.scale;
    const contentY = (pinch.center.y - pinch.translateY) / pinch.scale;

    this.scale = nextScale;
    this.translateX = center.x - contentX * nextScale;
    this.translateY = center.y - contentY * nextScale;
    this.applyTransform();
  }

  private async copySource(): Promise<void> {
    const source = this.source;
    if (source === null) {
      return;
    }

    try {
      if (this.copyText) {
        await this.copyText(source);
      } else {
        await navigator.clipboard.writeText(source);
      }

      this.copyButton.classList.add("is-copied");
      this.copyLabel.textContent = "Copied";
      this.copyButton.setAttribute("aria-label", "Copied Mermaid source");
      this.clearCopyTimer();
      this.copyTimer = window.setTimeout(() => {
        this.copyTimer = null;
        this.resetCopyState();
      }, 1400);
    } catch (error) {
      if (this.onCopyError) {
        this.onCopyError(error);
      } else {
        console.warn("Could not copy Mermaid source.", error);
      }
    }
  }

  private resetCopyState(): void {
    this.clearCopyTimer();
    this.copyButton.classList.remove("is-copied");
    this.copyLabel.textContent = "Copy";
    this.copyButton.setAttribute("aria-label", "Copy Mermaid source");
  }

  private clearCopyTimer(): void {
    if (this.copyTimer !== null) {
      window.clearTimeout(this.copyTimer);
      this.copyTimer = null;
    }
  }

  private trapFocus(event: KeyboardEvent): void {
    const buttons = Array.from(
      this.overlay.querySelectorAll<HTMLButtonElement>(
        "button:not([disabled])",
      ),
    );
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (!first || !last) {
      return;
    }

    const active = this.overlay.ownerDocument.activeElement;
    const outside = !(active instanceof Node) || !this.overlay.contains(active);

    if (event.shiftKey && (active === first || outside)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || outside)) {
      event.preventDefault();
      first.focus();
    }
  }

  private localPoint(event: Pick<MouseEvent, "clientX" | "clientY">): Point {
    const rect = this.viewport.getBoundingClientRect();
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
  }

  private capturePointer(pointerId: number): void {
    try {
      this.viewport.setPointerCapture(pointerId);
    } catch {
      // Synthetic events and unsupported browsers may reject capture.
    }
  }

  private releasePointer(pointerId: number): void {
    try {
      this.viewport.releasePointerCapture(pointerId);
    } catch {
      // The pointer may already be released.
    }
  }
}

function measureDiagram(svg: SVGSVGElement): {
  width: number;
  height: number;
} {
  const viewBox = svg.viewBox?.baseVal;
  if (viewBox && viewBox.width > 0 && viewBox.height > 0) {
    return { width: viewBox.width, height: viewBox.height };
  }

  const rect = svg.getBoundingClientRect();
  return {
    width: rect.width > 0 ? rect.width : 800,
    height: rect.height > 0 ? rect.height : 600,
  };
}

function clampTranslation(
  value: number,
  scaledSize: number,
  viewportSize: number,
): number {
  if (scaledSize <= viewportSize - PAN_MARGIN * 2) {
    return clamp(value, PAN_MARGIN, viewportSize - scaledSize - PAN_MARGIN);
  }

  return clamp(value, viewportSize - PAN_MARGIN - scaledSize, PAN_MARGIN);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function focusedElement(doc: Document): HTMLElement | null {
  const active = doc.activeElement;
  return active instanceof HTMLElement ? active : null;
}

function requireElement<T extends Element>(
  element: Element | null,
  description: string,
): T {
  if (!(element instanceof Element)) {
    throw new Error(`Missing diagram viewer element: ${description}`);
  }

  return element as unknown as T;
}
