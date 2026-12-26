import type { Route } from "next";
import { Globe, Lock, Power, type LucideIcon } from "lucide-react";
import type { Form } from "@/types";

/** The two settings that decide who can open a form. */
export type FormAccess = Pick<Form, "isPublic" | "isEnabled">;

/** What sharing a form needs to know about it. */
export type FormShare = {
  /** `null` when the form failed to load: nothing is said about who can open it. */
  access: FormAccess | null;
  /** Absent for someone who may not edit the form. */
  settingsHref?: Route;
};

type FormAccessDescription = {
  icon: LucideIcon;
  text: string;
  /** Added to "Link copied" when the link does not open for everyone. */
  copiedNote?: string;
};

const OFF: FormAccessDescription = {
  icon: Power,
  text: "This form is off, so no one can open it.",
  copiedNote: "This form is off",
};
const PUBLIC: FormAccessDescription = {
  icon: Globe,
  text: "Anyone with the link can open this form.",
};
const PRIVATE: FormAccessDescription = {
  icon: Lock,
  text: "Only people in your organization can open this form, after they sign in.",
  copiedNote: "Only people in your organization can open it",
};

/** Off wins: a public form that is off opens for no one. */
export function describeFormAccess(access: FormAccess): FormAccessDescription {
  if (!access.isEnabled) return OFF;
  return access.isPublic ? PUBLIC : PRIVATE;
}

export function linkCopiedMessage(access: FormAccess | null): string {
  const note = access && describeFormAccess(access).copiedNote;
  return note ? `Link copied. ${note}` : "Link copied";
}
