import type { Result } from "@/lib/result";
import type { SecretReceipt } from "@/lib/endatix-api/webhook-endpoints/webhook-endpoints";

export type { SecretReceipt };

export type EndpointFields = {
  url: string;
  description: string;
  events: string[];
};

export type EndpointRow = EndpointFields & {
  id: string;
  version: string;
  enabled: boolean;
  secretHint?: string;
  configurationMessage?: string | null;
};

export type EndpointChange =
  | ({ kind: "create" } & EndpointFields)
  | ({ kind: "edit"; id: string; version: string } & EndpointFields)
  | { kind: "rotate" | "disable" | "enable" | "delete"; id: string; version: string };

export type EndpointDialog =
  | { kind: "create" }
  | { kind: "edit"; endpoint: EndpointRow }
  | { kind: "rotate" | "disable" | "enable" | "delete"; endpoint: EndpointRow };

export type SubmitChange = (
  change: EndpointChange,
) => Promise<Result<SecretReceipt | null>>;
