import { History } from "lucide-react";
import { StatCard } from "@/components/common/stat-card";
import {
  formatCalendarDate,
  formatRelativeOrCompactDateTime,
} from "@/lib/date-utils";
import { isNeverPublished } from "@/lib/forms/is-never-published";
import { formRoutes } from "@/lib/routes/form-routes";
import type { Form } from "@/types";
import { UnpublishedChangesBadge } from "../../ui/unpublished-changes-badge";
import {
  formStatusDetail,
  formStatusOf,
  hasWaitingEdits,
} from "../form-status";

/** Who published the live version and when. Releases before 0.9.6 recorded no publisher, so their date claims no publish. */
function publishedDetail(form: Form): string {
  if (form.publishedBy === null)
    return `Live since ${formatCalendarDate(form.publishedAt)}`;
  const when = formatRelativeOrCompactDateTime(form.publishedAt, new Date());
  const by = form.publishedByName ? ` by ${form.publishedByName}` : "";
  return `Published ${when}${by}`;
}

function VersionValue({ form }: Readonly<{ form: Form }>) {
  if (isNeverPublished(form))
    return <span className="text-base">Not published yet</span>;
  return (
    <span className="flex flex-wrap items-center gap-2">
      {form.activeNumber ? `v${form.activeNumber}` : "Published"}
      {hasWaitingEdits(form) && (
        <UnpublishedChangesBadge className="font-normal tracking-normal" />
      )}
    </span>
  );
}

const versionDetail = (form: Form, mayPublish: boolean): string =>
  isNeverPublished(form)
    ? formStatusDetail(formStatusOf(form), mayPublish)
    : publishedDetail(form);

type VersionCardProps = {
  form: Form;
  mayPublish: boolean;
  pending: boolean;
};

/** The live version; the whole card opens the designer, where Publish and the list of changes are. */
export function VersionCard({
  form,
  mayPublish,
  pending,
}: Readonly<VersionCardProps>) {
  return (
    <StatCard
      pending={pending}
      icon={History}
      label="Version"
      value={<VersionValue form={form} />}
      detail={
        <>
          {versionDetail(form, mayPublish)}
          <span className="sr-only">. Open designer</span>
        </>
      }
      href={formRoutes.design(form.id)}
    />
  );
}
