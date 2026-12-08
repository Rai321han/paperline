import { afterEach, describe, expect, it } from "vitest";
import {
  assetImageUrl,
  isLocalImageSource,
  isSupportedDocumentPath,
  validateExternalUrl,
} from "../../src/native";

const originalUserAgent = navigator.userAgent;

afterEach(() => {
  Object.defineProperty(navigator, "userAgent", {
    configurable: true,
    value: originalUserAgent,
  });
});

describe("isSupportedDocumentPath", () => {
  it.each([
    ["/home/reader/notes.md", true],
    ["/home/reader/NOTES.MD", true],
    ["/home/reader/paper.markdown", true],
    ["/home/reader/file.mdown", true],
    ["/home/reader/file.mkd", true],
    ["C:\\docs\\notes.md", true],
    ["/home/reader/notes.md?download=1", true],
    ["/home/reader/notes.txt", false],
    ["/home/reader/markdown", false],
    ["/home/reader/.md.txt", false],
  ])("classifies %s", (path, expected) => {
    expect(isSupportedDocumentPath(path)).toBe(expected);
  });
});

describe("validateExternalUrl", () => {
  it("accepts safe HTTP and HTTPS URLs", () => {
    expect(validateExternalUrl("https://example.com/a?b=1")?.hostname).toBe(
      "example.com",
    );
    expect(validateExternalUrl("http://localhost:8080")?.protocol).toBe(
      "http:",
    );
  });

  it("rejects unsafe protocols, credentials, and malformed values", () => {
    expect(validateExternalUrl("javascript:alert(1)")).toBeNull();
    expect(validateExternalUrl("file:///etc/passwd")).toBeNull();
    expect(validateExternalUrl("https://user:pass@example.com")).toBeNull();
    expect(validateExternalUrl("not a url")).toBeNull();
  });
});

describe("assetImageUrl", () => {
  it("encodes relative paths for the Linux asset protocol", () => {
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 (X11; Linux x86_64)",
    });

    expect(assetImageUrl("images/a b.png")).toBe(
      "paperline-asset://localhost/image?path=images%2Fa%20b.png",
    );
  });

  it("uses the Windows asset origin on Windows", () => {
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
    });

    expect(assetImageUrl("images/diagram.svg")).toBe(
      "http://paperline-asset.localhost/image?path=images%2Fdiagram.svg",
    );
  });
});

describe("isLocalImageSource", () => {
  it.each([
    ["images/diagram.png", true],
    ["./diagram.png", true],
    ["../assets/diagram.png", true],
    ["folder/with space.png", true],
    ["", false],
    ["//example.com/a.png", false],
    ["https://example.com/a.png", false],
    ["data:image/png;base64,abc", false],
    ["/etc/passwd", false],
    ["\\windows\\path.png", false],
  ])("classifies %s", (source, expected) => {
    expect(isLocalImageSource(source)).toBe(expected);
  });
});
