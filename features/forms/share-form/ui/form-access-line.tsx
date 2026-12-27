import type { Route } from "next";
import { TextLink } from "@/components/common/text-link";
import {
  describeFormAccess,
  waitsForPublish,
  type FormAccess,
} from "../form-access";

type FormAccessLineProps = {
  access: FormAccess | null;
  /** Absent for someone who may not edit the form: the line is then text only. */
  settingsHref?: Route;
  /** Called when the link to the settings is followed, so a dialog around the line can close. */
  onNavigate?: () => void;
};

/** Says who can open the form, with a link to change it. */
export function FormAccessLine({
  access,
  settingsHref,
  onNavigate,
}: Readonly<FormAccessLineProps>) {
  if (!access) return null;
  const { icon: Icon, text } = describeFormAccess(access);
  const changeHref = waitsForPublish(access) ? undefined : settingsHref;
  return (
    <div className="flex items-start gap-2 text-sm">
      <Icon
        aria-hidden
        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
      />
      <p>
        {text}{" "}
        {changeHref ? (
          <TextLink
            href={changeHref}
            onClick={onNavigate}
            className="underline"
          >
            Change who can open it
          </TextLink>
        ) : null}
      </p>
    </div>
  );
}
