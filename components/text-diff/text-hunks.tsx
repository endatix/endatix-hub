/** Consecutive lines of a line diff, each with its leading "+", "-" or space. */
export type TextHunk = Readonly<{
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  lines: readonly string[];
}>;

export const TEXT_DIFF_FRAME =
  "rounded-lg border bg-card py-2 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap";

const lineMarkers = new Map([
  [
    "+",
    {
      style:
        "border-l-2 border-success bg-success-background pl-2.5 text-foreground",
      label: "added: ",
    },
  ],
  [
    "-",
    {
      style:
        "border-l-2 border-destructive bg-destructive/10 pl-2.5 text-foreground dark:bg-destructive/35",
      label: "removed: ",
    },
  ],
  ["\\", { style: "text-muted-foreground", label: "" }],
]);

function DiffLine({ line }: Readonly<{ line: string }>) {
  const marker = lineMarkers.get(line[0]);
  return (
    <span className={`block px-3 ${marker?.style ?? ""}`}>
      {marker?.label && <span className="sr-only">{marker.label}</span>}
      {line}
    </span>
  );
}

function DiffHunk({ hunk }: Readonly<{ hunk: TextHunk }>) {
  const { oldStart, oldLines, newStart, newLines } = hunk;
  return (
    <span className="block" data-hunk>
      <span className="block px-3 text-muted-foreground">
        @@ -{oldStart},{oldLines} +{newStart},{newLines} @@
      </span>
      {hunk.lines.map((line, offset) => (
        <DiffLine key={`${oldStart}:${newStart}:${offset}`} line={line} />
      ))}
    </span>
  );
}

/** The changed lines of a diff that was made elsewhere, such as on the server. */
export function TextHunks({ hunks }: Readonly<{ hunks: readonly TextHunk[] }>) {
  return hunks.map((hunk) => (
    <DiffHunk key={`${hunk.oldStart}:${hunk.newStart}`} hunk={hunk} />
  ));
}
