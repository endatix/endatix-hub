"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarCheck,
  FilePlus2,
  Mail,
  Star,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { Spinner } from "@/components/loaders/spinner";
import { cn } from "@/lib/utils";
import type { Result } from "@/lib/result";
import {
  createBlankFormAction,
  createFormFromStarterAction,
} from "../create-starter-form.action";
import { openCreatedForm } from "../open-created-form.client";
import {
  STARTER_TEMPLATES,
  type StarterTemplateId,
} from "../starter-templates";

const STARTER_ICONS: Record<StarterTemplateId, LucideIcon> = {
  "customer-feedback": Star,
  "event-registration": CalendarCheck,
  "contact-request": Mail,
  "employee-survey": UsersRound,
};

const BLANK = "blank";

interface FirstFormScreenProps {
  /** Missing when the API does not return it yet. */
  organizationName?: string;
}

/** What `/forms` shows an organization without forms: four starters and a blank form. */
export function FirstFormScreen({
  organizationName,
}: Readonly<FirstFormScreenProps>) {
  const router = useRouter();
  const headingId = useId();
  // Stays set after a success, so nothing can be clicked again while the designer loads.
  const [creatingId, setCreatingId] = useState<string>();

  async function create(id: string, creating: () => Promise<Result<string>>) {
    if (creatingId !== undefined) return;
    setCreatingId(id);
    if (!(await openCreatedForm(creating(), router))) {
      setCreatingId(undefined);
    }
  }

  return (
    <section
      aria-labelledby={headingId}
      className="mx-auto flex w-full max-w-3xl flex-col gap-6 py-6 md:py-10"
    >
      <div className="flex flex-col gap-2 text-center text-balance">
        <h2
          id={headingId}
          className="text-2xl font-semibold tracking-tight wrap-anywhere"
        >
          {organizationName
            ? `Create the first form for ${organizationName}`
            : "Create your first form"}
        </h2>
        <p className="text-sm text-muted-foreground">
          Start from a template or a blank form. You can change everything in
          the designer.
        </p>
      </div>
      <p className="sr-only" aria-live="polite">
        {creatingId === undefined ? "" : "Creating the form…"}
      </p>
      <div className="grid-card-list gap-4 [--grid-card-min:280px]">
        {STARTER_TEMPLATES.map(({ id, name, description }) => (
          <StartCard
            key={id}
            icon={STARTER_ICONS[id]}
            name={name}
            description={description}
            creating={creatingId === id}
            disabled={creatingId !== undefined}
            onClick={() =>
              create(id, () => createFormFromStarterAction({ starterId: id }))
            }
          />
        ))}
        <StartCard
          className="col-span-full"
          icon={FilePlus2}
          name="Blank form"
          description="Add your own questions in the designer."
          creating={creatingId === BLANK}
          disabled={creatingId !== undefined}
          onClick={() => create(BLANK, createBlankFormAction)}
        />
      </div>
    </section>
  );
}

interface StartCardProps {
  icon: LucideIcon;
  name: string;
  description: string;
  creating: boolean;
  disabled: boolean;
  onClick: () => void;
  className?: string;
}

function StartCard({
  icon: Icon,
  name,
  description,
  creating,
  disabled,
  onClick,
  className,
}: Readonly<StartCardProps>) {
  return (
    <button
      type="button"
      onClick={onClick}
      // Not `disabled`, which would drop the focus of the clicked card.
      aria-disabled={disabled}
      className={cn(
        "flex h-full cursor-pointer items-start gap-3 rounded-xl border bg-card p-5 text-left text-card-foreground shadow-sm transition-colors hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-focus-ring focus-visible:outline-none aria-disabled:cursor-default aria-disabled:hover:bg-card",
        disabled && !creating && "opacity-50",
        className,
      )}
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        {creating ? (
          <Spinner className="size-4" />
        ) : (
          <Icon className="size-4" aria-hidden="true" />
        )}
      </span>
      <span className="flex flex-col gap-1">
        <span className="font-medium">{name}</span>
        <span className="text-sm text-muted-foreground">
          {creating ? "Creating…" : description}
        </span>
      </span>
    </button>
  );
}
