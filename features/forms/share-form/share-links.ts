import { withBasePath } from "@/lib/hosting";

export type EmbedHeightMode = "auto" | "fill";

const EMBED_SCRIPT_PATH = withBasePath("/embed/v1/embed.js");

/** The site's address; empty while rendering on the server, where it is not known. */
const siteOrigin = (): string => globalThis.window?.location.origin ?? "";

export function getShareUrl(formId: string): string {
  return `${siteOrigin()}${withBasePath(`/share/${encodeURIComponent(formId)}`)}`;
}

export function getEmbedCode(
  formId: string,
  heightMode: EmbedHeightMode,
): string {
  const heightModeAttr =
    heightMode === "fill" ? ` data-height-mode="fill"` : "";
  return `<script src="${siteOrigin()}${EMBED_SCRIPT_PATH}" data-form-id="${encodeURIComponent(formId)}"${heightModeAttr}></script>`;
}
