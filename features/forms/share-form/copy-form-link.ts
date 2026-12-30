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
        "Select the link in the form's Share panel and copy it by hand.",
    });
    return false;
  }

  confirmCopy(access);
  return true;
}

/** Says at once that the link was copied, and again when a read of the access adds who can open the form. */
function confirmCopy(access: FormAccessKnown): void {
  const say = (known: FormAccess | null) =>
    toast.success({ title: linkCopiedMessage(known) });
  if (typeof access !== "function") {
    say(access);
    return;
  }

  const first = say(null);
  void access().then((known) => {
    // A new toast, not an update: an updated toast keeps the countdown it already had.
    if (linkCopiedMessage(known) === linkCopiedMessage(null)) return;
    toast.dismiss(first);
    say(known);
  });
}
