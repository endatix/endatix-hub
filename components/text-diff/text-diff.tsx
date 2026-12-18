import { structuredPatch, type StructuredPatchHunk } from "diff";

type Texts = Readonly<{
  before: string;
  after: string;
  beforeLabel: string;
  afterLabel: string;
}>;

type DiffOptions = Readonly<{
  context: number;
  maxEditLength: number;
  maxLines: number;
}>;

export type TextDiffProps = Readonly<{
  before: string;
  after: string;
  beforeLabel?: string;
  afterLabel?: string;
  "aria-label"?: string;
  /** Unchanged lines kept around each change. */
  context?: number;
  /** Longest text, in lines, that is diffed; a longer one shows both texts. */
  maxLines?: number;
  /** Most added plus removed lines the diff looks for before it shows both texts. */
  maxEditLength?: number;
}>;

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

const isNoNewlineMarker = (line: string) => line.startsWith("\\");

function DiffLine({ line }: Readonly<{ line: string }>) {
  const marker = lineMarkers.get(line[0]);
  return (
    <span className={`block px-3 ${marker?.style ?? ""}`}>
      {marker?.label && <span className="sr-only">{marker.label}</span>}
      {line}
    </span>
  );
}

function DiffHunk({ hunk }: Readonly<{ hunk: StructuredPatchHunk }>) {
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

function LabelledText({
  label,
  text,
}: Readonly<{ label: string; text: string }>) {
  return (
    <span className="block px-3 pb-2">
      <span className="block font-sans font-medium">{label}</span>
      {text}
    </span>
  );
}

function BothTexts({ texts }: Readonly<{ texts: Texts }>) {
  return (
    <>
      <LabelledText label={texts.beforeLabel} text={texts.before} />
      <LabelledText label={texts.afterLabel} text={texts.after} />
    </>
  );
}

// A trailing line break does not start another line.
function isOverLines(text: string, maxLines: number) {
  let lines = 1;
  let at = text.indexOf("\n");
  while (at !== -1 && at < text.length - 1) {
    lines += 1;
    if (lines > maxLines) return true;
    at = text.indexOf("\n", at + 1);
  }
  return false;
}

const endsWithNewline = (text: string) => /\r?\n$/.test(text);

const withoutNoNewlineMarkers = (hunk: StructuredPatchHunk) => ({
  ...hunk,
  lines: hunk.lines.filter((line) => !isNoNewlineMarker(line)),
});

// The "\ No newline at end of file" marker is kept only when it is the change.
function linePatch(before: string, after: string, options: DiffOptions) {
  const { context, maxEditLength, maxLines } = options;
  if (isOverLines(before, maxLines) || isOverLines(after, maxLines)) return;
  const diffOptions = { context, maxEditLength, stripTrailingCr: true };
  const patch = structuredPatch("", "", before, after, "", "", diffOptions);
  if (!patch || endsWithNewline(before) !== endsWithNewline(after)) {
    return patch;
  }
  return {
    ...patch,
    hunks: patch.hunks.map((hunk) => withoutNoNewlineMarkers(hunk)),
  };
}

function DiffBody(props: Readonly<{ texts: Texts; options: DiffOptions }>) {
  const { before, after } = props.texts;
  const patch = linePatch(before, after, props.options);
  if (!patch) return <BothTexts texts={props.texts} />;
  if (patch.hunks.length === 0) {
    return (
      <span className="block px-3 font-sans text-muted-foreground">
        No changes
      </span>
    );
  }
  return patch.hunks.map((hunk) => (
    <DiffHunk key={`${hunk.oldStart}:${hunk.newStart}`} hunk={hunk} />
  ));
}

/**
 * Shows two texts as a line diff. Unchanged stretches collapse to `context` lines
 * around each change. A text over `maxLines`, or a diff over `maxEditLength` added
 * plus removed lines, shows both texts instead. Both limits count lines, not time,
 * so the server and the client always render the same. Lines wrap; the caller owns
 * the height.
 */
export function TextDiff(props: TextDiffProps) {
  const { before, after, beforeLabel = "Before", afterLabel = "After" } = props;
  const options = {
    context: props.context ?? 3,
    maxEditLength: props.maxEditLength ?? 1000,
    maxLines: props.maxLines ?? 5000,
  };
  return (
    <section
      aria-label={props["aria-label"] ?? "Changes"}
      className="rounded-lg border bg-card py-2 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap"
    >
      <DiffBody
        texts={{ before, after, beforeLabel, afterLabel }}
        options={options}
      />
    </section>
  );
}
