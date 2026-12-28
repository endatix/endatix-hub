import type { Route } from "next";
import { TextLink } from "@/components/common/text-link";
import {
  describeFormAccess,
  waitsForPublish,
  type FormShare,
} from "../form-access";

type FormAccessLineProps = FormShare & {
  /** Called when the line's link is followed, so a dialog around the line can close. */
  onNavigate?: () => void;
};

type Change = { href?: Route; label: string };

/** Says who can open the form, with a link to change it for someone who may edit the form. */
export function FormAccessLine({
  access,
  settingsHref,
  designerHref,
  onNavigate,
}: Readonly<FormAccessLineProps>) {
  if (!access) return null;
  const { icon: Icon, text } = describeFormAccess(access);
  const change: Change = waitsForPublish(access)
    ? { href: designerHref, label: "Publish it from the designer" }
    : { href: settingsHref, label: "Change who can open it" };
  return (
    <div className="flex items-start gap-2 text-sm">
      <Icon
        aria-hidden
        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
      />
      <p>
        {text}{" "}
        {change.href ? (
          <TextLink
            href={change.href}
            onClick={onNavigate}
            className="underline"
          >
            {change.label}
          </TextLink>
        ) : null}
      </p>
    </div>
  );
}
