import { act, render, screen, waitFor } from "@testing-library/react";
import type { SurveyModel } from "survey-core";
import { expect, vi } from "vitest";
import { FormRuntimeProvider } from "@/lib/form-runtime/form-runtime.context";
import { reloadPage } from "@/lib/utils/reload-page";
import SurveyComponent from "../survey-component";

const shown = vi.hoisted(() => ({ model: undefined as unknown }));
const trackException = vi.hoisted(() => vi.fn());
vi.mock("survey-react-ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("survey-react-ui")>()),
  Survey: ({ model }: { model: SurveyModel }) => {
    shown.model = model;
    // Like SurveyJS, the text counts only once its field loses the focus.
    return (
      <div data-testid="survey">
        <input onBlur={(event) => model.setValue("name", event.target.value)} />
      </div>
    );
  },
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock("@/features/analytics/posthog/client", () => ({
  useTrackEvent: () => ({ trackException }),
  captureException: vi.fn(),
}));
vi.mock("@/features/asset-storage/client", () => ({
  RichTextImageDisplay: ({ children }: React.PropsWithChildren) => children,
  useRespondentImagePass: () => undefined,
  useStorageWithSurvey: () => ({
    registerStorageHandlers: () => () => {},
    isStorageReady: true,
  }),
}));
vi.mock("@/lib/utils/reload-page", () => ({ reloadPage: vi.fn() }));

export const FORM = "42";
const definition = JSON.stringify({
  elements: [{ type: "text", name: "name" }],
});
export const model = () => shown.model as SurveyModel;

type Reply = { status?: number; body: object };
export const ok = (more = {}): Reply => ({
  body: { submissionId: "1", isKept: true, ...more },
});
export const refused = (errorCode: string): Reply => ({
  status: 400,
  body: { status: 400, title: "Bad Request", detail: "Refused", errorCode },
});
/** What the Hub answers, and what it was hub.sent. */
export const hub = {
  replies: {} as { open: Reply; save: Reply; state: Reply },
  sent: [] as { path: string; body?: { shown?: object } }[],
};
export const sentTo = (path: string) =>
  hub.sent.filter((call) => call.path === path);

type PageOptions = {
  limitOnePerUser?: boolean;
  token?: string;
  writeToken?: string;
  /** Who opened the page; `null` when nobody can say. */
  person?: string | null;
};
export const page = (
  submission?: object,
  {
    limitOnePerUser = false,
    token,
    writeToken,
    person = "anonymous",
  }: PageOptions = {},
) => (
  <FormRuntimeProvider
    initialState={{
      formId: FORM,
      submissionId: submission ? "1" : undefined,
      isResponseKept: Boolean(submission),
      token,
      respondentKey: person ?? undefined,
    }}
  >
    <SurveyComponent
      definition={definition}
      formId={FORM}
      limitOnePerUser={limitOnePerUser}
      submission={submission as never}
      testSubmission={
        writeToken ? { renderCorner: () => null, writeToken } : undefined
      }
    />
  </FormRuntimeProvider>
);
export const RESPONSE = { id: "1", jsonData: "{}", currentPage: 0 };
export const openPage = async (submission?: object, options?: PageOptions) => {
  const view = render(page(submission, options));
  await screen.findByTestId("survey");
  await waitFor(() => expect(sentTo("open")).toHaveLength(1));
  return view;
};
export const comeBack = async (afterMs = 61_000) => {
  vi.setSystemTime(Date.now() + afterMs);
  await act(async () => {
    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
};

export function stubPage() {
  vi.useFakeTimers({ toFake: ["Date"] });
  // As on a real page: only then would the browser be trusted to keep the cookie.
  vi.stubGlobal("isSecureContext", true);
  // The screen is an alert only on a page without the focus.
  vi.spyOn(document, "hasFocus").mockReturnValue(false);
  sessionStorage.clear();
  hub.sent = [];
  hub.replies = { open: ok(), save: ok(), state: { body: {} } };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    const name = String(url).match(/submissions(?:\/(\w+))?/)?.[1] ?? "save";
    hub.sent.push({
      path: name,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    const { status = 200, body } =
      hub.replies[name as keyof typeof hub.replies];
    return new Response(JSON.stringify(body), { status });
  });
}

export function restorePage() {
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
}
// The mocks: a test that imports `reloadPage` itself may get the real one.
export { reloadPage, trackException };
