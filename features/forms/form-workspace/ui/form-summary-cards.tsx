import type { Route } from "next";
import { Clock, Globe, List, Lock, Power } from "lucide-react";
import { StatCard } from "@/components/common/stat-card";
import { StatusBadge } from "@/components/common/status-badge";
import { cn } from "@/lib/utils";
import type { Form } from "@/types";
import { formatRelativeOrCompactDateTime } from "@/lib/date-utils";
import { formRoutes } from "@/lib/routes/form-routes";
import { formStatusOf } from "../form-status";

function submissionsCard(form: Form, pending: boolean) {
  const count = form.submissionsCount ?? 0;
  return (
    <StatCard
      pending={pending}
      icon={List}
      label="Submissions"
      value={count.toLocaleString()}
      detail={count === 0 ? "No submissions yet" : "Received so far"}
      href={`/forms/${form.id}/submissions` as Route}
    />
  );
}

function statusCard(form: Form, settings: Route, pending: boolean) {
  const status = formStatusOf(form);
  const designer = formRoutes.designer(form.id);
  return (
    <StatCard
      pending={pending}
      icon={Power}
      label="Status"
      value={<StatusBadge tone={status.tone} label={status.label} />}
      detail={status.detail}
      href={status.state === "notPublished" ? designer : settings}
    />
  );
}

const VISIBILITY = Object.freeze({
  public: {
    icon: Globe,
    label: "Public",
    detail: {
      open: "Anyone with the link can respond",
      closed: "Anyone with the link, once open",
      notPublished: "Anyone with the link, once published",
    },
  },
  private: {
    icon: Lock,
    label: "Private",
    detail: {
      open: "Only respondents you give access",
      closed: "Only respondents you give access, once open",
      notPublished: "Only respondents you give access, once published",
    },
  },
});

function visibilityCard(form: Form, settings: Route, pending: boolean) {
  const v = form.isPublic ? VISIBILITY.public : VISIBILITY.private;
  const tone = form.isPublic ? "on" : "off";
  return (
    <StatCard
      pending={pending}
      icon={v.icon}
      label="Visibility"
      value={<StatusBadge tone={tone} label={v.label} />}
      detail={v.detail[formStatusOf(form).state]}
      href={settings}
    />
  );
}

function modifiedCard(form: Form, pending: boolean) {
  const now = new Date();
  return (
    <StatCard
      pending={pending}
      icon={Clock}
      label="Last changed"
      value={
        <span className="text-base">
          {formatRelativeOrCompactDateTime(form.modifiedAt, now)}
        </span>
      }
      detail={`Created ${formatRelativeOrCompactDateTime(form.createdAt, now)}`}
    />
  );
}

type FormSummaryCardsProps = {
  form: Form;
  /** The facts are being read again (a preview opened on a list row). */
  pending?: boolean;
  className?: string;
};

/**
 * The form's facts as cards: what came back, whether it is collecting, who can answer, and
 * when it last changed. Each card opens the page where it is explored or changed.
 */
export function FormSummaryCards({
  form,
  pending = false,
  className,
}: Readonly<FormSummaryCardsProps>) {
  const settings = formRoutes.settings(form.id);
  return (
    <div className={cn("grid-card-list [--grid-card-min:200px]", className)}>
      {submissionsCard(form, pending)}
      {statusCard(form, settings, pending)}
      {visibilityCard(form, settings, pending)}
      {modifiedCard(form, pending)}
    </div>
  );
}
