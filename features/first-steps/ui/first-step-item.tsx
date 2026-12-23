"use client";

import { Circle, CircleCheck } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useSidebar } from "@/components/ui/sidebar";
import { requestCreateFormSheet } from "@/features/forms/use-cases/create-form/open-sheet";
import type { FirstStep } from "@/features/hub-guide";
import { formRoutes } from "@/lib/routes/form-routes";

const FORMS = "/forms" as Route;

const TITLES: Record<FirstStep["step"], string> = {
  CreateForm: "Create a form",
  PublishForm: "Publish your form",
  AddResponse: "Add a sample response",
  InviteTeammate: "Invite a teammate",
};

export function FirstStepItem({ step, done, formId }: Readonly<FirstStep>) {
  const title = TITLES[step];
  const Icon = done ? CircleCheck : Circle;
  return (
    <li className="flex items-start gap-2 text-sm">
      <Icon
        aria-hidden="true"
        className={
          done
            ? "mt-0.5 size-4 shrink-0 text-primary"
            : "mt-0.5 size-4 shrink-0 text-muted-foreground"
        }
      />
      <div className="min-w-0">
        {done ? (
          <span className="text-muted-foreground">
            {title}
            <span className="sr-only">, done</span>
          </span>
        ) : (
          <StepToDo step={step} title={title} formId={formId} />
        )}
      </div>
    </li>
  );
}

function StepToDo({
  step,
  title,
  formId,
}: Readonly<{ step: FirstStep["step"]; title: string; formId?: string }>) {
  switch (step) {
    case "CreateForm":
      return <CreateFormStep title={title} />;
    case "PublishForm":
      return (
        <>
          <StepLink href={FORMS}>{title}</StepLink>
          <Note>Open the form, then choose Publish.</Note>
        </>
      );
    case "AddResponse":
      if (formId)
        return (
          <StepLink href={formRoutes.submissions(formId)}>{title}</StepLink>
        );
      return (
        <>
          <span className="text-muted-foreground">{title}</span>
          <Note>You need a published form that is switched on.</Note>
        </>
      );
    case "InviteTeammate":
      return (
        <StepLink href={"/settings/organization/users" as Route}>
          {title}
        </StepLink>
      );
  }
}

const LINK =
  "cursor-pointer rounded-sm text-left font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-focus-ring";

function CreateFormStep({ title }: Readonly<{ title: string }>) {
  const { setOpenMobile } = useSidebar();
  const router = useRouter();
  return (
    <button
      type="button"
      className={LINK}
      onClick={() => {
        // On a phone the menu is itself an overlay, and overlays do not stack.
        setOpenMobile(false);
        if (!requestCreateFormSheet()) router.push(FORMS);
      }}
    >
      {title}
    </button>
  );
}

function StepLink({
  href,
  children,
}: Readonly<{ href: Route; children: ReactNode }>) {
  const { setOpenMobile } = useSidebar();
  return (
    <Link href={href} className={LINK} onClick={() => setOpenMobile(false)}>
      {children}
    </Link>
  );
}

const Note = ({ children }: Readonly<{ children: ReactNode }>) => (
  <p className="text-xs text-muted-foreground">{children}</p>
);
