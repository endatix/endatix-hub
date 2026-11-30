import { createContext, useState, type ComponentType, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export interface DiagnosticRow {
  label: string;
  detail?: string;
  status: string;
  variant: "success" | "warning" | "secondary" | "info" | "outline" | "destructive";
  kind?: "Setting" | "Publish check";
  findings?: ReactNode;
}

export const DraftDiagnostics = createContext<ComponentType<{rows: DiagnosticRow[]}> | null>(null);

export function clientCheck(label: string, detail: string, needsReview: boolean): DiagnosticRow {
  return {label, detail, status:needsReview ? "Needs review" : "Checked", variant:needsReview ? "warning" : "success"};
}

function StatusRow({row}: Readonly<{row: DiagnosticRow}>) {
  return <div className="flex flex-wrap items-center justify-between gap-2 py-2">
    <dt className="font-medium">{row.label} {row.kind && <Badge variant="outline">{row.kind}</Badge>}</dt>
    <dd className="flex flex-wrap items-center gap-2 text-muted-foreground">
      {row.detail}<Badge variant={row.variant}>{row.status}</Badge>
    </dd>
    {row.findings && <dd className="basis-full">{row.findings}</dd>}
  </div>;
}

export function AllChecks({rows}: Readonly<{rows: DiagnosticRow[]}>) {
  const [open, setOpen] = useState(true);
  return <section className="rounded-lg border bg-card p-4">
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 text-left">
      <ChevronRight className={`size-4 ${open ? "rotate-90" : ""}`} aria-hidden="true" />
      <strong>All checks and settings</strong>
    </button>
    {open && <dl className="mt-3 divide-y text-sm">{rows.map(row => <StatusRow row={row} key={row.label}/>)}</dl>}
  </section>;
}
