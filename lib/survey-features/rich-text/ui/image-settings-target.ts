import { createContext } from "react";

export interface ImageTarget {
  scope: "choice" | "field";
  images: HTMLImageElement[];
  selected: number;
  /** A null replacement removes only the occurrence at index. */
  commit(index: number, image: HTMLImageElement | null): boolean;
}

/** The width cap a new choice image gets when it carries no size of its own. */
export const CHOICE_IMAGE_CAP = "min(100%, 100px)";

export const OpenImageSettings = createContext<((target: ImageTarget) => void) | null>(null);

export function imageDraft(target: ImageTarget, index: number) {
  const original = target.images[index];
  if (original) return original.cloneNode(false) as HTMLImageElement;
  const image = document.createElement("img");
  if (target.scope === "choice") {
    image.style.maxWidth = CHOICE_IMAGE_CAP;
    image.style.height = "auto";
  } else {
    image.dataset.link = "";
  }
  return image;
}

export function inlineImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("The image could not be read."));
    reader.readAsDataURL(file);
  });
}
