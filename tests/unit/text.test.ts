import { describe, expect, it, vi } from "vitest";
import {
  errorMessage,
  escapeHtml,
  formatBytes,
  prefersReducedMotion,
} from "../../src/lib/text";

describe("escapeHtml", () => {
  it("escapes all HTML-sensitive characters", () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;",
    );
  });

  it("leaves ordinary text untouched", () => {
    expect(escapeHtml("A quiet Markdown reader")).toBe(
      "A quiet Markdown reader",
    );
  });
});

describe("formatBytes", () => {
  it.each([
    [0, "0 B"],
    [500, "500 B"],
    [1024, "1.0 KB"],
    [1536, "1.5 KB"],
    [12 * 1024, "12 KB"],
    [1024 * 1024, "1.0 MB"],
    [5.5 * 1024 * 1024, "5.5 MB"],
    [3 * 1024 * 1024 * 1024, "3.0 GB"],
  ])("formats %s bytes as %s", (bytes, expected) => {
    expect(formatBytes(bytes)).toBe(expected);
  });

  it("returns an empty label for invalid sizes", () => {
    expect(formatBytes(-1)).toBe("");
    expect(formatBytes(Number.NaN)).toBe("");
    expect(formatBytes(Number.POSITIVE_INFINITY)).toBe("");
  });
});

describe("errorMessage", () => {
  it("uses Error and string messages when present", () => {
    expect(errorMessage(new Error("Read failed"))).toBe("Read failed");
    expect(errorMessage("No such file")).toBe("No such file");
  });

  it("falls back for empty or unknown values", () => {
    expect(errorMessage(new Error("   "))).toBe("Something went wrong.");
    expect(errorMessage({ message: "not an Error" })).toBe(
      "Something went wrong.",
    );
  });
});

describe("prefersReducedMotion", () => {
  it("reflects the media query", () => {
    const matchMedia = vi
      .spyOn(window, "matchMedia")
      .mockReturnValue({ matches: true } as MediaQueryList);

    expect(prefersReducedMotion()).toBe(true);
    expect(matchMedia).toHaveBeenCalledWith(
      "(prefers-reduced-motion: reduce)",
    );
  });
});
