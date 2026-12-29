import { Badge } from "@/components/ui/badge";

/** Outlined, not a status tone: leaving edits unpublished for weeks is normal. */
export function UnpublishedChangesBadge({
  className,
}: Readonly<{ className?: string }>) {
  return (
    <Badge variant="outline" className={className}>
      Unpublished changes
    </Badge>
  );
}
