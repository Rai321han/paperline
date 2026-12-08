import DOMPurify, { type Config, type DOMPurify as Purifier } from "dompurify";

const DOCUMENT_CONFIG: Config = {
  USE_PROFILES: { html: true, mathMl: true },
  FORBID_TAGS: [
    "script",
    "style",
    "iframe",
    "object",
    "embed",
    "form",
    "textarea",
    "select",
    "option",
    "link",
    "meta",
    "base",
    "video",
    "audio",
    "source",
    "track",
    "canvas",
    "dialog",
    "svg",
  ],
  FORBID_ATTR: [
    "target",
    "ping",
    "srcset",
    "poster",
    "action",
    "formaction",
  ],
  ALLOW_DATA_ATTR: true,
  ALLOW_UNKNOWN_PROTOCOLS: false,
};

let documentPurifier: Purifier | null = null;
let svgPurifier: Purifier | null = null;

function getDocumentPurifier(): Purifier {
  if (documentPurifier) {
    return documentPurifier;
  }

  const purifier = DOMPurify(window);
  purifier.addHook("afterSanitizeAttributes", (node) => {
    if (!(node instanceof Element)) {
      return;
    }

    sanitizeCommonAttributes(node);

    if (node.tagName === "A") {
      const href = node.getAttribute("href")?.trim() ?? "";
      if (href && !isSafeLink(href)) {
        node.removeAttribute("href");
      }
    }

    if (node.tagName === "IMG") {
      const source = node.getAttribute("src")?.trim() ?? "";
      if (!source || !isSafeImageSource(source)) {
        node.removeAttribute("src");
      }
      node.setAttribute("decoding", "async");
      node.setAttribute("loading", "lazy");
      node.setAttribute("referrerpolicy", "no-referrer");
    }

    if (node.tagName === "INPUT") {
      const type = node.getAttribute("type")?.toLowerCase();
      if (type !== "checkbox") {
        node.remove();
        return;
      }

      node.setAttribute("type", "checkbox");
      node.setAttribute("disabled", "");
      node.removeAttribute("name");
      node.removeAttribute("value");
      node.removeAttribute("form");
    }
  });

  documentPurifier = purifier;
  return purifier;
}

function getSvgPurifier(): Purifier {
  if (svgPurifier) {
    return svgPurifier;
  }

  const purifier = DOMPurify(window);
  purifier.addHook("afterSanitizeAttributes", (node) => {
    if (!(node instanceof Element)) {
      return;
    }

    sanitizeCommonAttributes(node);

    for (const attribute of ["href", "xlink:href", "src"]) {
      const value = node.getAttribute(attribute)?.trim();
      if (value && value !== "#" && !value.startsWith("#")) {
        node.removeAttribute(attribute);
      }
    }
  });

  svgPurifier = purifier;
  return purifier;
}

function sanitizeCommonAttributes(node: Element): void {
  const style = node.getAttribute("style");
  if (style && /(?:url\s*\(|expression\s*\(|@import)/i.test(style)) {
    node.removeAttribute("style");
  }

  for (const attribute of Array.from(node.attributes)) {
    if (/^on/i.test(attribute.name)) {
      node.removeAttribute(attribute.name);
    }
  }
}

function isSafeLink(value: string): boolean {
  if (value.startsWith("#")) {
    return true;
  }

  try {
    const url = new URL(value);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      Boolean(url.hostname) &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

function isSafeImageSource(value: string): boolean {
  if (!value || value.startsWith("//")) {
    return false;
  }

  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) {
    return false;
  }

  return !value.startsWith("/") && !value.startsWith("\\");
}

export function sanitizeDocumentHtml(html: string): string {
  return getDocumentPurifier().sanitize(html, DOCUMENT_CONFIG);
}

export function sanitizeDiagramSvg(svg: string): string {
  return getSvgPurifier().sanitize(svg, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: ["script", "foreignObject"],
    ADD_TAGS: ["style", "use", "text", "tspan", "textPath", "glyph", "marker", "pattern", "defs", "symbol", "clipPath", "mask", "filter", "linearGradient", "radialGradient", "stop"],
    ALLOW_DATA_ATTR: true,
    ALLOW_UNKNOWN_PROTOCOLS: false,
    ALLOWED_URI_REGEXP: /^(?:#|https?:)/i,
  });
}
