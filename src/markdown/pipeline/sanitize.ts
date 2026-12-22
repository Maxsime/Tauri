import DOMPurify from "dompurify";
import { localImageUrl } from "../../io/fs";
import { resolveRelative } from "../../io/paths";

// MD-11: raw HTML goes through DOMPurify (html, svg and mathMl profiles).
// The hooks also enforce MD-07: no resource may load from the network unless
// remote images are allowed, and local images go through `liseuse-img`.

export interface SanitizeContext {
  baseDir: string;
  allowRemoteImages: boolean;
}

let ctx: SanitizeContext = { baseDir: "", allowRemoteImages: false };
let hooked = false;

const REMOTE = /^(https?:)?\/\//i;
const URL_ATTRS = [
  "src",
  "href",
  "xlink:href",
  "srcset",
  "poster",
  "background",
  "action",
  "formaction",
];

function installHooks(): void {
  if (hooked) return;
  hooked = true;

  DOMPurify.addHook("uponSanitizeAttribute", (_node, data) => {
    // CSS url() could fetch from the network or point at arbitrary files.
    if (data.attrName === "style" && /url\s*\(|@import|expression\s*\(/i.test(data.attrValue)) {
      data.keepAttr = false;
    }
    // Set below by rewriteImage only: a document naming its own path here would
    // have that file embedded in the HTML export.
    if (data.attrName === "data-local-path" || data.attrName === "data-blocked-src") {
      data.keepAttr = false;
    }
  });

  DOMPurify.addHook("afterSanitizeAttributes", (node) => {
    const el = node as Element;
    const tag = el.tagName.toLowerCase();
    for (const attr of URL_ATTRS) {
      const value = el.getAttribute(attr);
      if (value === null) continue;
      if (tag === "a" && attr === "href") continue; // links are handled on click
      if (tag === "img" && attr === "src") {
        rewriteImage(el, value);
        continue;
      }
      // Any other resource URL (svg <image>, srcset, poster…) is dropped.
      if (!value.startsWith("#") && !value.startsWith("data:")) el.removeAttribute(attr);
    }
    if (tag === "input") {
      // Task list checkboxes only, never interactive.
      if (el.getAttribute("type") !== "checkbox") el.remove();
      else el.setAttribute("disabled", "");
    }
    if (tag === "a") {
      const href = el.getAttribute("href") ?? "";
      if (/^\s*(javascript|vbscript|data):/i.test(href)) el.removeAttribute("href");
      el.removeAttribute("target");
    }
  });
}

function rewriteImage(img: Element, src: string): void {
  if (src.startsWith("data:")) return;
  if (REMOTE.test(src)) {
    if (ctx.allowRemoteImages && /^https?:/i.test(src)) {
      img.setAttribute("referrerpolicy", "no-referrer");
      return;
    }
    img.setAttribute("data-blocked-src", src);
    img.removeAttribute("src");
    img.classList.add("blocked-image");
    return;
  }
  const abs = /^[a-z]:[\\/]/i.test(src) ? src : resolveRelative(ctx.baseDir, src);
  if (abs === null) {
    img.removeAttribute("src");
    return;
  }
  img.setAttribute("src", localImageUrl(abs));
  img.setAttribute("data-local-path", abs);
}

export function sanitize(html: string, context: SanitizeContext): string {
  installHooks();
  ctx = context;
  try {
    return DOMPurify.sanitize(html, {
      USE_PROFILES: { html: true, svg: true, svgFilters: true, mathMl: true },
      ADD_ATTR: ["data-line", "data-lang", "data-blocked-src", "data-local-path", "aria-hidden"],
      ADD_TAGS: ["semantics", "annotation"],
      FORBID_TAGS: [
        "style",
        "form",
        "button",
        "textarea",
        "select",
        "iframe",
        "frame",
        "object",
        "embed",
        "base",
        "meta",
        "link",
      ],
      ALLOW_DATA_ATTR: false,
    });
  } finally {
    ctx = { baseDir: "", allowRemoteImages: false };
  }
}
