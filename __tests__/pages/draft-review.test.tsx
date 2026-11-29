import { renderToStaticMarkup } from "react-dom/server";
import { render } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import DraftReviewPage from "@/app/(draft-review)/forms/[formId]/draft-reviews/[reviewId]/page";

const { session, authorize, requirePermissions } = vi.hoisted(() => ({
  session: vi.fn(),
  authorize: vi.fn(),
  requirePermissions: vi.fn(),
}));
vi.mock("@/auth", () => ({ auth: session }));
vi.mock("@/features/auth/authorization", async (original) => ({
  ...(await original<typeof import("@/features/auth/authorization")>()),
  authorization: authorize,
}));
vi.mock("@/lib/endatix-api/endatix-api", () => ({
  getEdatixApiUrl: () => "https://fixture.test/site/api",
}));

const formId = "9007199254740993";
const reviewId = "3aa8db09-8e1c-45d9-9b99-bc0938adc3cc";
const params = Promise.resolve({ formId, reviewId });
const pending = {
  status: "pending",
  formId,
  reviewId,
  formName: "Workshop",
  baseVersion: "0",
  binding: "a".repeat(43),
  expiresAt: "2099-12-01T12:00:00Z",
  operationsJson:
    '[{"op":"replace","path":"/title","value":"<script>test</script>"}]',
  findings: [
    {
      severity: "warning",
      pointer: "/pages/0",
      ruleId: "page/empty",
      message: "An empty page",
    },
  ],
};
beforeEach(() => {
  session.mockResolvedValue({
    user: { id: "7" },
    accessToken: "browser-session",
  });
  authorize.mockResolvedValue({ requireAllPermissions: requirePermissions });
});

it("opens the immutable review using one uncached read and shows no save control", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json(pending));
  vi.stubGlobal("fetch", fetch);
  const html = renderToStaticMarkup(await DraftReviewPage({ params }));
  expect(requirePermissions).toHaveBeenCalledWith([
    "access.apps.hub",
    "forms.view",
  ]);
  expect(fetch).toHaveBeenCalledExactlyOnceWith(
    `https://fixture.test/site/api/forms/${formId}/draft/reviews/${reviewId}`,
    expect.objectContaining({
      method: "GET",
      cache: "no-store",
      redirect: "error",
      headers: expect.objectContaining({
        Authorization: "Bearer browser-session",
      }),
    }),
  );
  expect(html).toContain("Workshop");
  expect(html).toContain("&lt;script&gt;test&lt;/script&gt;");
  expect(html).toContain("An empty page");
  expect(html).not.toMatch(/<button|<form\b|browser-session|aaaaaaaaaaaa/);
});

it("requires independent Hub sign-in and retains the local return path without calling the API", async () => {
  session.mockResolvedValue(null);
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  await expect(DraftReviewPage({ params })).rejects.toMatchObject({
    digest: expect.stringContaining(
      `/signin?returnUrl=${encodeURIComponent(`/forms/${formId}/draft-reviews/${reviewId}`)}`,
    ),
  });
  expect(fetch).not.toHaveBeenCalled();
});

it.each([
  Response.json({ ...pending, formId: "43" }),
  Response.json({ detail: "private failure" }, { status: 503 }),
])("does not display an unrelated or unavailable review", async (response) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
  const html = renderToStaticMarkup(await DraftReviewPage({ params }));
  expect(html).toContain("Review unavailable");
  expect(html).not.toMatch(/Workshop|private failure|<button|<form\b/);
});

it("does not fetch operations when the Hub permission guard refuses the session", async () => {
  requirePermissions.mockRejectedValueOnce(
    new Error("redirect to unauthorized"),
  );
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  await expect(DraftReviewPage({ params })).rejects.toThrow(
    "redirect to unauthorized",
  );
  expect(fetch).not.toHaveBeenCalled();
});

it.each([
  [null], [1], [{}], [{ op: "append", path: "/title" }],
  [{ op: "remove" }], [{ op: "remove", path: 0 }],
  [{ op: "replace", path: "/title" }], [{ op: "add", path: "/title" }],
  [{ op: "test", path: "/a~2", value: false }], [{ op: "test", path: "" }],
  [{ op: "move", path: "/a" }], [{ op: "copy", path: "/a", from: null }],
  [{ op: "copy", path: "/a", from: "relative" }],
])("refuses an incompatible operation without writing (%j)", async operation => {
  const fetch = vi.fn().mockResolvedValue(Response.json({
    ...pending, operationsJson: JSON.stringify([operation]),
  }));
  vi.stubGlobal("fetch", fetch);
  const html = renderToStaticMarkup(await DraftReviewPage({ params }));
  expect(html).toContain("Review unavailable");
  expect(html).not.toContain("Proposed operations");
  expect(fetch.mock.calls.map(([, init]) => init.method)).toEqual(["GET"]);
});

it("preserves all six operations verbatim, including root pointers, escapes and falsy values", async () => {
  const operationsJson = `[
    {"op":"add","path":"/a~1b","value":null},
    {"op":"replace","path":"/a~0b","value":false},
    {"op":"test","path":"","value":9007199254740993},
    {"op":"move","path":"/new","from":"/old"},
    {"op":"copy","path":"/x","from":""},
    {"op":"remove","path":"/x","extension":"ignored"}
  ]`;
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ ...pending, operationsJson })));
  const { container } = render(await DraftReviewPage({ params }));
  expect(container.querySelector("pre")?.textContent).toBe(operationsJson);
  expect(container.querySelector("form, button")).toBeNull();
});

it("suppresses expired operation text even if an older response still says pending", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
    ...pending, expiresAt: "2000-01-01T00:00:00Z",
  })));
  const html = renderToStaticMarkup(await DraftReviewPage({ params }));
  expect(html).toContain("expired");
  expect(html).not.toMatch(/Workshop|Proposed operations/);
});

it.each([["saved", "6"], ["unchanged", "5"]])("displays only the acknowledged Version for %s", async (status, version) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
    status, formId, reviewId, baseVersion: "5", version, contentHash: "f".repeat(64),
  })));
  const html = renderToStaticMarkup(await DraftReviewPage({ params }));
  expect(html).toContain(`${status} at Version ${version}`);
  expect(html).not.toMatch(/Proposed operations|<button/);
});
