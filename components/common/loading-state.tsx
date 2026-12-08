export interface LoadingStateProps {
  label: string;
  children?: React.ReactNode;
}

/**
 * A full-area wait: the spinning ring and the label it announces as a status. The caller
 * centers it in its area; `children` go under the label (a Cancel button).
 */
export function LoadingState({ label, children }: Readonly<LoadingStateProps>) {
  return (
    <div className="flex flex-col items-center gap-4">
      <div
        aria-hidden="true"
        className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent"
      />
      <output className="text-muted-foreground">{label}</output>
      {children}
    </div>
  );
}
