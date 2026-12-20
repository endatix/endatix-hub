import { applyEdits, format } from "jsonc-parser";
import { TextDiff } from "@/components/text-diff";
import type { DraftComparison } from "@/lib/endatix-api/forms/draft-types";

type JsonChangesProps = Readonly<{
  diff: Pick<DraftComparison, "publishedJson" | "draftJson">;
}>;

const formatting = { insertSpaces: true, tabSize: 2, eol: "\n" };

// Edits whitespace only, so number literals a JS number cannot hold stay as written.
function indentJson(json: string) {
  return applyEdits(json, format(json, undefined, formatting));
}

/** The live survey and the draft as indented JSON, line by line. No texts means no changes. */
export function JsonChanges({ diff }: JsonChangesProps) {
  return (
    <TextDiff
      before={indentJson(diff.publishedJson ?? "")}
      after={indentJson(diff.draftJson ?? "")}
      beforeLabel="Live"
      afterLabel="Draft"
      aria-label="JSON changes against the live version"
    />
  );
}
