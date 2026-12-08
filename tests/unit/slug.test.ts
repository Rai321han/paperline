import { describe, expect, it } from "vitest";
import { HeadingSlugger, slugifyHeading } from "../../src/lib/slug";

describe("slugifyHeading", () => {
  it.each([
    ["Hello, World!", "hello-world"],
    ["  Multiple   spaces  ", "multiple-spaces"],
    ["Under_scores and-dashes", "under-scores-and-dashes"],
    ["Café déjà vu", "café-déjà-vu"],
    ["বাংলা লেখা", "বাংলা-লেখা"],
    ["--Already--Slugged--", "already-slugged"],
  ])("slugifies %s", (input, expected) => {
    expect(slugifyHeading(input)).toBe(expected);
  });

  it("uses a fallback for empty headings", () => {
    expect(slugifyHeading("!!!")).toBe("section");
    expect(slugifyHeading("   ")).toBe("section");
  });
});

describe("HeadingSlugger", () => {
  it("prefixes heading IDs", () => {
    const slugger = new HeadingSlugger();
    expect(slugger.slug("Reading notes")).toBe("h-reading-notes");
  });

  it("deduplicates repeated headings", () => {
    const slugger = new HeadingSlugger();
    expect(slugger.slug("Overview")).toBe("h-overview");
    expect(slugger.slug("Overview")).toBe("h-overview-2");
    expect(slugger.slug("Overview")).toBe("h-overview-3");
  });

  it("also deduplicates headings that resemble generated suffixes", () => {
    const slugger = new HeadingSlugger();
    expect(slugger.slug("Overview")).toBe("h-overview");
    expect(slugger.slug("Overview")).toBe("h-overview-2");
    expect(slugger.slug("Overview 2")).toBe("h-overview-2-2");
    expect(slugger.slug("Overview")).toBe("h-overview-3");
  });
});
