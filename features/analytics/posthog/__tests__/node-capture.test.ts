import { CaptureError } from "posthog-node";
import { expect, it } from "vitest";
import { CAPTURE_PATH, recordCapture } from "@/test/stubs/posthog-capture";
import { getPostHog, trackEvent, trackException } from "../server/node-client";

it("delivers the server event and exception to the configured capture proxy", async () => {
  // Arrange
  const capture = await recordCapture();

  // Act
  await trackEvent("sample_event", { formId: "sample" });
  await trackException(new Error("Sample failure"), { formId: "sample" });
  await capture.client.flush();

  // Assert
  expect(capture.onError).not.toHaveBeenCalled();
  expect(capture.events()).toMatchObject([
    {
      event: "sample_event",
      distinct_id: "server",
      properties: { formId: "sample" },
    },
    {
      event: "$exception",
      distinct_id: "server",
      properties: {
        formId: "sample",
        $exception_list: [{ type: "Error", value: "Sample failure" }],
      },
    },
  ]);
});

it("reports the event as undelivered when a proxy returns its own 200", async () => {
  // Arrange
  const capture = await recordCapture('{"ok":true}');

  // Act
  await trackEvent("sample_event");
  await capture.client.flush();

  // Assert
  expect(capture.requests).toHaveLength(1);
  const error = capture.onError.mock.calls[0]?.[0];
  expect(error).toBeInstanceOf(CaptureError);
  expect(error).toMatchObject({
    endpoint: CAPTURE_PATH,
    retryExhausted: [expect.any(String)],
  });
});

// Built from parts so the test source (quoted in stack frames) never holds the value.
const PATH_VALUE = ["path", "value", "x1"].join("-");
const QUERY_VALUE = ["query", "value", "x1"].join("-");

it("masks credential path segments in the server event and exception", async () => {
  // Arrange
  const capture = await recordCapture();
  const apiError = {
    success: false,
    error: {
      type: "NetworkError",
      message: `Failed to reach https://api.example.com/api/forms/f1/submissions/by-access-token/${PATH_VALUE}`,
      details: {
        endpoint: `/forms/f1/submissions/by-access-token/${PATH_VALUE}`,
        method: "GET",
      },
    },
  };

  // Act
  await trackEvent("sample_event", {
    path: `/share/f1/a/${PATH_VALUE}`,
    url: `https://hub.example.com/share/f1?token=${QUERY_VALUE}`,
  });
  await trackException(
    new Error(`GET /forms/f1/submissions/by-token/${PATH_VALUE} failed`),
    {
      endpoint: `/forms/f1/audience/links/${PATH_VALUE}/redeem`,
    },
  );
  getPostHog()?.captureException(apiError.error, {
    properties: { formId: "f1" },
  });
  await capture.client.flush();

  // Assert
  const sent = JSON.stringify(capture.events());
  expect(sent).not.toContain(PATH_VALUE);
  expect(sent).not.toContain(QUERY_VALUE);
  expect(sent).toContain("/share/f1/a/[REDACTED]");
});

it("emits URL values and repeated references masked", async () => {
  // Arrange
  const capture = await recordCapture();
  const shared = { path: `/share/f1/a/${PATH_VALUE}` };

  // Act
  await trackEvent("sample_event", {
    items: [
      new URL(`https://hub.example.com/share/f1/a/${PATH_VALUE}?tab=1`),
      shared,
      shared,
    ],
  });
  await capture.client.flush();

  // Assert
  const [event] = capture.events() as Array<{
    properties: { items: unknown[] };
  }>;
  expect(event.properties.items).toEqual([
    "https://hub.example.com/share/f1/a/[REDACTED]?tab=1",
    { path: "/share/f1/a/[REDACTED]" },
    { path: "/share/f1/a/[REDACTED]" },
  ]);
  expect(JSON.stringify(capture.events())).not.toContain(PATH_VALUE);
});
