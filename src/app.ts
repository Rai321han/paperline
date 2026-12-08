import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";

import { OutlineController, extractOutline } from "./document/outline";
import { DocumentSearch } from "./document/search";
import { highlightCodeBlocks } from "./highlight/shiki";
import { MermaidRenderer } from "./highlight/mermaid";
import {
  getShortcutAction,
  shortcutHints,
  type ShortcutAction,
} from "./lib/keyboard";
import {
  PreferencesStore,
  DEFAULT_PREFERENCES,
} from "./lib/preferences";
import { RecentDocuments } from "./lib/recent";
import { ThemeController } from "./lib/theme";
import {
  errorMessage,
  formatBytes,
  prefersReducedMotion,
} from "./lib/text";
import { MarkdownRenderer } from "./markdown/renderer";
import {
  assetImageUrl,
  chooseMarkdownFile,
  copyText,
  isLocalImageSource,
  isSupportedDocumentPath,
  openExternalUrl,
  readDocument,
  takeStartupDocument,
  validateExternalUrl,
} from "./native";
import type {
  DiagramSource,
  DocumentPayload,
  FontFamily,
  BackgroundMode,
  Preferences,
  RecentDocument,
  ResolvedTheme,
  ThemePreference,
  ToastTone,
} from "./types";

const THEME_LABELS: Record<ThemePreference, string> = {
  system: "System",
  light: "Light",
  dark: "Dark",
};

const THEME_ORDER: ThemePreference[] = ["system", "light", "dark"];
const COMPACT_QUERY = "(max-width: 900px)";
const MAX_CONTENT_WIDTH = 880;
const STANDARD_CONTENT_WIDTH = 720;

interface AppElements {
  app: HTMLDivElement;
  sidebar: HTMLElement;
  sidebarToggle: HTMLButtonElement;
  sidebarClose: HTMLButtonElement;
  sidebarBackdrop: HTMLDivElement;
  outline: HTMLElement;
  recentList: HTMLUListElement;
  recentEmpty: HTMLParagraphElement;
  clearRecents: HTMLButtonElement;
  reader: HTMLElement;
  readerScroll: HTMLDivElement;
  emptyState: HTMLElement;
  document: HTMLElement;
  documentTitle: HTMLElement;
  documentDetail: HTMLElement;
  loadingBar: HTMLDivElement;
  themeToggle: HTMLButtonElement;
  themeLabel: HTMLElement;
  fontDecrease: HTMLButtonElement;
  fontReset: HTMLButtonElement;
  fontIncrease: HTMLButtonElement;
  fontSizeLabel: HTMLElement;
  widthToggle: HTMLButtonElement;
  openButton: HTMLButtonElement;
  emptyOpen: HTMLButtonElement;
  shortcutList: HTMLElement;
  searchBar: HTMLFormElement;
  searchInput: HTMLInputElement;
  searchCount: HTMLElement;
  searchPrevious: HTMLButtonElement;
  searchNext: HTMLButtonElement;
  searchClose: HTMLButtonElement;
  dropOverlay: HTMLDivElement;
  toast: HTMLDivElement;
  fontFamilySelect: HTMLSelectElement;
  bgModeSelect: HTMLSelectElement;
  bgOpacitySlider: HTMLInputElement;
  bgBlurSlider: HTMLInputElement;
  bgOpacityValue: HTMLSpanElement;
  bgBlurValue: HTMLSpanElement;
}

export class PaperlineApp {
  private readonly elements: AppElements;
  private readonly preferences = PreferencesStore.load();
  private readonly recents = RecentDocuments.load();
  private readonly theme: ThemeController;
  private readonly renderer = new MarkdownRenderer();
  private readonly outline: OutlineController;
  private readonly search: DocumentSearch;
  private readonly mermaid = new MermaidRenderer();
  private readonly unlisteners: UnlistenFn[] = [];
  private readonly compactQuery: MediaQueryList | null;
  private currentDocument: DocumentPayload | null = null;
  private currentDiagrams: DiagramSource[] = [];
  private viewGeneration = 0;
  private openRequest = 0;
  private mobileSidebarOpen = false;
  private searchTimer: number | null = null;
  private toastTimer: number | null = null;
  private lastTheme: ResolvedTheme;
  private takingPendingDocument = false;

  constructor() {
    this.elements = getElements();
    this.compactQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia(COMPACT_QUERY)
        : null;
    this.theme = new ThemeController(this.preferences.get().theme);
    this.lastTheme = this.theme.getResolved();
    this.outline = new OutlineController(
      this.elements.outline,
      this.elements.document,
      this.elements.readerScroll,
    );
    this.search = new DocumentSearch(this.elements.document);
  }

  async start(): Promise<void> {
    this.bindEvents();
    this.renderShortcuts();
    this.renderRecents();
    this.applyPreferences(this.preferences.get());
    this.updateThemeControls();

    // Initialize UI control values from preferences
    this.elements.fontFamilySelect.value =
      this.preferences.get().fontFamily;
    this.elements.bgModeSelect.value =
      this.preferences.get().backgroundMode;
    this.elements.bgOpacitySlider.value = String(
      this.preferences.get().backgroundOpacity,
    );
    this.elements.bgOpacityValue.textContent = `${this.preferences.get().backgroundOpacity}%`;
    this.elements.bgBlurSlider.value = String(
      this.preferences.get().blurStrength,
    );
    this.elements.bgBlurValue.textContent = `${this.preferences.get().blurStrength}px`;

    this.preferences.subscribe((preferences) => {
      this.theme.setFromPreferences(preferences);
      this.applyPreferences(preferences);
      this.updateThemeControls();

      // Sync UI control values when preferences change
      this.elements.fontFamilySelect.value = preferences.fontFamily;
      this.elements.bgModeSelect.value = preferences.backgroundMode;
      this.elements.bgOpacitySlider.value = String(preferences.backgroundOpacity);
      this.elements.bgOpacityValue.textContent = `${preferences.backgroundOpacity}%`;
      this.elements.bgBlurSlider.value = String(preferences.blurStrength);
      this.elements.bgBlurValue.textContent = `${preferences.blurStrength}px`;
    });

    this.theme.subscribe((resolved) => {
      this.updateThemeControls();
      if (resolved !== this.lastTheme) {
        this.lastTheme = resolved;
        this.rethemeDocument();
      }
    });

    this.compactQuery?.addEventListener(
      "change",
      this.handleCompactChange,
    );

    await this.setupDesktopIntegration();
    await this.openPendingDocument();
  }

  private bindEvents(): void {
    this.elements.openButton.addEventListener("click", () => {
      void this.pickDocument();
    });
    this.elements.emptyOpen.addEventListener("click", () => {
      void this.pickDocument();
    });
    this.elements.themeToggle.addEventListener("click", () => {
      this.cycleTheme();
    });
    this.elements.sidebarToggle.addEventListener("click", () => {
      this.toggleSidebar();
    });
    this.elements.sidebarClose.addEventListener("click", () => {
      this.closeSidebar();
    });
    this.elements.sidebarBackdrop.addEventListener("click", () => {
      this.closeSidebar();
    });

    this.elements.fontDecrease.addEventListener("click", () => {
      this.changeFontSize(-1);
    });
    this.elements.fontIncrease.addEventListener("click", () => {
      this.changeFontSize(1);
    });
    this.elements.fontReset.addEventListener("click", () => {
      this.changeFontSize(0);
    });
    this.elements.fontFamilySelect.addEventListener("change", (event) => {
      const target = event.target as HTMLSelectElement | null;
      if (!target) {
        return;
      }
      const value = target.value;
      this.preferences.update({ fontFamily: value as FontFamily });
    });
    this.elements.bgModeSelect.addEventListener("change", (event) => {
      const target = event.target as HTMLSelectElement | null;
      if (!target) {
        return;
      }
      const value = target.value;
      this.preferences.update({ backgroundMode: value as BackgroundMode });
    });
    this.elements.bgOpacitySlider.addEventListener("input", (event) => {
      const target = event.target as HTMLInputElement | null;
      if (!target) {
        return;
      }
      const value = Math.round(
        (target.valueAsNumber / 100) * 100,
      );
      this.preferences.update({ backgroundOpacity: value });
      this.elements.bgOpacityValue.textContent = `${value}%`;
    });
    this.elements.bgBlurSlider.addEventListener("input", (event) => {
      const target = event.target as HTMLInputElement | null;
      if (!target) {
        return;
      }
      const value = Math.round(Number(target.value));
      this.preferences.update({ blurStrength: value });
      this.elements.bgBlurValue.textContent = `${value}px`;
    });
    this.elements.widthToggle.addEventListener("click", () => {
      this.toggleContentWidth();
    });

    this.elements.recentList.addEventListener(
      "click",
      this.handleRecentClick,
    );
    this.elements.clearRecents.addEventListener("click", () => {
      this.recents.clear();
      this.showToast("Recent documents cleared.");
    });

    this.elements.document.addEventListener(
      "click",
      this.handleDocumentClick,
    );

    this.elements.searchBar.addEventListener("submit", (event) => {
      event.preventDefault();
      const query = this.elements.searchInput.value.trim();
      const state = this.search.getState();

      if (state.query !== query) {
        this.runSearch(true);
      } else if (event instanceof SubmitEvent) {
        const submitter = event.submitter;
        if (submitter === this.elements.searchPrevious) {
          this.search.previous();
        } else {
          this.search.next();
        }
        this.syncSearchResults();
      }
    });

    this.elements.searchInput.addEventListener("input", () => {
      this.handleSearchInput();
    });
    this.elements.searchPrevious.addEventListener("click", () => {
      this.search.previous();
      this.syncSearchResults();
    });
    this.elements.searchNext.addEventListener("click", () => {
      this.search.next();
      this.syncSearchResults();
    });
    this.elements.searchClose.addEventListener("click", () => {
      this.closeSearch(true);
    });

    window.addEventListener("keydown", this.handleKeyDown);
    window.addEventListener("beforeunload", this.cleanup);
  }

  private async setupDesktopIntegration(): Promise<void> {
    try {
      const unlistenDrag = await getCurrentWebview().onDragDropEvent(
        ({ payload }) => {
          if (payload.type === "enter" || payload.type === "over") {
            this.elements.dropOverlay.hidden = false;
          } else if (payload.type === "leave") {
            this.elements.dropOverlay.hidden = true;
          } else if (payload.type === "drop") {
            this.elements.dropOverlay.hidden = true;
            const path = payload.paths.find(isSupportedDocumentPath);
            if (path) {
              void this.openDocument(path);
            } else if (payload.paths.length > 0) {
              this.showToast("Drop a Markdown file to open it.", "error");
            }
          }
        },
      );
      this.unlisteners.push(unlistenDrag);

      const unlistenRequest = await listen(
        "paperline-document-requested",
        () => {
          void this.openPendingDocument();
        },
      );
      this.unlisteners.push(unlistenRequest);
    } catch (error) {
      console.warn("Desktop integration is unavailable.", error);
    }
  }

  private async openPendingDocument(): Promise<void> {
    if (this.takingPendingDocument) {
      return;
    }

    this.takingPendingDocument = true;
    try {
      const path = await takeStartupDocument();
      if (path) {
        await this.openDocument(path);
      }
    } catch (error) {
      this.showToast(errorMessage(error), "error");
    } finally {
      this.takingPendingDocument = false;
    }
  }

  private async pickDocument(): Promise<void> {
    try {
      const path = await chooseMarkdownFile();
      if (path) {
        await this.openDocument(path);
      }
    } catch (error) {
      this.showToast(errorMessage(error), "error");
    }
  }

  private async openDocument(path: string): Promise<void> {
    const request = ++this.openRequest;
    this.setLoading(true);

    try {
      const payload = await readDocument(path);
      if (request !== this.openRequest) {
        return;
      }

      await nextFrame();
      if (request !== this.openRequest) {
        return;
      }

      this.showDocument(payload);
      this.recents.add(payload.path, payload.name);
      this.closeMobileSidebar();
    } catch (error) {
      if (request === this.openRequest) {
        this.showToast(errorMessage(error), "error");
      }
    } finally {
      if (request === this.openRequest) {
        this.setLoading(false);
      }
    }
  }

  private showDocument(payload: DocumentPayload): void {
    const result = this.renderer.render(payload.content);
    const generation = ++this.viewGeneration;
    const { article, ...elements } = {
      article: this.elements.document,
      documentTitle: this.elements.documentTitle,
      documentDetail: this.elements.documentDetail,
      readerScroll: this.elements.readerScroll,
    };

    this.closeSearch(false);
    this.currentDocument = payload;
    this.currentDiagrams = result.diagrams;

    article.innerHTML = result.html;
    article.setAttribute(
      "aria-label",
      `Markdown document: ${payload.name}`,
    );
    article.hidden = false;
    this.elements.emptyState.hidden = true;

    this.prepareImages();

    elements.documentTitle.textContent = payload.name;
    elements.documentDetail.textContent = `${formatBytes(payload.size)} · ${payload.path}`;
    elements.documentDetail.title = payload.path;
    document.title = `${payload.name} — Paperline`;

    this.outline.setEntries(extractOutline(article));
    elements.readerScroll.scrollTop = 0;
    elements.readerScroll.focus({ preventScroll: true });

    void getCurrentWindow()
      .setTitle(`${payload.name} — Paperline`)
      .catch(() => undefined);

    void highlightCodeBlocks(
      article,
      () => generation === this.viewGeneration,
    ).finally(() => {
      if (
        generation === this.viewGeneration &&
        !this.elements.searchBar.hidden &&
        this.elements.searchInput.value.trim()
      ) {
        this.runSearch(false);
      }
    });

    void this.mermaid.renderAll(
      article,
      result.diagrams,
      this.theme.getResolved(),
    );
  }

  private prepareImages(): void {
    const images = Array.from(
      this.elements.document.querySelectorAll<HTMLImageElement>("img"),
    );

    for (const image of images) {
      const source = image.getAttribute("src");
      const alt = image.getAttribute("alt")?.trim() ?? "";
      const decoded = source ? decodeLocalPath(source) : null;

      if (!source || !decoded || !isLocalImageSource(decoded)) {
        image.replaceWith(
          createImagePlaceholder(
            alt || "Image unavailable",
            "This image was blocked.",
          ),
        );
        continue;
      }

      image.addEventListener(
        "error",
        () => {
          image.replaceWith(
            createImagePlaceholder(
              alt || "Image unavailable",
              "The local image could not be loaded.",
            ),
          );
        },
        { once: true },
      );
      image.src = assetImageUrl(decoded);
    }
  }

  private rethemeDocument(): void {
    if (!this.currentDocument) {
      return;
    }

    void this.mermaid.renderAll(
      this.elements.document,
      this.currentDiagrams,
      this.theme.getResolved(),
    );
  }

  private handleDocumentClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }

    const copyButton = target.closest<HTMLButtonElement>("[data-copy-code]");
    if (copyButton) {
      event.preventDefault();
      void this.copyCodeBlock(copyButton);
      return;
    }

    const link = target.closest<HTMLAnchorElement>("a");
    if (!link || !this.elements.document.contains(link)) {
      return;
    }

    const href = link.getAttribute("href");
    if (!href) {
      return;
    }

    event.preventDefault();

    if (href.startsWith("#")) {
      this.scrollToId(href.slice(1));
      return;
    }

    const url = validateExternalUrl(href);
    if (!url) {
      this.showToast("Only HTTP and HTTPS links can be opened.", "error");
      return;
    }

    void openExternalUrl(url.href).catch((error: unknown) => {
      this.showToast(errorMessage(error), "error");
    });
  };

  private async copyCodeBlock(button: HTMLButtonElement): Promise<void> {
    const block = button.closest<HTMLElement>("[data-code-block]");
    const code = block?.querySelector("code")?.textContent;
    if (code === undefined) {
      return;
    }

    try {
      await copyText(code);
      const label = button.querySelector("span");
      button.classList.add("is-copied");
      if (label) {
        label.textContent = "Copied";
      }

      window.setTimeout(() => {
        button.classList.remove("is-copied");
        if (label) {
          label.textContent = "Copy";
        }
      }, 1400);
    } catch (error) {
      this.showToast(errorMessage(error), "error");
    }
  }

  private scrollToId(rawId: string): void {
    let id = rawId;
    try {
      id = decodeURIComponent(rawId);
    } catch {
      // Keep the original value when it is not valid percent-encoding.
    }

    const target = document.getElementById(id);
    if (!target || !this.elements.document.contains(target)) {
      return;
    }

    target.scrollIntoView({
      block: "start",
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });

    target.classList.remove("link-target");
    void target.offsetWidth;
    target.classList.add("link-target");
    window.setTimeout(() => {
      target.classList.remove("link-target");
    }, 1400);
  }

  private handleRecentClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }

    const remove = target.closest<HTMLButtonElement>("[data-remove-recent]");
    if (remove) {
      event.preventDefault();
      const path = remove.dataset.removeRecent;
      if (path) {
        this.recents.remove(path);
        this.showToast("Removed from recent documents.");
      }
      return;
    }

    const link = target.closest<HTMLAnchorElement>("[data-recent-path]");
    if (!link) {
      return;
    }

    event.preventDefault();
    const path = link.dataset.recentPath;
    if (path) {
      void this.openDocument(path);
    }
  };

  private handleSearchInput(): void {
    if (this.searchTimer !== null) {
      window.clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }

    if (!this.elements.searchInput.value.trim()) {
      this.search.clear();
      this.syncSearchResults();
      return;
    }

    this.searchTimer = window.setTimeout(() => {
      this.searchTimer = null;
      this.runSearch(true);
    }, 140);
  }

  private runSearch(scrollToFirst: boolean): void {
    if (!this.currentDocument) {
      return;
    }

    this.search.search(
      this.elements.searchInput.value,
      scrollToFirst,
    );
    this.syncSearchResults();
  }

  private syncSearchResults(): void {
    const state = this.search.getState();
    if (state.total === 0) {
      this.elements.searchCount.textContent = "0 / 0";
      return;
    }

    const suffix = state.truncated ? "+" : "";
    this.elements.searchCount.textContent = `${state.activeIndex + 1} / ${state.total}${suffix}`;
  }

  private openSearch(): void {
    if (!this.currentDocument) {
      this.showToast("Open a document before searching.");
      return;
    }

    this.elements.searchBar.hidden = false;
    this.elements.searchInput.focus();
    this.elements.searchInput.select();
  }

  private closeSearch(focusReader: boolean): void {
    if (this.searchTimer !== null) {
      window.clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }

    this.elements.searchBar.hidden = true;
    this.elements.searchInput.value = "";
    this.search.clear();
    this.syncSearchResults();

    if (focusReader) {
      this.elements.readerScroll.focus({ preventScroll: true });
    }
  }

  private handleKeyDown = (event: KeyboardEvent): void => {
    const action = getShortcutAction(event);
    if (!action) {
      return;
    }

    if (action === "close") {
      if (!this.elements.searchBar.hidden) {
        event.preventDefault();
        this.closeSearch(true);
      } else if (this.isCompact() && this.mobileSidebarOpen) {
        event.preventDefault();
        this.closeMobileSidebar();
      }
      return;
    }

    event.preventDefault();

    if (event.repeat && (action === "open" || action === "search")) {
      return;
    }

    this.performShortcut(action);
  };

  private performShortcut(action: ShortcutAction): void {
    switch (action) {
      case "open":
        void this.pickDocument();
        break;
      case "search":
        this.openSearch();
        break;
      case "increase-font":
        this.changeFontSize(1);
        break;
      case "decrease-font":
        this.changeFontSize(-1);
        break;
      case "reset-font":
        this.changeFontSize(0);
        break;
      case "close":
        break;
    }
  }

  private cycleTheme(): void {
    const current = this.preferences.get().theme;
    const index = THEME_ORDER.indexOf(current);
    const next = THEME_ORDER[(index + 1) % THEME_ORDER.length];
    if (next) {
      this.preferences.update({ theme: next });
    }
  }

  private changeFontSize(delta: number): void {
    const preferences = this.preferences.get();
    const fontSize =
      delta === 0
        ? DEFAULT_PREFERENCES.fontSize
        : Math.min(27, Math.max(15, preferences.fontSize + delta));

    if (fontSize !== preferences.fontSize) {
      this.preferences.update({ fontSize });
    }
  }

  private toggleContentWidth(): void {
    const preferences = this.preferences.get();
    this.preferences.update({
      contentWidth:
        preferences.contentWidth >= MAX_CONTENT_WIDTH
          ? STANDARD_CONTENT_WIDTH
          : MAX_CONTENT_WIDTH,
    });
  }

  private toggleSidebar(): void {
    if (this.isCompact()) {
      this.mobileSidebarOpen = !this.mobileSidebarOpen;
      this.syncSidebar();
      return;
    }

    this.preferences.update({
      sidebarVisible: !this.preferences.get().sidebarVisible,
    });
  }

  private closeSidebar(): void {
    if (this.isCompact()) {
      this.closeMobileSidebar();
      return;
    }

    if (this.preferences.get().sidebarVisible) {
      this.preferences.update({ sidebarVisible: false });
    }
  }

  private closeMobileSidebar(): void {
    if (!this.mobileSidebarOpen) {
      return;
    }

    this.mobileSidebarOpen = false;
    this.syncSidebar();
  }

  private syncSidebar(): void {
    const preferences = this.preferences.get();
    const compact = this.isCompact();
    const visible = compact
      ? this.mobileSidebarOpen
      : preferences.sidebarVisible;

    this.elements.app.classList.toggle(
      "sidebar-collapsed",
      !preferences.sidebarVisible,
    );
    this.elements.app.classList.toggle(
      "sidebar-mobile-open",
      compact && this.mobileSidebarOpen,
    );
    this.elements.sidebar.toggleAttribute("inert", !visible);
    this.elements.sidebarBackdrop.hidden = !(
      compact && this.mobileSidebarOpen
    );
    this.elements.sidebarToggle.setAttribute(
      "aria-expanded",
      String(visible),
    );
    this.elements.sidebarToggle.setAttribute(
      "aria-label",
      visible ? "Hide contents" : "Show contents",
    );
  }

  private applyPreferences(preferences: Preferences): void {
    const root = document.documentElement;
    root.style.setProperty(
      "--reader-font-size",
      `${preferences.fontSize}px`,
    );
    root.style.setProperty(
      "--reader-line-height",
      String(preferences.lineHeight),
    );
    root.style.setProperty(
      "--content-width",
      `${preferences.contentWidth}px`,
    );

    // Font family overrides
    switch (preferences.fontFamily) {
      case "system":
        // Reset to CSS defaults (tokens.css already sets these)
        break;
      case "inter":
        root.style.setProperty(
          "--font-ui",
          `'"Inter Variable", "Noto Serif Bengali Variable", ui-sans-serif, system-ui, sans-serif'`,
        );
        break;
      case "serif":
        root.style.setProperty(
          "--font-reading",
          `'"Source Serif 4 Variable", "Noto Serif Bengali Variable", "Iowan Old Style", "Palatino Linotype", Georgia, serif'`,
        );
        break;
      case "bengali":
        root.style.setProperty(
          "--font-ui",
          `'"Noto Serif Bengali Variable", ui-sans-serif, system-ui, sans-serif'`,
        );
        root.style.setProperty(
          "--font-reading",
          `'"Noto Serif Bengali Variable", "Iowan Old Style", "Palatino Linotype", Georgia, serif'`,
        );
        break;
      case "mono":
        root.style.setProperty(
          "--font-mono",
          `'"JetBrains Mono Variable", "SFMono-Regular", Consolas, "Liberation Mono", monospace'`,
        );
        break;
    }

    // Background mode & transparency
    root.style.setProperty("--app-bg-mode", preferences.backgroundMode);
    root.style.setProperty("--app-bg-opacity", `${preferences.backgroundOpacity}`);
    root.style.setProperty("--app-bg-blur", `${preferences.blurStrength}px`);

    this.elements.fontSizeLabel.textContent = String(preferences.fontSize);
    const isWide = preferences.contentWidth >= MAX_CONTENT_WIDTH;
    this.elements.widthToggle.textContent = isWide ? "Wide" : "Standard";
    this.elements.widthToggle.title = isWide
      ? "Use standard measure"
      : "Use wide measure";
    this.syncSidebar();
  }

  private updateThemeControls(): void {
    const preference = this.theme.getPreference();
    const label = THEME_LABELS[preference];
    const index = THEME_ORDER.indexOf(preference);
    const next = THEME_ORDER[(index + 1) % THEME_ORDER.length] ?? "system";

    this.elements.themeLabel.textContent = label;
    this.elements.themeToggle.setAttribute(
      "aria-label",
      `Theme: ${label}. Switch to ${THEME_LABELS[next]}.`,
    );
    this.elements.themeToggle.title = `Switch to ${THEME_LABELS[next]} theme`;
  }

  private renderRecents(): void {
    const documents = this.recents.list();
    this.elements.recentList.replaceChildren();
    this.elements.clearRecents.hidden = documents.length === 0;
    this.elements.recentEmpty.hidden = documents.length > 0;

    for (const document of documents) {
      this.elements.recentList.append(
        createRecentItem(document, this.elements.recentList.ownerDocument),
      );
    }
  }

  private renderShortcuts(): void {
    const platform =
      typeof navigator === "undefined"
        ? ""
        : navigator.userAgent || navigator.platform;
    const shortcuts = shortcutHints(platform);
    const doc = this.elements.shortcutList.ownerDocument;
    this.elements.shortcutList.replaceChildren();

    for (const shortcut of shortcuts) {
      const row = doc.createElement("div");
      row.className = "shortcut";

      const keys = doc.createElement("span");
      keys.className = "shortcut-keys";
      keys.textContent = shortcut.keys;

      const label = doc.createElement("span");
      label.className = "shortcut-label";
      label.textContent = shortcut.label;

      row.append(keys, label);
      this.elements.shortcutList.append(row);
    }
  }

  private setLoading(loading: boolean): void {
    this.elements.loadingBar.hidden = !loading;
    this.elements.app.toggleAttribute("aria-busy", loading);
    this.elements.reader.toggleAttribute("aria-busy", loading);
  }

  private showToast(
    message: string,
    tone: ToastTone = "info",
  ): void {
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }

    this.elements.toast.textContent = message;
    this.elements.toast.dataset.tone = tone;
    this.elements.toast.hidden = false;
    this.toastTimer = window.setTimeout(() => {
      this.toastTimer = null;
      this.elements.toast.hidden = true;
    }, tone === "error" ? 6000 : 3200);
  }

  private isCompact(): boolean {
    return this.compactQuery?.matches ?? false;
  }

  private readonly handleCompactChange = (): void => {
    this.mobileSidebarOpen = false;
    this.syncSidebar();
  };

  private readonly cleanup = (): void => {
    if (this.searchTimer !== null) {
      window.clearTimeout(this.searchTimer);
    }
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }

    this.compactQuery?.removeEventListener(
      "change",
      this.handleCompactChange,
    );
    this.theme.destroy();
    this.outline.destroy();
    for (const unlisten of this.unlisteners) {
      void unlisten();
    }
  };
}

function getElements(): AppElements {
  return {
    app: byId<HTMLDivElement>("app"),
    sidebar: byId<HTMLElement>("sidebar"),
    sidebarToggle: byId<HTMLButtonElement>("sidebar-toggle"),
    sidebarClose: byId<HTMLButtonElement>("sidebar-close"),
    sidebarBackdrop: byId<HTMLDivElement>("sidebar-backdrop"),
    outline: byId<HTMLElement>("outline"),
    recentList: byId<HTMLUListElement>("recent-list"),
    recentEmpty: byId<HTMLParagraphElement>("recent-empty"),
    clearRecents: byId<HTMLButtonElement>("clear-recents"),
    reader: byId<HTMLElement>("reader"),
    readerScroll: byId<HTMLDivElement>("reader-scroll"),
    emptyState: byId<HTMLElement>("empty-state"),
    document: byId<HTMLElement>("document"),
    documentTitle: byId<HTMLElement>("document-title"),
    documentDetail: byId<HTMLElement>("document-detail"),
    loadingBar: byId<HTMLDivElement>("loading-bar"),
    themeToggle: byId<HTMLButtonElement>("theme-toggle"),
    themeLabel: byId<HTMLElement>("theme-label"),
    fontDecrease: byId<HTMLButtonElement>("font-decrease"),
    fontReset: byId<HTMLButtonElement>("font-reset"),
    fontIncrease: byId<HTMLButtonElement>("font-increase"),
    fontSizeLabel: byId<HTMLElement>("font-size-label"),
    widthToggle: byId<HTMLButtonElement>("width-toggle"),
    openButton: byId<HTMLButtonElement>("open-button"),
    emptyOpen: byId<HTMLButtonElement>("empty-open"),
    shortcutList: byId<HTMLElement>("shortcut-list"),
    searchBar: byId<HTMLFormElement>("search-bar"),
    searchInput: byId<HTMLInputElement>("search-input"),
    searchCount: byId<HTMLElement>("search-count"),
    searchPrevious: byId<HTMLButtonElement>("search-previous"),
    searchNext: byId<HTMLButtonElement>("search-next"),
    searchClose: byId<HTMLButtonElement>("search-close"),
    dropOverlay: byId<HTMLDivElement>("drop-overlay"),
    toast: byId<HTMLDivElement>("toast"),
    fontFamilySelect: byId<HTMLSelectElement>("font-family-select"),
    bgModeSelect: byId<HTMLSelectElement>("bg-mode-select"),
    bgOpacitySlider: byId<HTMLInputElement>("bg-opacity-slider"),
    bgBlurSlider: byId<HTMLInputElement>("bg-blur-slider"),
    bgOpacityValue: byId<HTMLElement>("bg-opacity-value"),
    bgBlurValue: byId<HTMLElement>("bg-blur-value"),
  };
}

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Missing required element #${id}`);
  }

  return element as T;
}

function createRecentItem(
  document: RecentDocument,
  doc: Document,
): HTMLLIElement {
  const item = doc.createElement("li");
  item.className = "recent-item";

  const link = doc.createElement("a");
  link.className = "recent-link";
  link.href = "#";
  link.dataset.recentPath = document.path;
  link.title = document.path;

  const icon = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
  icon.setAttribute("class", "icon recent-icon");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("aria-hidden", "true");
  const pathShape = doc.createElementNS(
    "http://www.w3.org/2000/svg",
    "path",
  );
  pathShape.setAttribute(
    "d",
    "M6 3.5h8l4 4v13H6zM14 3.5v4h4M9 12h6M9 15.5h6",
  );
  icon.append(pathShape);

  const text = doc.createElement("span");
  text.className = "recent-text";
  const name = doc.createElement("span");
  name.className = "recent-name";
  name.textContent = document.name;
  const path = doc.createElement("span");
  path.className = "recent-path";
  path.textContent = document.path;
  text.append(name, path);
  link.append(icon, text);

  const remove = doc.createElement("button");
  remove.className = "recent-remove";
  remove.type = "button";
  remove.dataset.removeRecent = document.path;
  remove.setAttribute(
    "aria-label",
    `Remove ${document.name} from recent documents`,
  );
  remove.title = "Remove from recent";
  remove.textContent = "×";

  item.append(link, remove);
  return item;
}

function createImagePlaceholder(
  label: string,
  detail: string,
): HTMLSpanElement {
  const placeholder = document.createElement("span");
  placeholder.className = "image-placeholder";
  placeholder.setAttribute("role", "img");
  placeholder.setAttribute("aria-label", `${label}. ${detail}`);

  placeholder.innerHTML =
    '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"></rect><circle cx="8.5" cy="9.5" r="1.5"></circle><path d="m4 17 5-5 4 4 2.5-2.5L20 18"></path><path d="m3 3 18 18"></path></svg>';

  const text = document.createElement("span");
  text.className = "image-placeholder-text";
  const title = document.createElement("strong");
  title.textContent = label;
  const caption = document.createElement("span");
  caption.textContent = detail;
  text.append(title, caption);
  placeholder.append(text);

  return placeholder;
}

function decodeLocalPath(value: string): string | null {
  const withoutQuery = value.split(/[?#]/, 1)[0] ?? value;
  if (!withoutQuery.trim()) {
    return null;
  }

  try {
    return decodeURIComponent(withoutQuery);
  } catch {
    return withoutQuery;
  }
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}
