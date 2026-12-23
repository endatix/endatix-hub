import type { StaticImageData } from "next/image";
import type { ReleaseEdition } from "@/features/hub-guide/types";

export interface ReleasePage {
  title: string;
  /** Plain text. An empty line starts a new paragraph. */
  body: string;
  image?: { light: StaticImageData; dark: StaticImageData; alt: string };
}

/** What one release tells people about, in one file under `releases/`. */
export interface Release extends ReleaseEdition {
  /** Shown to people; `edition` decides the order. */
  version: string;
  pages: readonly [ReleasePage, ...ReleasePage[]];
}
