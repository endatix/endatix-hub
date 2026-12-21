import { EffectiveDate } from "./effective-date";

interface LegalDocumentHeaderProps {
  title: string;
  number: number;
  effectiveAt: string;
  children?: React.ReactNode;
}

export function LegalDocumentHeader({
  title,
  number,
  effectiveAt,
  children,
}: Readonly<LegalDocumentHeaderProps>) {
  return (
    <header className="grid gap-2">
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="text-muted-foreground">
        Version {number} · Takes effect on <EffectiveDate value={effectiveAt} />
      </p>
      {children}
    </header>
  );
}
