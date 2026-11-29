import { SpanKind, SpanStatusCode } from "@opentelemetry/api";
import {
  BasicTracerProvider,
  BatchSpanProcessor,
  InMemorySpanExporter,
} from "@opentelemetry/sdk-trace-base";
import { describe, expect, it } from "vitest";
import { FilteringSpanProcessor } from "../infrastructure/filtering-span-processor";

const formId = "9007199254740993";
const reviewId = "3aa8db09-8e1c-45d9-9b99-bc0938adc3cc";
const review = `/forms/${formId}/draft-reviews/${reviewId}`;
const hubTemplate = "/forms/[formId]/draft-reviews/[reviewId]";
const api = `/api/forms/${formId}/draft/reviews`;
const apiTemplate = "/api/forms/[formId]/draft/reviews";

describe("draft review spans at export", () => {
  it.each([
    [SpanKind.SERVER, `/hub${review}`, `/hub${hubTemplate}`],
    [SpanKind.CLIENT, api, apiTemplate],
    [SpanKind.CLIENT, `${api}/${reviewId}/confirm`, `${apiTemplate}/[reviewId]/confirm`],
  ] as const)("keeps route templates for kind %i and path %s", async (kind, path, template) => {
    const exported = new InMemorySpanExporter();
    const provider = new BasicTracerProvider({ spanProcessors: [
      new FilteringSpanProcessor(), new BatchSpanProcessor(exported),
    ] });
    try {
      const tracer = provider.getTracer("synthetic-hub");
      const url = `https://fixture.test${path}`;
      const span = tracer.startSpan(`GET ${path}`, { kind, attributes: {
        "http.request.method": "GET", "url.path": path, "url.full": url,
        "http.route": path, "http.target": path, "http.url": url,
        "next.span_name": `GET ${path}`, "next.route": path,
        "ai.operation.name": path, "http.request.header.referer": [url],
      } });
      span.addEvent("exception", { "exception.stacktrace": `failed at ${url}` });
      span.setStatus({ code: SpanStatusCode.ERROR, message: `failure at ${path}` });
      span.end();
      await provider.forceFlush();
      const [finished] = exported.getFinishedSpans();
      expect(finished.name).toBe(`GET ${template}`);
      expect(finished.attributes["url.path"]).toBe(template);
      expect(finished.attributes["http.route"]).toBe(template);
      expect(finished.attributes["url.full"]).toBe(`https://fixture.test${template}`);
      const recorded = JSON.stringify([finished.attributes, finished.events, finished.status]);
      expect(recorded).not.toContain(formId);
      expect(recorded).not.toContain(reviewId);
    } finally {
      await provider.shutdown();
    }
  });

  it("sanitizes sign-in return/referrer data at export without changing navigation or ordinary spans", async () => {
    const exported = new InMemorySpanExporter();
    const provider = new BasicTracerProvider({ spanProcessors: [
      new FilteringSpanProcessor(), new BatchSpanProcessor(exported),
    ] });
    try {
      const tracer = provider.getTracer("synthetic-hub");
      const query = new URLSearchParams({ returnUrl: review, lang: "en" }).toString();
      const signin = new URL(`https://fixture.test/hub/signin?${query}`);
      const span = tracer.startSpan(`GET ${signin.pathname}`, { kind: SpanKind.SERVER, attributes: {
        "http.target": signin.pathname + signin.search, "url.full": signin.href, "url.query": query,
        "http.request.header.referer": [encodeURIComponent(signin.href)],
      } });
      span.addLink({ context: span.spanContext(), attributes: { "link.url": signin.href } });
      span.end();
      const ordinary = `/forms/${formId}/submissions?tab=list`;
      tracer.startSpan("GET submissions", { attributes: { "http.target": ordinary } }).end();
      await provider.forceFlush();
      const [login, submissions] = exported.getFinishedSpans();
      expect(login.attributes["url.full"]).toEqual(expect.stringContaining("https://fixture.test/hub/signin?"));
      expect(login.attributes["url.query"]).toEqual(expect.stringContaining("lang=en"));
      expect(JSON.stringify([login.attributes, login.links])).not.toMatch(/9007199254740993|3aa8db09/);
      expect(submissions.attributes["http.target"]).toBe(ordinary);
      expect(signin.searchParams.get("returnUrl")).toBe(review);
    } finally {
      await provider.shutdown();
    }
  });
});
