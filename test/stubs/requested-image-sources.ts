/** The images a mutation added. */
function addedImages(change: MutationRecord): HTMLImageElement[] {
  return [...change.addedNodes].flatMap((node) => {
    if (node instanceof HTMLImageElement) return [node];
    return node instanceof Element ? [...node.querySelectorAll("img")] : [];
  });
}

/**
 * The sources a mutation gave images: an added image's src, or a changed src's previous and current
 * value, so a src replaced before the observer runs is still counted.
 */
function givenSources(change: MutationRecord): (string | null)[] {
  if (change.type === "childList") return addedImages(change).map((image) => image.getAttribute("src"));
  return [change.oldValue, (change.target as Element).getAttribute("src")];
}

/**
 * Records every src an image under the document is given, in order, as the browser would request
 * it (a data: URL is never requested). jsdom loads no images, so this stands in for the network.
 * Call `stop` in `afterEach`.
 */
export function recordRequestedImageSources(): { requested: string[]; stop: () => void } {
  const requested: string[] = [];
  const recorder = new MutationObserver((changes) => {
    const sources = changes.flatMap((change) => givenSources(change));
    requested.push(...sources.filter((src): src is string => src !== null && src !== "" && !src.startsWith("data:")));
  });
  recorder.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["src"], attributeOldValue: true });
  return { requested, stop: () => recorder.disconnect() };
}
