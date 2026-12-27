import type { Route } from "next";
import {
  CircleDashed,
  Globe,
  Lock,
  Power,
  type LucideIcon,
} from "lucide-react";
import { isNeverPublished } from "@/lib/forms/is-never-published";
import type { Form } from "@/types";

/** What decides who can open a form: two settings, and whether it was ever published. */
export type FormAccess = Pick<Form, "isPublic" | "isEnabled" | "publishedAt">;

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

const CLOSED: FormAccessDescription = {
  icon: Power,
  text: "This form is closed, so no one can open it.",
  copiedNote: "This form is closed",
};
const NOT_PUBLISHED: FormAccessDescription = {
  icon: CircleDashed,
  text: "This form is not published yet, so no one can open it. Publish it from the designer.",
  copiedNote: "This form is not published yet",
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

/** The first publish is missing: no setting opens the form. */
export const waitsForPublish = (access: FormAccess): boolean =>
  isNeverPublished(access);

/** Closed wins over public: a closed form opens for no one. */
export function describeFormAccess(access: FormAccess): FormAccessDescription {
  if (waitsForPublish(access)) return NOT_PUBLISHED;
  if (!access.isEnabled) return CLOSED;
  return access.isPublic ? PUBLIC : PRIVATE;
}

export function linkCopiedMessage(access: FormAccess | null): string {
  const note = access && describeFormAccess(access).copiedNote;
  return note ? `Link copied. ${note}` : "Link copied";
}
