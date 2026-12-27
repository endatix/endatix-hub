import type { Release } from "../types";

const release = (
  edition: number,
  major: boolean,
  ...titles: [string, ...string[]]
): Release => {
  const [first, ...rest] = titles.map((title) => ({
    title,
    body: `${title}, first paragraph.\n\n${title}, second paragraph.`,
  }));
  return { edition, version: `0.9.${edition}`, major, pages: [first, ...rest] };
};

export const SAMPLE_MAJOR = release(1, true, "Saving", "Publishing");
export const SAMPLE_SMALL = release(2, false, "Sharing");
