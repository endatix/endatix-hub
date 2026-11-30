export function surveyLabel(node: unknown, fallback: string) {
  if (!node || typeof node !== "object") return fallback;
  if ("title" in node && typeof node.title === "string") return node.title;
  if ("text" in node && typeof node.text === "string") return node.text;
  return "name" in node && typeof node.name === "string" ? node.name : fallback;
}

function childAt(node: unknown, segment: string): unknown {
  if (!Array.isArray(node))
    return node && typeof node === "object" && Object.hasOwn(node, segment)
      ? Reflect.get(node, segment)
      : undefined;
  const arg = segment.slice(segment.indexOf(":") + 1);
  if (segment.startsWith("index:")) return node[Number(arg)];
  if (segment.startsWith("name:"))
    return node.find((item) => item?.name === arg);
  if (!segment.startsWith("value:")) return undefined;
  const value: unknown = JSON.parse(arg);
  return node.find(
    (item) => (item && typeof item === "object" ? item.value : item) === value,
  );
}

export function surveyLocation(json: unknown, path: string) {
  const labels: string[] = [];
  let node = json;
  for (const token of path.split("/").slice(1)) {
    const segment = token.replaceAll("~1", "/").replaceAll("~0", "~");
    node = childAt(node, segment);
    if (!Array.isArray(node))
      labels.push(
        surveyLabel(node, segment.replace(/^(name|value|index):/, "")),
      );
  }
  return { labels, node };
}
