import { writeToClipboard } from "@/components/copy-to-clipboard";
import { toast } from "@/components/ui/toast";
import { linkCopiedMessage, type FormAccess } from "./form-access";
import { getShareUrl } from "./share-links";

/** What the page knows about who can open the form, or a read of it, which never rejects, where that goes out of date. */
export type FormAccessKnown =
  | FormAccess
  | null
  | (() => Promise<FormAccess | null>);

/** Copies the form's share link and says who can open it; returns whether it was copied. */
export async function copyFormLink(
  formId: string,
  access: FormAccessKnown,
): Promise<boolean> {
  if (!(await writeToClipboard(getShareUrl(formId)))) {
    toast.error({
      title: "Couldn't copy the link",
      description:
        "Open Share on the form's page, then select the link and copy it by hand.",
    });
    return false;
  }

  // One toast a form, so a second click or a late answer changes it instead of adding another.
  const say = (known: FormAccess | null) =>
    toast.success({
      id: `copy-form-link-${formId}`,
      title: linkCopiedMessage(known),
    });
  if (typeof access === "function") {
    say(null);
    void access().then((known) => known && say(known));
  } else {
    say(access);
  }
  return true;
}
