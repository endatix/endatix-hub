import {
  cleanup,
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FORM,
  model,
  page,
  refused,
  sentTo,
  RESPONSE,
  openPage,
  comeBack,
  hub,
  stubPage,
  reloadPage,
  restorePage,
} from "./ended-page.harness";

describe("SurveyComponent when its response ends with answers the server lacks", () => {
  beforeEach(stubPage);
  afterEach(restorePage);

  const EXPIRED = { body: { code: "submission_token_invalid" } };
  const offline = () => Promise.reject(new TypeError("Failed to fetch"));
  const failed = (status: number) =>
    new Response(JSON.stringify({ status }), { status });
  /** Submit, or Try again after it failed. */
  const complete = () =>
    act(async () => {
      if (model().state === "completed") {
        // What the survey's own Try again button runs.
        (
          model() as unknown as { saveDataOnComplete(): void }
        ).saveDataOnComplete();
      } else {
        model().completeLastPage();
      }
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  const startAgain = async () => {
    fireEvent.click(
      screen.getByRole("button", { name: "Start a new response" }),
    );
    await waitFor(() => expect(reloadPage).toHaveBeenCalledTimes(1));
    const kept = JSON.parse(
      sessionStorage.getItem(`endatix-carried-answers:${FORM}`) ?? "{}",
    ) as { answers?: Record<string, { value: unknown }> };
    return kept.answers ?? {};
  };

  it("carries over an answer whose save failed", async () => {
    // Arrange
    await openPage(RESPONSE);
    vi.mocked(fetch).mockImplementationOnce(offline);
    await act(async () => model().setValue("name", "Ada"));
    hub.replies.state = EXPIRED;

    // Act
    await comeBack();

    // Assert
    expect(screen.getByRole("alert").textContent).toMatch(/are filled in/);
    expect((await startAgain()).name.value).toBe("Ada");
  });

  it("carries over the answers of a Submit that was never sent", async () => {
    // Arrange
    await openPage({ ...RESPONSE, jsonData: JSON.stringify({ name: "Ada" }) });
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    vi.mocked(fetch).mockImplementationOnce(offline);
    await complete();
    hub.replies.state = EXPIRED;

    // Act
    await comeBack();

    // Assert
    expect(screen.getByRole("alert").textContent).toMatch(/has expired/);
    expect((await startAgain()).name.value).toBe("Ada");
  });

  it("starts empty when a later save stored the answer", async () => {
    // Arrange
    await openPage(RESPONSE);
    vi.mocked(fetch).mockImplementationOnce(offline);
    await act(async () => model().setValue("name", "Ada"));
    await act(async () => model().setValue("name", "Ada B."));
    await waitFor(() => expect(sentTo("save")).toHaveLength(1));
    hub.replies.state = EXPIRED;

    // Act
    await comeBack();

    // Assert
    expect(screen.getByRole("alert").textContent).toMatch(/it starts empty/);
    expect(await startAgain()).toEqual({});
  });

  it("does not promise a cleared answer", async () => {
    // Arrange
    await openPage({ ...RESPONSE, jsonData: JSON.stringify({ name: "Ada" }) });
    hub.replies.save = refused("submission_token_invalid");

    // Act
    act(() => model().clearValue("name"));

    // Assert
    const { textContent } = await screen.findByRole("alert");
    expect(textContent).toMatch(/it starts empty/);
    expect(textContent).not.toMatch(/filled in/);
  });

  it("takes in the text still in the field, and sends no save for it", async () => {
    // Arrange
    await openPage(RESPONSE);
    hub.replies.state = EXPIRED;
    const field = screen.getByRole<HTMLInputElement>("textbox");
    field.focus();
    fireEvent.change(field, { target: { value: "Still typing" } });

    // Act
    await comeBack();

    // Assert
    expect((await startAgain()).name.value).toBe("Still typing");
    expect(sentTo("save")).toHaveLength(0);
  });

  it("takes in that text too when an earlier save is refused", async () => {
    // Arrange
    await openPage(RESPONSE);
    hub.replies.save = refused("submission_token_invalid");
    const field = screen.getByRole<HTMLInputElement>("textbox");
    field.focus();
    fireEvent.change(field, { target: { value: "Still typing" } });

    // Act
    act(() => model().setValue("name", "Ada"));

    // Assert
    await screen.findByRole("alert");
    expect((await startAgain()).name.value).toBe("Still typing");
    expect(sentTo("save")).toHaveLength(1);
  });

  it.each([
    ["the connection was lost", offline],
    ["the Hub lost the API", async () => failed(500)],
    ["a proxy failed", async () => failed(502)],
    ["the server was busy", async () => failed(503)],
    ["a proxy gave up waiting", async () => failed(504)],
    ["the answer was cut off", async () => new Response("{")],
  ])(
    "does not say expired after a Submit that may have arrived: %s",
    async (_case, answer) => {
      // Arrange
      await openPage({
        ...RESPONSE,
        jsonData: JSON.stringify({ name: "Ada" }),
      });
      vi.mocked(fetch).mockImplementationOnce(answer);
      await complete();
      hub.replies.state = EXPIRED;

      // Act
      await comeBack();

      // Assert
      const { textContent } = screen.getByRole("alert");
      expect(textContent).toMatch(/may already be submitted/);
      expect(textContent).not.toMatch(/has expired|not saved/);
      expect(reloadPage).not.toHaveBeenCalled();
    },
  );

  it.each([400, 429])(
    "says expired after a Submit that was refused with %i",
    async (status) => {
      // Arrange
      await openPage({
        ...RESPONSE,
        jsonData: JSON.stringify({ name: "Ada" }),
      });
      vi.mocked(fetch).mockImplementationOnce(async () => failed(status));
      await complete();
      hub.replies.state = EXPIRED;

      // Act
      await comeBack();

      // Assert
      const { textContent } = screen.getByRole("alert");
      expect(textContent).toMatch(/has expired/);
      expect(textContent).toMatch(/are filled in/);
    },
  );

  it("remembers that a Submit may have arrived when the next try fails offline", async () => {
    // Arrange
    await openPage(RESPONSE);
    vi.mocked(fetch).mockImplementationOnce(offline);
    await complete();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    vi.mocked(fetch).mockImplementationOnce(offline);
    await complete();
    hub.replies.state = EXPIRED;

    // Act
    await comeBack();

    // Assert
    expect(screen.getByRole("alert").textContent).toMatch(
      /may already be submitted/,
    );
  });

  it("forgets a lost Submit once its page is closed", async () => {
    // Arrange
    await openPage(RESPONSE);
    vi.mocked(fetch).mockImplementationOnce(offline);
    await complete();
    cleanup();
    hub.sent = [];
    await openPage(RESPONSE);
    hub.replies.state = EXPIRED;

    // Act
    await comeBack();

    // Assert
    expect(screen.getByRole("alert").textContent).toMatch(/has expired/);
  });

  it("says that the response is submitted when a lost Submit had arrived", async () => {
    // Arrange
    await openPage(RESPONSE);
    vi.mocked(fetch).mockImplementationOnce(offline);
    await complete();
    hub.replies.state = { body: { code: "submission_ended" } };

    // Act
    await comeBack();

    // Assert
    const { textContent } = screen.getByRole("alert");
    expect(textContent).toMatch(/already submitted/);
    expect(textContent).not.toMatch(/outside this page|not saved/);
  });

  describe("and the page is opened again", () => {
    const FROM_A = {
      ...RESPONSE,
      metadata: JSON.stringify({ variables: { person: "A", team: "West" } }),
    };
    const goTo = (link: string) => window.history.replaceState(null, "", link);
    /** Who opened the page first and who next (`null`: nobody can say), and how much later. */
    type Return = {
      by?: string | null;
      next?: string | null;
      afterMs?: number;
      /** The response that ends. */
      response?: typeof RESPONSE;
      /** What the first open of the new page gets. */
      open?: typeof hub.replies.open;
    };
    const NEW = { body: { submissionId: "2" } };
    const MINUTE = 60_000;
    /** Leaves an unsaved answer in this tab on one link, and opens the form on another. */
    const restart = async (from: string, to: string, then: Return = {}) => {
      goTo(from);
      const { by = "anonymous", next = by, response = RESPONSE } = then;
      const { afterMs = 0, open = NEW } = then;
      const view = await openPage(response, { person: by });
      vi.mocked(fetch).mockImplementationOnce(offline);
      await act(async () => model().setValue("name", "Ada"));
      hub.replies.state = EXPIRED;
      await comeBack();
      await startAgain();
      view.unmount();
      goTo(to);
      hub.sent = [];
      hub.replies.open = open;
      hub.replies.save = NEW;
      vi.setSystemTime(Date.now() + afterMs);
      return render(page(undefined, { person: next }));
    };
    const restartAndShow = async (...how: Parameters<typeof restart>) => {
      await restart(...how);
      await screen.findByTestId("survey");
      await waitFor(() => expect(sentTo("open")).toHaveLength(1));
    };
    const variables = () =>
      Object.fromEntries(
        model()
          .getVariableNames()
          .map((name) => [name, model().getVariable(name)]),
      );

    it.each([
      { from: "/?person=A", to: "/?person=B", expected: { person: "B" } },
      { from: "/", to: "/?person=B", expected: { person: "B" } },
      { from: "/?person=A", to: "/", expected: {} },
      {
        from: "/?person=A&Person=B",
        to: "/?Person=B&person=A",
        expected: { person: "A" },
      },
    ])("starts empty on $to after $from", async ({ from, to, expected }) => {
      // Act
      await restartAndShow(from, to, { response: FROM_A });

      // Assert
      expect(model().data).toEqual({});
      expect(variables()).toEqual(expected);
      expect(JSON.stringify(sentTo("save"))).not.toMatch(/Ada|West/);
      expect(sessionStorage).toHaveLength(0);
    });

    it.each([
      ["with the variables in the link", "/?person=A&team=West", RESPONSE],
      ["with the variables of an earlier link", "/", FROM_A],
    ])(
      "fills in the answers on the same link, %s",
      async (_, link, response) => {
        // Act
        await restartAndShow(link, link, { response });

        // Assert
        expect(model().data).toEqual({ name: "Ada" });
        expect(variables()).toEqual({ person: "A", team: "West" });
        await waitFor(() =>
          expect(JSON.stringify(sentTo("save").at(-1))).toMatch(/Ada.*West/),
        );
      },
    );

    it.each<Return>([
      { by: "ada", next: "bo" },
      { by: "ada", next: "anonymous" },
      { by: "anonymous", next: "bo" },
      { by: "ada", next: null },
      { by: null, next: null },
      { by: "ada", afterMs: 11 * MINUTE },
      { by: "ada", afterMs: -MINUTE },
    ])("starts empty after %o", async (then) => {
      // Act
      await restartAndShow("/", "/", { response: FROM_A, ...then });

      // Assert
      expect(model().data).toEqual({});
      expect(variables()).toEqual({});
      expect(JSON.stringify(sentTo("save"))).not.toMatch(/Ada|West/);
      expect(sessionStorage).toHaveLength(0);
    });

    it("fills in the answers of the same person who signed in again", async () => {
      // Act
      await restartAndShow("/", "/", {
        by: "ada",
        afterMs: 9 * MINUTE,
      });

      // Assert
      expect(model().data).toEqual({ name: "Ada" });
    });

    it("opens the new response before it saves the answers", async () => {
      // Act
      await restartAndShow("/", "/");

      // Assert
      await waitFor(() => expect(sentTo("save")).toHaveLength(1));
      expect(hub.sent.map(({ path }) => path).slice(0, 2)).toEqual([
        "open",
        "save",
      ]);
      expect(sentTo("save")[0].body?.shown).toEqual({
        submissionId: "2",
        isKept: false,
      });
    });

    it("loads the response the browser holds meanwhile, and saves nothing over it", async () => {
      // Arrange
      const held = { body: { submissionId: "3", isKept: true } };

      // Act
      await restart("/?person=A", "/?person=A", {
        response: FROM_A,
        open: held,
      });

      // Assert: once for the button, once for the held response.
      await waitFor(() => expect(reloadPage).toHaveBeenCalledTimes(2));
      await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
      expect(sentTo("save")).toHaveLength(0);
      expect(screen.queryByTestId("survey")).toBeNull();
      expect(sessionStorage.getItem("endatix-carried-answers:42")).toBeNull();
    });

    it("starts empty when the new response can't be opened", async () => {
      // Act
      await restart("/", "/", {
        open: { status: 500, body: { status: 500, title: "Error" } },
      });
      await screen.findByTestId("survey");
      await act(async () => model().setValue("name", "Bo"));

      // Assert
      await waitFor(() => expect(sentTo("save")).not.toHaveLength(0));
      expect(JSON.stringify(sentTo("save"))).not.toMatch(/Ada/);
    });

    it("takes the same link in another order or language for the same", async () => {
      // Act
      await restartAndShow("/?a=1&b=2", "/?b=2&lang=de&a=1");

      // Assert
      expect(model().data).toEqual({ name: "Ada" });
    });
  });
});
