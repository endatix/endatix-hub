import type { Result } from "@/lib/result";

export type EndpointFields = {
  url: string;
  description: string;
  events: string[];
};

export type EndpointRow = EndpointFields & {
  id: string;
  enabled: boolean;
  secretHint?: string;
};

export type EndpointChange =
  | ({ kind: "create" } & EndpointFields)
  | ({ kind: "edit"; id: string } & EndpointFields)
  | { kind: "rotate" | "disable" | "enable" | "delete"; id: string };

export type EndpointDialog =
  | { kind: "create" }
  | { kind: Exclude<EndpointChange["kind"], "create">; endpoint: EndpointRow };

export type SubmitChange = (
  change: EndpointChange,
) => Promise<Result<string | null>>;
