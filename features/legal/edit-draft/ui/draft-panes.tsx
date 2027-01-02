import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { LegalDocumentKind } from "@/lib/endatix-api/legal/types";
import { LEGAL_DOCUMENT_NAMES } from "../../shared/legal-document-kind";
import { LegalMarkdown } from "../../ui/legal-markdown";

/** The API's longest document. */
const MARKDOWN_MAX_LENGTH = 262_144;

interface MarkdownInputProps {
  kind: LegalDocumentKind;
  text: string;
  onChange: (text: string) => void;
}

export function MarkdownInput({
  kind,
  text,
  onChange,
}: Readonly<MarkdownInputProps>) {
  const inputId = `${kind}-draft`;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor={inputId}>Markdown · saves as you type</Label>
      <Textarea
        id={inputId}
        value={text}
        maxLength={MARKDOWN_MAX_LENGTH}
        placeholder={`Write the ${LEGAL_DOCUMENT_NAMES[kind]} in Markdown.`}
        className="min-h-[28rem] flex-1 font-mono text-sm"
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

export function DraftPreview({
  title,
  text,
}: Readonly<{ title: string; text: string }>) {
  return (
    <section aria-label="Preview" className="flex min-w-0 flex-col gap-2">
      <p className="text-sm font-medium">
        Preview · as the public page shows it
      </p>
      <div className="min-h-[28rem] flex-1 space-y-4 rounded-md border bg-card p-6">
        <h2 className="text-2xl font-semibold">{title}</h2>
        <LegalMarkdown text={text} />
      </div>
    </section>
  );
}
