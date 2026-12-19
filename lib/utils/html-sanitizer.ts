import sanitize, { AllowedAttribute, IOptions } from "sanitize-html";
import { decodeHTML } from "entities";

/**
 * Allowed HTML tags for rich text content in surveys.
 */
const ALLOWED_TAGS = [
  "a",
  "p",
  "blockquote",
  "br",
  "code",
  "del",
  "em",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "img",
  "ins",
  "li",
  "ol",
  "pre",
  "s",
  "span",
  "strong",
  "sub",
  "sup",
  "table",
  "tbody",
  "td",
  "tfoot",
  "th",
  "thead",
  "tr",
  "u",
  "ul",
] as const;

/**
 * Allowed HTML attributes per tag.
 * '*' applies to all tags.
 */
const ALLOWED_ATTRIBUTES: Record<string, AllowedAttribute[]> = {
  "*": ["style", "class", "role", "title"],
  a: ["target", "href", "title", "rel"],
  img: [
    "src",
    "srcset",
    "alt",
    "title",
    "width",
    "height",
    "data-image-label",
    "data-natural-size",
  ],
};

/**
 * Allowed URL schemes for links and images.
 */
const ALLOWED_SCHEMES = ["https", "mailto", "tel"] as const;
const ALLOWED_IMAGE_SCHEMES = ["data", "https"] as const;

/**
 * Transform function to enforce security attributes on external links.
 */
function enforceLinkSecurity(
  tagName: string,
  attribs: Record<string, string>,
): { tagName: string; attribs: Record<string, string> } {
  const href = attribs.href;
  if (!href) {
    return { tagName, attribs };
  }

  // Check if it's an external link (not mailto, tel, or same origin)
  const isExternalLink =
    href.startsWith("https://") &&
    !href.startsWith("mailto:") &&
    !href.startsWith("tel:");

  if (isExternalLink) {
    // Enforce security attributes for external links
    const existingRel = attribs.rel || "";
    const relSet = new Set(
      existingRel.split(/\s+/).filter((r) => r.length > 0),
    );
    relSet.add("noopener");
    relSet.add("noreferrer");

    return {
      tagName,
      attribs: {
        ...attribs,
        rel: Array.from(relSet).join(" "),
        target: attribs.target || "_blank",
      },
    };
  }

  return { tagName, attribs };
}

/**
 * Strict sanitization preset - minimal tags, maximum security.
 * Use for untrusted user input or highly sensitive contexts.
 */
const strictSanitizationOptions: IOptions = {
  allowedTags: ["strong", "em", "u", "s", "code", "span"],
  allowedAttributes: {
    "*": ["style", "class"],
    span: ["style", "class"],
  },
  allowedSchemes: [],
  allowProtocolRelative: false,
  disallowedTagsMode: "discard",
  nestingLimit: 2,
};

/**
 * PDF sanitization preset - strips all HTML and returns plain text only.
 * Use for PDF export and any non-DOM context (e.g. @react-pdf/renderer Text) where only
 * plain text is supported and HTML must not be rendered.
 */
const pdfSanitizationOptions: IOptions = {
  allowedTags: [],
  allowedAttributes: {},
  allowProtocolRelative: false,
  disallowedTagsMode: "discard",
};

/**
 * Inline sanitization preset - phrasing content only, safe inside <label> and inline contexts.
 * Use for question titles, labels, and any content that must not contain block-level elements.
 *
 * Allows: strong, em, u, s, sub, sup, del, ins, code, span, a (no img, no block tags).
 *
 * Deliberately excludes `style` and `class`: authors sometimes hard-code a
 * text/background color (e.g. a rich-text editor emitting
 * `<span style="color:rgb(102,163,224)">`), which looks fine on the light
 * canvas it was authored on but breaks contrast in dark mode and reads as
 * visually "off" against the rest of Hub's own styling. Stripping
 * presentational attributes keeps the structural/semantic formatting
 * (bold, italic, underline, super/subscript, links) while letting Hub's own
 * theme — not the author's — decide color.
 */
const INLINE_ALLOWED_TAGS = [
  "a",
  "code",
  "del",
  "em",
  "ins",
  "s",
  "span",
  "strong",
  "sub",
  "sup",
  "u",
] as const;

const inlineSanitizationOptions: IOptions = {
  allowedTags: [...INLINE_ALLOWED_TAGS],
  allowedAttributes: {
    "*": ["role", "title"],
    a: ["target", "href", "title", "rel"],
  },
  allowedSchemes: [...ALLOWED_SCHEMES],
  allowProtocolRelative: false,
  disallowedTagsMode: "discard",
  nestingLimit: 2,
  transformTags: {
    a: enforceLinkSecurity,
  },
};

/**
 * Nesting depth stored and rendered rich text may reach. The field editor wraps list-item
 * content in `<p>` and puts colour on its own `<span>`, so a bold, coloured word in a list
 * item sits six levels deep; a lower limit silently drops images and marks on Save.
 */
const RICH_TEXT_NESTING_LIMIT = 12;

/**
 * Moderate (block) sanitization preset - balanced security and functionality.
 * Use for question descriptions and rich text where block elements (headings, lists, tables) are allowed.
 *
 * Security features:
 * - Blocks protocol-relative URLs (//evil.com)
 * - Only allows https, mailto, tel schemes
 * - Limits nesting depth to prevent DoS
 * - Strips dangerous tags and attributes
 * - Enforces rel="noopener noreferrer" on external links via transform
 */
const moderateSanitizationOptions: IOptions = {
  allowedTags: [...ALLOWED_TAGS],
  allowedAttributes: ALLOWED_ATTRIBUTES,
  allowedSchemes: [...ALLOWED_SCHEMES],
  allowedSchemesByTag: {
    img: [...ALLOWED_IMAGE_SCHEMES],
  },
  allowProtocolRelative: false,
  disallowedTagsMode: "discard",
  nestingLimit: RICH_TEXT_NESTING_LIMIT,
  transformTags: {
    a: enforceLinkSecurity,
  },
};

/**
 * Attributes stored HTML keeps for the editor (the image file name shown in image settings)
 * but rendered survey markup drops, so respondents never receive them.
 */
const EDITOR_ONLY_ATTRIBUTES: ReadonlySet<string> = new Set([
  "data-image-label",
]);

const RENDERED_ATTRIBUTES: Record<string, AllowedAttribute[]> =
  Object.fromEntries(
    Object.entries(ALLOWED_ATTRIBUTES).map(([tag, attributes]) => [
      tag,
      attributes.filter(
        (attribute) =>
          typeof attribute !== "string" ||
          !EDITOR_ONLY_ATTRIBUTES.has(attribute),
      ),
    ]),
  );

/**
 * Rendered sanitization preset - the moderate preset without editor-only attributes.
 * Use for survey markup shown to respondents and on the designer canvas (markdown output).
 */
const renderedSanitizationOptions: IOptions = {
  ...moderateSanitizationOptions,
  allowedAttributes: RENDERED_ATTRIBUTES,
};

/**
 * Survey HTML sanitization preset - for the HTML-bearing survey properties
 * (`html` questions, `completedHtml`, `completedHtmlOnCondition[].html`,
 * `completedBeforeHtml`, `loadingHtml`).
 *
 * Same security posture as the rendered preset (identical schemes, attribute
 * allow-list and link hardening), but authors use these properties to lay out
 * whole blocks of content, so it additionally allows structural tags.
 */
const SURVEY_HTML_EXTRA_TAGS = [
  "b",
  "caption",
  "col",
  "colgroup",
  "dd",
  "div",
  "dl",
  "dt",
  "figcaption",
  "figure",
  "hr",
  "i",
  "small",
] as const;

const surveyHtmlSanitizationOptions: IOptions = {
  ...renderedSanitizationOptions,
  allowedTags: [...ALLOWED_TAGS, ...SURVEY_HTML_EXTRA_TAGS],
};

/**
 * Editor sanitization preset - survey HTML plus the editor-only attributes, for markup
 * loaded into or inserted by the rich-text field editor, which writes the stored value.
 */
const editorSanitizationOptions: IOptions = {
  ...surveyHtmlSanitizationOptions,
  allowedAttributes: ALLOWED_ATTRIBUTES,
};

/**
 * Clipboard sanitization preset - for HTML pasted into a rich-text editor, before Hub parses it.
 *
 * Keeps the survey-HTML formatting so the author's text survives the paste, and allows the
 * local image schemes desktop clipboards use (`file:` from Word, `cid:` from Outlook, `blob:`,
 * `data:`) on `img src` only: Hub matches those images to clipboard files and uploads them,
 * and never renders the local source. No nesting limit, so deep Word markup keeps its text.
 */
const clipboardSanitizationOptions: IOptions = {
  ...surveyHtmlSanitizationOptions,
  allowedSchemesByTag: {
    img: ["https", "data", "file", "cid", "blob"],
  },
  nestingLimit: undefined,
};

/**
 * Default sanitization options - uses moderate preset.
 * @internal This configuration is security-critical. Changes should be reviewed carefully.
 */
const defaultSanitizationOptions = moderateSanitizationOptions;

function sanitizeHtml(
  dirtyHtml: string,
  sanitizeOptions: IOptions = defaultSanitizationOptions,
): string {
  if (!dirtyHtml || typeof dirtyHtml !== "string") {
    return "";
  }

  return sanitize(dirtyHtml, sanitizeOptions);
}

function sanitizeHtmlInline(dirtyHtml: string): string {
  return sanitizeHtml(dirtyHtml, inlineSanitizationOptions);
}

/**
 * Sanitization preset configuration.
 *
 * - `strict`: Minimal tags, maximum security (for untrusted input)
 * - `inline`: Phrasing content only, safe inside &lt;label&gt; (for titles, labels)
 * - `moderate`: Block + inline content (for descriptions, rich text)
 * - `rendered`: Moderate without editor-only attributes, for rendered survey markup
 * - `surveyHtml`: Rendered + structural tags, for HTML-bearing survey properties
 * - `editor`: Survey HTML plus editor-only attributes, for the rich-text field editor
 * - `pdf`: No tags, plain text only (for PDF export and non-DOM contexts)
 * - `clipboard`: Survey-HTML formatting plus local image sources, for pasted HTML before matching
 */
export const sanitizationPresets = {
  strict: strictSanitizationOptions,
  inline: inlineSanitizationOptions,
  moderate: moderateSanitizationOptions,
  rendered: renderedSanitizationOptions,
  surveyHtml: surveyHtmlSanitizationOptions,
  editor: editorSanitizationOptions,
  pdf: pdfSanitizationOptions,
  clipboard: clipboardSanitizationOptions,
} as const;

/**
 * HTML sanitizer utility for secure rich text rendering.
 *
 * Provides secure HTML sanitization with sensible defaults for survey content.
 * Automatically enforces security best practices like rel="noopener noreferrer" on external links.
 *
 * @example
 * ```typescript
 * // Use default (moderate) preset
 * const safe = htmlSanitizer.sanitize('<script>alert("XSS")</script><strong>Safe</strong>');
 *
 * // Use strict preset for untrusted input
 * const strict = htmlSanitizer.sanitize(userInput, htmlSanitizer.presets.strict);
 *
 * // Use inline preset for titles/labels (no block elements)
 * const labelHtml = htmlSanitizer.sanitize(question.title, htmlSanitizer.presets.inline);
 *
 * // Plain text for Hub UI (tables, ToC). PDF `<Text>` uses `pdfPlainText`.
 * const plainText = htmlSanitizer.toPlainText(question.title);
 * ```
 */
export const htmlSanitizer = {
  /**
   * Sanitizes HTML content to prevent XSS attacks.
   *
   * @param dirtyHtml - The potentially unsafe HTML string to sanitize
   * @param sanitizeOptions - Optional custom sanitization options. Defaults to moderate preset.
   * @returns The sanitized HTML string safe for rendering
   */
  sanitize: sanitizeHtml,

  /**
   * Sanitizes HTML content to prevent XSS attacks while preserving safe formatting using the inline preset.
   *
   * @param dirtyHtml - The potentially unsafe HTML string to sanitize
   * @returns The sanitized HTML string safe for rendering
   */
  sanitizeInline: sanitizeHtmlInline,

  /**
   * Strips tags for Hub UI text (matrix cells, ToC). PDF `<Text>` uses `pdfPlainText`.
   */
  toPlainText(dirtyHtml: string): string {
    // sanitize-html re-escapes; decode (HTML level) so the UI shows `<` not `&lt;`.
    return decodeHTML(sanitizeHtml(dirtyHtml, pdfSanitizationOptions));
  },

  /**
   * The alt text of every image in the HTML, joined by spaces: what an
   * image-only label reads as where only text fits.
   */
  imageAltText(dirtyHtml: string): string {
    const alts: string[] = [];
    sanitizeHtml(dirtyHtml, {
      allowedTags: ["img"],
      allowedAttributes: { img: ["alt"] },
      transformTags: {
        img: (tagName, attribs) => {
          alts.push(attribs.alt?.trim() ?? "");
          return { tagName, attribs };
        },
      },
    });
    // The parser hands attributes over with their entities already decoded.
    return alts.filter(Boolean).join(" ");
  },

  /**
   * Default sanitization options (moderate preset).
   * These options are security-focused and recommended for most use cases.
   */
  defaultOptions: defaultSanitizationOptions,

  /**
   * Available sanitization presets for different security requirements.
   */
  presets: sanitizationPresets,
} as const;
