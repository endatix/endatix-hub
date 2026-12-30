import { copyValueToClipboard } from "@/components/copy-to-clipboard";
import { toast } from "@/components/ui/toast";
import { linkCopiedMessage, type FormAccess } from "./form-access";
import { getShareUrl } from "./share-links";

/** What the page knows about who can open the form, or a way to read it where that goes out of date. */
export type FormAccessKnown =
  | FormAccess
  | null
  | (() => Promise<FormAccess | null>);

/** Copies the form's share link and says who can open it; returns whether it was copied. */
export async function copyFormLink(
  formId: string,
  access: FormAccessKnown,
): Promise<boolean> {
  const copied = await copyValueToClipboard(
    getShareUrl(formId),
    typeof access === "function"
      ? () => access().then(linkCopiedMessage)
      : linkCopiedMessage(access),
  );
  if (!copied) {
    toast.error({
      title: "Couldn't copy the link",
      description: "In Share, select the link and copy it by hand.",
    });
  }
  return copied;
}
