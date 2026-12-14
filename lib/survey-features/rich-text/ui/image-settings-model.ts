/**
 * What the image settings dialog reads from and writes to one `<img>`.
 * Settings are written as inline style and attributes, which survive the
 * surveyHtml sanitizer and render the same in the designer and for respondents.
 * Only the settings the author changed are written, so legacy authored styles
 * stay byte-identical when, say, only the alt text changes.
 */
export type Align = "inline" | "left" | "center" | "right";
export type SizePreset = "small" | "medium" | "large" | "full" | "original" | "custom";

export interface Settings {
  alt: string | null;
  decorative: boolean;
  width: string;
  cap: string;
  maxHeight: string;
  align: Align;
  /** `undefined` where a link is not offered (choice labels). */
  link?: string;
  cls: string;
}

export const sizePresets: Record<Exclude<SizePreset, "custom">, { width: string; label: string }> = {
  small: { width: "160px", label: "Small" },
  medium: { width: "320px", label: "Medium" },
  large: { width: "480px", label: "Large" },
  full: { width: "100%", label: "Full width" },
  original: { width: "", label: "Original" },
};

/** A bare number is pixels; anything else is passed through as a CSS length. */
export function dimension(value: string) {
  const size = value.trim();
  return /^\d+(?:\.\d+)?$/.test(size) ? `${size}px` : size;
}

export function readAlign(image: HTMLImageElement): Align {
  const { float, display, marginLeft, marginInlineStart } = image.style;
  if (float === "left" || float === "right") return float;
  if (display === "block" && [marginLeft, marginInlineStart].includes("auto")) return "center";
  return "inline";
}

export function readSettings(image: HTMLImageElement): Settings {
  const alt = image.getAttribute("alt");
  return {
    alt,
    decorative: alt === "",
    width: image.style.width || image.getAttribute("width") || "",
    cap: image.style.maxWidth.replace(/^min\(100%,\s*([^()\s]+)\s*\)$/, "$1"),
    maxHeight: image.style.maxHeight.replace(/px$/, ""),
    align: readAlign(image),
    link: image.dataset.link,
    cls: image.getAttribute("class") ?? "",
  };
}

export function sizePreset({ width, cap }: Pick<Settings, "width" | "cap">): SizePreset {
  if (cap && cap !== "100%") return "custom";
  const match = Object.entries(sizePresets).find(([, preset]) => preset.width === dimension(width));
  return match ? match[0] as SizePreset : "custom";
}

function applySize(image: HTMLImageElement, draft: Settings, saved: Settings) {
  if (draft.width === saved.width && draft.cap === saved.cap) return;
  if (draft.width !== saved.width) {
    image.removeAttribute("width");
    image.style.width = dimension(draft.width);
  }
  image.removeAttribute("height");
  if (draft.cap !== saved.cap || !saved.cap) {
    image.style.maxWidth = draft.cap ? `min(100%, ${dimension(draft.cap)})` : "100%";
  }
  image.style.height = "auto";
}

// A capped height keeps proportions by letterboxing instead of squashing.
function applyMaxHeight(image: HTMLImageElement, maxHeight: string) {
  image.style.maxHeight = maxHeight ? dimension(maxHeight) : "";
  image.style.objectFit = maxHeight ? "contain" : "";
  if (maxHeight) image.style.height = "auto";
}

const alignStyles: Record<Align, Partial<CSSStyleDeclaration>> = {
  inline: { float: "", display: "", marginInline: "", marginBlock: "" },
  left: { float: "left", display: "", marginInline: "0 0.75em", marginBlock: "0 0.5em" },
  center: { float: "", display: "block", marginInline: "auto", marginBlock: "0.5em" },
  right: { float: "right", display: "", marginInline: "0.75em 0", marginBlock: "0 0.5em" },
};

function applyAttributes(image: HTMLImageElement, draft: Settings, saved: Settings) {
  if (draft.decorative) image.alt = "";
  else if (draft.alt !== null) image.alt = draft.alt;
  if (draft.cls !== saved.cls) {
    if (draft.cls.trim()) image.setAttribute("class", draft.cls.trim());
    else image.removeAttribute("class");
  }
  // `data-link` on the result means "set this link"; an untouched link is left to the editor as it is.
  if (draft.link !== undefined && draft.link !== saved.link) image.dataset.link = draft.link.trim();
  else delete image.dataset.link;
}

export function applySettings(image: HTMLImageElement, draft: Settings) {
  const saved = readSettings(image);
  applyAttributes(image, draft, saved);
  applySize(image, draft, saved);
  if (draft.maxHeight !== saved.maxHeight) applyMaxHeight(image, draft.maxHeight);
  if (draft.align !== saved.align) Object.assign(image.style, alignStyles[draft.align]);
  return image;
}

// A positive number (a nonzero digit somewhere), with an optional unit.
const sizePattern = /^(?=[\d.]*[1-9])\d+(?:\.\d+)?(?:px|%|em|rem|vw)?$/;

function validSize(value: string, saved: string) {
  return value === saved || value === "" || sizePattern.test(value);
}

function validLink(link: string | undefined, saved: string | undefined) {
  if (link === saved || !link?.trim()) return true;
  try {
    return /^https:\/\//i.test(link.trim()) && new URL(link.trim()).protocol === "https:";
  } catch {
    return false;
  }
}

// An authored class the dialog did not write (`w-1/2`) is kept as long as the author leaves it alone.
function validClass(cls: string, saved: string) {
  return cls === saved || !cls || /^\s*-?[_a-zA-Z][\w-]*(?:\s+-?[_a-zA-Z][\w-]*)*\s*$/.test(cls);
}

// alt="" is what makes an image decorative, so leaving decorative needs words, or it reopens decorative.
function leavesDecorativeBlank(draft: Settings, saved: Settings) {
  return saved.decorative && !draft.decorative && !draft.alt?.trim();
}

/** The first problem with a draft, worded for the author, or "" when it can be applied. */
export function draftProblem(draft: Settings, saved: Settings) {
  const sizes = [[draft.width, saved.width], [draft.cap, saved.cap], [draft.maxHeight, saved.maxHeight]];
  if (!sizes.every(([value, was]) => validSize(value.trim(), was))) return "Enter a positive size, or leave the field blank.";
  if (!validLink(draft.link, saved.link)) return "Enter a link that starts with https://.";
  if (!validClass(draft.cls, saved.cls)) return "Enter CSS class names separated by spaces.";
  if (leavesDecorativeBlank(draft, saved)) return "Describe the image in the alt text, or keep it decorative.";
  return "";
}

export function settingsChanged(draft: Settings, saved: Settings) {
  return (Object.keys(saved) as (keyof Settings)[]).some(key => draft[key] !== saved[key]);
}
