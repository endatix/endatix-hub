import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { SurveyModel } from "survey-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FormRuntimeProvider } from "@/lib/form-runtime/form-runtime.context";
import { reloadPage } from "@/lib/utils/reload-page";
import SurveyComponent from "../survey-component";

const shown = vi.hoisted(() => ({ model: undefined as unknown }));
const trackException = vi.hoisted(() => vi.fn());
vi.mock("survey-react-ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("survey-react-ui")>()),
  Survey: ({ model }: { model: unknown }) => {
    shown.model = model;
    return <div data-testid="survey" />;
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

const FORM = "42";
const definition = JSON.stringify({
  elements: [{ type: "text", name: "name" }],
});
const model = () => shown.model as SurveyModel;

type Reply = { status?: number; body: object };
const ok = (more = {}): Reply => ({
  body: { submissionId: "1", isKept: true, ...more },
});
const refused = (errorCode: string): Reply => ({
  status: 400,
  body: { status: 400, title: "Bad Request", detail: "Refused", errorCode },
});
let replies: { open: Reply; save: Reply; state: Reply };
let sent: { path: string; body?: { shown?: object } }[];
const sentTo = (path: string) => sent.filter((call) => call.path === path);

type PageOptions = {
  limitOnePerUser?: boolean;
  token?: string;
  writeToken?: string;
};
const page = (
  submission?: object,
  { limitOnePerUser = false, token, writeToken }: PageOptions = {},
) => (
  <FormRuntimeProvider
    initialState={{
      formId: FORM,
      submissionId: submission ? "1" : undefined,
      isResponseKept: Boolean(submission),
      token,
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
const RESPONSE = { id: "1", jsonData: "{}", currentPage: 0 };
const openPage = async (submission?: object) => {
  const view = render(page(submission));
  await screen.findByTestId("survey");
  await waitFor(() => expect(sentTo("open")).toHaveLength(1));
  return view;
};
const comeBack = async (afterMs = 61_000) => {
  vi.setSystemTime(Date.now() + afterMs);
  await act(async () => {
    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
};

describe("SurveyComponent when its response can't be continued", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.stubGlobal("isSecureContext", true);
    sessionStorage.clear();
    sent = [];
    replies = { open: ok(), save: ok(), state: { body: {} } };
    vi.mocked(reloadPage).mockReset();
    trackException.mockReset();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      const name = String(url).match(/submissions(?:\/(\w+))?/)?.[1] ?? "save";
      sent.push({
        path: name,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      const { status = 200, body } = replies[name as keyof typeof replies];
      return new Response(JSON.stringify(body), { status });
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.history.replaceState(null, "", "/");
  });

  it("covers the form on return, and starts again only on the person's word", async () => {
    // Arrange
    await openPage(RESPONSE);
    replies.state = { body: { code: "submission_token_invalid" } };

    // Act
    await comeBack();

    // Assert
    expect(screen.getByRole("alert").textContent).toMatch(/has expired/);
    expect(screen.queryByTestId("survey")).toBeNull();
    expect(reloadPage).not.toHaveBeenCalled();

    // Act
    fireEvent.click(
      screen.getByRole("button", { name: "Start a new response" }),
    );

    // Assert
    await waitFor(() => expect(reloadPage).toHaveBeenCalledTimes(1));
    expect(sessionStorage).toHaveLength(0);
  });

  it("asks at most once a minute, and not again for the page load", async () => {
    // Arrange
    await openPage(RESPONSE);

    // Act
    await comeBack(30_000);
    const early = sentTo("state").length;
    await comeBack(31_000);
    await comeBack(30_000);

    // Assert
    expect(early).toBe(0);
    expect(sentTo("state")).toHaveLength(1);
  });

  it.each([
    ["the response is open", { body: {} }],
    ["the check fails", { status: 500, body: {} }],
  ])("keeps the form when %s", async (_case, state) => {
    // Arrange
    await openPage(RESPONSE);
    replies.state = state;

    // Act
    await comeBack();

    // Assert
    expect(sentTo("state")).toHaveLength(1);
    expect(screen.getByTestId("survey")).toBeTruthy();
  });

  it("asks again when the connection is back", async () => {
    // Arrange
    await openPage(RESPONSE);
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await comeBack();
    replies.state = { body: { code: "submission_token_invalid" } };

    // Act
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });

    // Assert
    expect(await screen.findByRole("alert")).toBeTruthy();
  });

  it("asks nothing after the person finished", async () => {
    // Arrange
    await openPage(RESPONSE);
    replies.save = ok({ isComplete: true });
    replies.state = { body: { code: "submission_ended" } };
    act(() => {
      model().completeLastPage();
    });
    await waitFor(() => expect(sentTo("save")).toHaveLength(1));

    // Act
    await comeBack();

    // Assert
    expect(sentTo("state")).toHaveLength(0);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("drops a check that answers after the person finished", async () => {
    // Arrange
    await openPage(RESPONSE);
    let answer: (response: Response) => void = () => {};
    vi.mocked(fetch).mockImplementationOnce(
      () => new Promise((resolve) => (answer = resolve)),
    );
    await comeBack();
    act(() => {
      model().completeLastPage();
    });

    // Act
    await act(async () => {
      answer(new Response(JSON.stringify({ code: "submission_ended" })));
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    // Assert
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows one screen for several refused saves, and carries the answers over", async () => {
    // Arrange
    const { unmount } = await openPage(RESPONSE);
    replies.save = refused("submission_token_invalid");

    // Act
    act(() => {
      model().setValue("name", "A");
      model().setValue("name", "Ad");
      model().setValue("name", "Ada");
    });

    // Assert
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/answers you gave here are filled in/);
    expect(sentTo("save")).toHaveLength(1);

    // Act
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => expect(reloadPage).toHaveBeenCalled());
    unmount();
    sent = [];
    replies.save = { body: { submissionId: "2" } };
    await openPage();

    // Assert
    expect(model().data).toEqual({ name: "Ada" });
    await waitFor(() => expect(sentTo("save")).toHaveLength(1));
    expect(sentTo("save")[0].body).toMatchObject({
      submissionData: { jsonData: JSON.stringify({ name: "Ada" }) },
    });
    expect(sentTo("save")[0].body?.shown).toBeUndefined();
    expect(sessionStorage).toHaveLength(0);
  });

  it("shows the screen when finishing is refused", async () => {
    // Arrange
    await openPage(RESPONSE);
    replies.save = refused("submission_token_invalid");

    // Act
    act(() => {
      model().completeLastPage();
    });

    // Assert
    expect((await screen.findByRole("alert")).textContent).toMatch(
      /has expired/,
    );
    expect(trackException).not.toHaveBeenCalled();
  });

  it.each([
    ["a share link's token", { token: "1.9.rw.s" }, "submission_token_invalid"],
    ["a share link's token", { token: "1.9.rw.s" }, "submission_ended"],
    ["a test's token", { writeToken: "a1b2" }, "submission_token_invalid"],
    ["a test's token", { writeToken: "a1b2" }, "submission_ended"],
  ])("keeps the old message for %s: %s, %s", async (_case, options, code) => {
    // Arrange
    render(page(RESPONSE, options));
    await screen.findByTestId("survey");
    replies.save = refused(code);

    // Act
    act(() => {
      model().setValue("name", "Ada");
    });
    await waitFor(() => expect(sentTo("save")).toHaveLength(1));
    act(() => {
      model().completeLastPage();
    });

    // Assert
    await waitFor(() => expect(trackException).toHaveBeenCalledTimes(1));
    expect(model().completedState).toBe("error");
    expect(screen.getByTestId("survey")).toBeTruthy();
    expect(sessionStorage).toHaveLength(0);
  });

  it("shows the screen for a prefilled link's save", async () => {
    // Arrange
    window.history.replaceState(null, "", "/?source=mail");
    replies.save = refused("submission_token_invalid");
    replies.open = refused("submission_token_invalid");

    // Act
    render(page(RESPONSE));

    // Assert
    expect((await screen.findByRole("alert")).textContent).toMatch(
      /has expired/,
    );
    expect(sent[0].body?.shown).toEqual({ submissionId: "1", isKept: true });
  });

  it.each([
    ["submission_ended", /already submitted/, "Start a new response"],
    ["submission_replaced", /newer response/, "Open the newer response"],
  ])(
    "says what happened for %s, and carries nothing",
    async (code, text, action) => {
      // Arrange
      await openPage(RESPONSE);
      replies.save = refused(code);

      // Act
      act(() => {
        model().setValue("name", "Ada");
      });
      const alert = await screen.findByRole("alert");
      fireEvent.click(screen.getByRole("button", { name: action }));

      // Assert
      expect(alert.textContent).toMatch(text);
      expect(alert.textContent).toMatch(
        /last changes on this page were not saved/,
      );
      await waitFor(() => expect(reloadPage).toHaveBeenCalled());
      expect(sessionStorage).toHaveLength(0);
    },
  );

  it("knows the response that the page itself opened", async () => {
    // Arrange
    replies.open = { body: { submissionId: "7" } };
    await openPage();

    // Act
    act(() => {
      model().setValue("name", "Ada");
    });

    // Assert
    await waitFor(() => expect(sentTo("save")).toHaveLength(1));
    expect(sentTo("save")[0].body?.shown).toEqual({
      submissionId: "7",
      isKept: true,
    });
  });

  it("fills no answers into a response that is already there, and forgets them", async () => {
    // Arrange
    sessionStorage.setItem(
      `endatix-carried-answers:${FORM}`,
      JSON.stringify({ name: { type: "text:text", value: "Ada" } }),
    );

    // Act
    await openPage({ ...RESPONSE, jsonData: JSON.stringify({ name: "Bo" }) });

    // Assert
    expect(model().data).toEqual({ name: "Bo" });
    expect(sessionStorage).toHaveLength(0);
  });

  it("does not take a missing cookie for an ended response on a plain HTTP page", async () => {
    // Arrange
    vi.stubGlobal("isSecureContext", false);
    replies.open = { body: { submissionId: "7" } };
    await openPage();

    // Act
    act(() => {
      model().setValue("name", "Ada");
    });

    // Assert
    await waitFor(() => expect(sentTo("save")).toHaveLength(1));
    expect(sentTo("save")[0].body?.shown).toMatchObject({ isKept: false });
  });

  it("loads the response the cookie holds instead of saving over it, once", async () => {
    // Arrange: a link on another site, or a second tab, gave an empty page.
    const first = render(page());

    // Act
    await waitFor(() => expect(reloadPage).toHaveBeenCalledTimes(1));

    // Assert
    expect(screen.queryByTestId("survey")).toBeNull();
    expect(sentTo("save")).toHaveLength(0);

    // Act: the page comes back empty again.
    first.unmount();
    sent = [];
    await openPage();

    // Assert
    expect(reloadPage).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("survey")).toBeTruthy();
  });

  it("loads the held response for a prefilled link too, whose save comes first", async () => {
    // Arrange
    window.history.replaceState(null, "", "/?source=mail");

    // Act
    render(page());

    // Assert
    await waitFor(() => expect(reloadPage).toHaveBeenCalledTimes(1));
    expect(sent.map(({ path }) => path)).toEqual(["save"]);
  });

  it("promises no carried answers when one person may give one response", async () => {
    // Arrange
    render(page(RESPONSE, { limitOnePerUser: true }));
    await screen.findByTestId("survey");
    replies.save = refused("submission_token_invalid");

    // Act
    act(() => {
      model().setValue("name", "Ada");
    });

    // Assert
    const { textContent } = await screen.findByRole("alert");
    expect(textContent).toMatch(/one response per person/);
    expect(textContent).toMatch(/not saved/);
    expect(textContent).not.toMatch(/filled in/);
  });

  it("leaves a personalized link as it is", async () => {
    // Arrange
    await openPage({
      ...RESPONSE,
      personalization: { source: "link", variables: {} },
    });
    replies.save = refused("submission_ended");

    // Act
    act(() => {
      model().setValue("name", "Ada");
    });
    await comeBack();

    // Assert
    expect(sentTo("state")).toHaveLength(0);
    expect(screen.getByTestId("survey")).toBeTruthy();
  });
});
