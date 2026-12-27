import { Badge } from "@/components/ui/badge";
import type { ChangeRow, DraftChanges } from "../draft-changes";

const KINDS = {
  added: { label: "Added", variant: "success" },
  removed: { label: "Removed", variant: "destructive" },
  changed: { label: "Changed", variant: "info" },
  moved: { label: "Moved", variant: "secondary" },
} as const;

function Texts({
  before,
  after,
}: Readonly<Pick<ChangeRow, "before" | "after">>) {
  if (before === undefined && after === undefined) return null;
  return (
    <span className="block text-muted-foreground">
      {before !== undefined && <del>{before || "(empty)"}</del>}
      {before !== undefined && after !== undefined && " → "}
      {after !== undefined && (
        <ins className="text-foreground no-underline">{after || "(empty)"}</ins>
      )}
    </span>
  );
}

function Row({
  row: { kind, subject, property, ...texts },
}: Readonly<{ row: ChangeRow }>) {
  const { label, variant } = KINDS[kind];
  return (
    <li className="grid grid-cols-[5rem_minmax(0,1fr)] items-baseline gap-2">
      <Badge variant={variant}>{label}</Badge>
      <span className="wrap-anywhere">
        {subject && <span className="font-medium">{subject}</span>}{" "}
        {property && <span className="text-muted-foreground">{property}</span>}
        <Texts {...texts} />
      </span>
    </li>
  );
}

/** The changes by page, in the order of the survey. */
export function ChangeList({ pages }: Readonly<Pick<DraftChanges, "pages">>) {
  return pages.map(({ key, title, rows }) => (
    <section key={key} className="flex flex-col gap-2">
      <h4 className="font-semibold wrap-anywhere">{title}</h4>
      <ul className="flex flex-col gap-2">
        {rows.map((row, index) => (
          // The list is read once and never reordered, and two changes can read the same.
          <Row key={index} row={row} />
        ))}
      </ul>
    </section>
  ));
}
