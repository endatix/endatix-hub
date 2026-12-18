import { structuredPatch, type StructuredPatchHunk } from "diff";

type Texts = Readonly<{
  before: string;
  after: string;
  beforeLabel: string;
  afterLabel: string;
}>;

type DiffOptions = Readonly<{
  context: number;
  timeout: number;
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
  /** Last guard: milliseconds before the diff gives up and shows both texts. */
  timeout?: number;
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
        "border-l-2 border-destructive bg-destructive/10 pl-2.5 text-foreground dark:bg-destructive/25",
      label: "removed: ",
    },
  ],
  ["\\", { style: "text-muted-foreground", label: "" }],
]);

const isNoNewlineMarker = (line: string) => line.startsWith("\\");

function DiffLine({ line }: Readonly<{ line: string }>) {
  const marker = lineMarkers.get(line[0]);
  return (
    <span className={`block w-fit min-w-full px-3 ${marker?.style ?? ""}`}>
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

const lineCount = (text: string) => text.split("\n").length;

const endsWithNewline = (text: string) => /\r?\n$/.test(text);

const withoutNoNewlineMarkers = (hunk: StructuredPatchHunk) => ({
  ...hunk,
  lines: hunk.lines.filter((line) => !isNoNewlineMarker(line)),
});

// The "\ No newline at end of file" marker is kept only when it is the change.
function linePatch(before: string, after: string, options: DiffOptions) {
  const { context, timeout, maxLines } = options;
  if (Math.max(lineCount(before), lineCount(after)) > maxLines) return;
  const diffOptions = { context, timeout, stripTrailingCr: true };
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
 * around each change. A text over `maxLines` shows both texts, so server and client
 * render the same; `timeout` only guards against a slow diff under that cap.
 */
export function TextDiff(props: TextDiffProps) {
  const { before, after, beforeLabel = "Before", afterLabel = "After" } = props;
  const options = {
    context: props.context ?? 3,
    timeout: props.timeout ?? 300,
    maxLines: props.maxLines ?? 5000,
  };
  return (
    <section
      aria-label={props["aria-label"] ?? "Changes"}
      tabIndex={0}
      className="max-h-[300px] overflow-auto rounded-lg border bg-card py-2 font-mono text-xs leading-relaxed whitespace-pre"
    >
      <DiffBody
        texts={{ before, after, beforeLabel, afterLabel }}
        options={options}
      />
    </section>
  );
}
