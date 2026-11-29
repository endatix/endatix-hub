import { Layers } from "lucide-react";
import { Suspense, use } from "react";
import Link from "next/link";
import { StatCard } from "@/components/common/stat-card";
import { formatCompactDateTime } from "@/lib/date-utils";
import { formRoutes } from "@/lib/routes/form-routes";
import type { Form } from "@/types";

export interface VersionDetails {
  canEdit: boolean;
  comparison?: Promise<number | undefined>;
}

function publicationLabel(form: Form) {
  if (form.activeNumber === undefined) return "Version unavailable";
  if (form.activeNumber === null) return "Not published yet";
  return `Live · v${form.activeNumber}`;
}

function publicationCredit(form: Form) {
  if (form.activeNumber == null) return null;
  const date = formatCompactDateTime(form.publishedAt, "");
  const publisher = form.publishedBy ? `by user ${form.publishedBy}` : "";
  if (!date && !publisher) return "Publication details unavailable";
  return ["Published", date, publisher].filter(Boolean).join(" ");
}

function unpublishedLabel(count?: number) {
  if (count === undefined) return "Unpublished changes";
  return `${count} unpublished ${count === 1 ? "change" : "changes"}`;
}

type VersionCardProps = Readonly<{ form: Form; version: VersionDetails }>;

function ChangesFooter({ form, version, count }: VersionCardProps & {count?: number}) {
  if (!form.hasUnpublishedChanges || count === 0) return null;
  return (
    <div className="flex flex-wrap items-baseline gap-x-2">
      <span>{unpublishedLabel(count)}</span>
      {version.canEdit && (
        <Link
          className="text-primary underline underline-offset-2"
          href={formRoutes.design(form.id)}
        >
          Open designer
        </Link>
      )}
    </div>
  );
}

function ComparedFooter(props: VersionCardProps & {comparison: Promise<number | undefined>}) {
  return <ChangesFooter {...props} count={use(props.comparison)} />;
}

export function FormVersionCard({ form, version }: VersionCardProps) {
  const credit = publicationCredit(form);
  const footer = <ChangesFooter form={form} version={version} />;
  const detail = (
    <div className="space-y-2 break-words">
      {credit && <p>{credit}</p>}
      {version.comparison ? <Suspense fallback={footer}>
        <ComparedFooter form={form} version={version} comparison={version.comparison} />
      </Suspense> : footer}
    </div>
  );
  return (
    <StatCard
      icon={Layers}
      label="Version"
      value={publicationLabel(form)}
      detail={detail}
    />
  );
}
