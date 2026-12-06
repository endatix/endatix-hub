/** The images a mutation added or changed. */
function changedImages(change: MutationRecord): HTMLImageElement[] {
  const nodes = change.type === "childList" ? [...change.addedNodes] : [change.target];
  return nodes.flatMap((node) => {
    if (node instanceof HTMLImageElement) return [node];
    return node instanceof Element ? [...node.querySelectorAll("img")] : [];
  });
}

/**
 * Records every src an image under the document is given, in order, as the browser would request
 * it (a data: URL is never requested). jsdom loads no images, so this stands in for the network.
 * Call `stop` in `afterEach`.
 */
export function recordRequestedImageSources(): { requested: string[]; stop: () => void } {
  const requested: string[] = [];
  const recorder = new MutationObserver((changes) => {
    const sources = changes.flatMap((change) => changedImages(change)).map((image) => image.getAttribute("src") ?? "");
    requested.push(...sources.filter((src) => src && !src.startsWith("data:")));
  });
  recorder.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["src"] });
  return { requested, stop: () => recorder.disconnect() };
}
