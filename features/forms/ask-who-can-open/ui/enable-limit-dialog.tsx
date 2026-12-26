import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type EnableLimitDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
};

/** Asks before "one response per person" is turned on, which cannot be undone. */
export function EnableLimitDialog({
  open,
  onOpenChange,
  onConfirm,
}: Readonly<EnableLimitDialogProps>) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            Enable &quot;one response per person&quot;?
          </AlertDialogTitle>
          <AlertDialogDescription>
            After you turn this on, each signed-in person can submit this form
            only once.{" "}
            <strong>
              To protect the integrity of collected responses, this setting is
              permanent.
            </strong>{" "}
            <strong>
              You will also not be able to make the form public later.
            </strong>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={(event) => {
              // The second click of a double click on Continue is no yes, and must not close this either.
              if (event.detail > 1) event.preventDefault();
              else onConfirm();
            }}
          >
            Enable permanently
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
