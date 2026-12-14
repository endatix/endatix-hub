import { TelemetryLogger } from "@/features/telemetry";

/** Monaco failed to load: the JSON tab falls back to Creator's textarea. */
export function logMonacoLoadFailure(error: unknown) {
  TelemetryLogger.error("Failed to load the JSON editor; the JSON tab uses plain text", error);
}

/** The JSON tab was built from a model the Hub does not track, so Save cannot see its edits. */
export function logJsonEditsNotTracked() {
  TelemetryLogger.error(
    "JSON tab edits are not tracked",
    new Error("The JSON tab was built without the Hub's JSON editor"),
  );
}
