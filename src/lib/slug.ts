export function slugifyHeading(value: string): string {
  const slug = value
    .normalize("NFKC")
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, "")
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  return slug || "section";
}

export class HeadingSlugger {
  private readonly used = new Set<string>();

  slug(value: string): string {
    const base = `h-${slugifyHeading(value)}`;
    let candidate = base;
    let suffix = 2;

    while (this.used.has(candidate)) {
      candidate = `${base}-${suffix}`;
      suffix += 1;
    }

    this.used.add(candidate);
    return candidate;
  }
}
