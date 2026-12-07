/** Shown over the Creator while the JSON Editor tab waits for Monaco. Clicks pass through, so another tab can still be chosen. */
export function JsonTabLoading({ visible }: Readonly<{ visible: boolean }>) {
  if (!visible) return null;
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-background/60">
      <div role="status" className="flex flex-col items-center gap-4">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        <p className="text-muted-foreground">Loading the JSON editor...</p>
      </div>
    </div>
  );
}
