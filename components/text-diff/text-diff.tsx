import { structuredPatch, type StructuredPatchHunk } from "diff";
import { TEXT_DIFF_FRAME, TextHunks } from "./text-hunks";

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
  /** Milliseconds to look for a diff; only where one side renders. */
  timeout?: number;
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

const isNoNewlineMarker = (line: string) => line.startsWith("\\");

const endsWithNewline = (text: string) => /\r?\n$/.test(text);

const withoutNoNewlineMarkers = (hunk: StructuredPatchHunk) => ({
  ...hunk,
  lines: hunk.lines.filter((line) => !isNoNewlineMarker(line)),
});

// The "\ No newline at end of file" marker is kept only when it is the change.
export function linePatch(before: string, after: string, options: DiffOptions) {
  const { context, maxEditLength, maxLines, timeout } = options;
  if (isOverLines(before, maxLines) || isOverLines(after, maxLines)) return;
  const diffOptions = {
    context,
    maxEditLength,
    stripTrailingCr: true,
    ...(timeout && { timeout }),
  };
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
  return <TextHunks hunks={patch.hunks} />;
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
      className={TEXT_DIFF_FRAME}
    >
      <DiffBody
        texts={{ before, after, beforeLabel, afterLabel }}
        options={options}
      />
    </section>
  );
}
