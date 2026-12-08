# Paperline

A quiet, offline Markdown reader for Linux. Paperline is built for focused reading: careful typography, local files only, and no network round-trips. Documents never leave your machine.

Built with [Tauri 2](https://tauri.app/), TypeScript, and Rust.

## Features

- **Local-first and offline** — reads Markdown directly from disk; no accounts, telemetry, or remote content.
- **Rich Markdown** — headings with stable anchors, tables, footnotes, task lists, and automatic links.
- **Math and diagrams** — KaTeX for inline and display math, Mermaid for diagrams that re-render when the theme changes.
- **Syntax highlighting** — Shiki-powered code blocks with a copy button.
- **Table of contents** — outline sidebar that tracks your position in the document.
- **In-document search** — match highlighting, counts, and previous/next navigation.
- **Recent documents** — up to eight recent files, stored locally.
- **Desktop integration** — drag and drop files, open from the command line, file associations for `.md`, `.markdown`, `.mdown`, and `.mkd`, and single-instance behavior that focuses the existing window.
- **Reading controls** — system/light/dark themes, adjustable text size and measure, selectable reading fonts (including Noto Serif Bengali), and solid/translucent/transparent backgrounds with opacity and blur.
- **Local images** — relative images are served from the document's directory with containment checks and an allowlist of image types.

## Tech Stack

| Layer | Tools |
| --- | --- |
| Desktop shell | Tauri 2, Rust |
| Frontend | TypeScript, Vite |
| Markdown | markdown-it, DOMPurify, KaTeX, Mermaid, Shiki |
| Tests | Vitest (jsdom), Vitest Browser Mode (Playwright/WebKit), Cargo test |

## Requirements

- **Node.js 24.22.1** (see `.nvmrc`) and npm
- **Rust 1.77.2+** with Cargo
- **Linux system dependencies for Tauri** (Debian/Ubuntu example):

  ```bash
  sudo apt update
  sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file \
    libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
  ```

- For browser tests, install Playwright's WebKit browser:

  ```bash
  npx playwright install webkit
  ```

## Getting Started

```bash
git clone https://github.com/Rai321han/paperline.git
cd paperline
nvm use
npm install
npm run tauri dev
```

`npm run dev` starts only the Vite frontend on `http://localhost:1420`. Use `npm run tauri dev` to run the desktop app with native file access, drag and drop, and the asset protocol.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite frontend only |
| `npm run tauri dev` | Run the desktop app in development |
| `npm run build` | Type-check and build the frontend into `dist/` |
| `npm run typecheck` | Run `tsc --noEmit` |
| `npm test` | Run unit tests (Vitest + jsdom) |
| `npm run test:browser` | Run browser tests (Playwright/WebKit) |
| `npm run test:rust` | Run Rust tests |
| `npm run check` | Type-check plus unit and Rust tests |
| `npm run build:app` | Build the desktop app and Linux bundles |

## Building Linux Packages

```bash
npm run build:app
```

Artifacts are written under `src-tauri/target/release/bundle/`:

- `deb/` — Debian package (`.deb`)
- `appimage/` — AppImage

Packaged binaries and build output are intentionally excluded from version control.

## Usage

1. Launch Paperline and choose **Open**, or drag a Markdown file onto the window.
2. Once installed, you can open a file directly:

   ```bash
   paperline ~/notes/reading.md
   ```

3. Use the sidebar for the document outline and recent files.
4. Adjust appearance from the **Appearance** panel: theme, font family, background mode, opacity, and blur.

### Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl/Cmd + O` | Open a document |
| `Ctrl/Cmd + F` | Find in document |
| `Ctrl/Cmd + +` / `Ctrl/Cmd + -` | Increase / decrease text size |
| `Ctrl/Cmd + 0` | Reset text size |
| `Esc` | Close search or the mobile sidebar |

## Preferences and Storage

Paperline stores preferences and recent documents in the WebView's local storage:

- `paperline.preferences.v2` — theme, text size, measure, font family, background settings
- `paperline.recents.v1` — recent document paths

No document content is persisted by Paperline.

## Project Structure

```text
.
├── index.html                 # App shell and UI markup
├── src/                       # TypeScript frontend
│   ├── app.ts                 # Application controller
│   ├── native.ts              # Tauri command and dialog wrappers
│   ├── document/              # Outline and in-document search
│   ├── highlight/             # Shiki and Mermaid rendering
│   ├── lib/                   # Preferences, recents, theme, shortcuts, helpers
│   ├── markdown/              # Markdown rendering and sanitization
│   └── styles/                # Design tokens and stylesheets
├── src-tauri/                 # Rust backend and Tauri configuration
│   ├── src/
│   │   ├── document.rs        # File reading and validation
│   │   ├── assets.rs          # Local image asset protocol
│   │   └── links.rs           # External URL validation
│   └── tauri.conf.json
├── tests/                     # Unit and browser tests
├── package.json
└── vite.config.ts
```

## Security

Paperline treats Markdown as untrusted input:

- Raw HTML is disabled in the Markdown renderer and rendered output is sanitized with DOMPurify.
- A strict Content Security Policy limits scripts, styles, fonts, and network access.
- External links are restricted to `http` and `https`; credentials in URLs and other schemes are rejected.
- Local images must resolve inside the open document's directory. Absolute paths, `..` traversal, and symlink escapes are rejected; only common image types are served, up to 24 MiB each.
- Documents must be regular UTF-8 files with a supported extension and are limited to 32 MiB.

## Testing

```bash
npm run typecheck
npm test
npm run test:browser
npm run test:rust
```

Or run the main suite in one step:

```bash
npm run check
```

## License

No license file is included in this repository yet. Add one before distributing or accepting contributions.
