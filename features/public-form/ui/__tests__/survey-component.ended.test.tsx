import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  trackException,
  FORM,
  model,
  ok,
  refused,
  sentTo,
  page,
  RESPONSE,
  openPage,
  comeBack,
  hub,
  stubPage,
  reloadPage,
  restorePage,
} from "./ended-page.harness";

describe("SurveyComponent when its response can't be continued", () => {
  beforeEach(stubPage);
  afterEach(restorePage);

  it("covers the form on return, and starts again only on the person's word", async () => {
    // Arrange
    await openPage(RESPONSE);
    hub.replies.state = { body: { code: "submission_token_invalid" } };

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
    expect(screen.getByRole("alert").textContent).toMatch(/it starts empty/);
  });

  it.each([
    { hasFocus: true, how: "by the focus alone when the page has it" },
    {
      hasFocus: false,
      how: "as an alert when the page does not have the focus",
    },
  ])("announces the screen once: $how", async ({ hasFocus }) => {
    // Arrange
    vi.mocked(document.hasFocus).mockReturnValue(hasFocus);
    await openPage(RESPONSE);
    hub.replies.state = { body: { code: "submission_token_invalid" } };

    // Act
    await comeBack();

    // Assert
    const group = screen.queryByRole("group", { name: /has expired/ });
    expect(group !== null && document.activeElement === group).toBe(hasFocus);
    expect(screen.queryAllByRole("alert")).toHaveLength(hasFocus ? 0 : 1);
    if (group) {
      const text = screen.getAllByRole("paragraph")[0].textContent;
      expect(group.getAttribute("aria-label")).toContain(text);
    }
  });

  it.each([
    ["the check on return", async () => comeBack()],
    [
      "a refused save",
      async () => {
        hub.replies.save = refused("submission_token_invalid");
        act(() => model().setValue("name", "Ada"));
        await screen.findByRole("group", { name: /has expired/ });
      },
    ],
  ])("asks no more once %s ended it, and leaves the focus", async (_, end) => {
    // Arrange
    vi.mocked(document.hasFocus).mockReturnValue(true);
    await openPage(RESPONSE);
    hub.replies.state = { body: { code: "submission_token_invalid" } };
    await end();
    const asked = sentTo("state").length;
    const ended = screen.getByRole("group", { name: /has expired/ });
    const button = screen.getByRole("button", { name: "Start a new response" });

    for (const focused of [ended, button]) {
      focused.focus();

      // Act
      await comeBack();

      // Assert
      expect(document.activeElement).toBe(focused);
    }
    expect(sentTo("state")).toHaveLength(asked);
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
    hub.replies.state = state;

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
    hub.replies.state = { body: { code: "submission_token_invalid" } };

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
    hub.replies.save = ok({ isComplete: true });
    hub.replies.state = { body: { code: "submission_ended" } };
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
    hub.replies.save = refused("submission_token_invalid");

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
    hub.sent = [];
    hub.replies.open = { body: { submissionId: "2" } };
    hub.replies.save = { body: { submissionId: "2" } };
    await openPage();

    // Assert
    expect(model().data).toEqual({ name: "Ada" });
    await waitFor(() => expect(sentTo("save")).toHaveLength(1));
    expect(sentTo("save")[0].body).toMatchObject({
      submissionData: { jsonData: JSON.stringify({ name: "Ada" }) },
    });
    expect(sentTo("save")[0].body?.shown).toEqual({
      submissionId: "2",
      isKept: false,
    });
    expect(sessionStorage).toHaveLength(0);
  });

  it("shows the screen when finishing is refused", async () => {
    // Arrange
    await openPage(RESPONSE);
    hub.replies.save = refused("submission_token_invalid");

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
    // The page listens to the survey only after it shows, and a link's page sends no open to wait for.
    await waitFor(() => expect(model().onComplete.isEmpty).toBe(false));
    hub.replies.save = refused(code);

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
    hub.replies.save = refused("submission_token_invalid");
    hub.replies.open = refused("submission_token_invalid");

    // Act
    render(page(RESPONSE));

    // Assert
    expect((await screen.findByRole("alert")).textContent).toMatch(
      /has expired/,
    );
    expect(hub.sent[0].body?.shown).toEqual({
      submissionId: "1",
      isKept: true,
    });
  });

  it.each([
    ["submission_ended", /already submitted/, "Start a new response"],
    ["submission_replaced", /newer response/, "Open the newer response"],
  ])(
    "says what happened for %s, and carries nothing",
    async (code, text, action) => {
      // Arrange
      await openPage(RESPONSE);
      hub.replies.save = refused(code);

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

  describe("when a personal link was opened in the same browser since", () => {
    it.each([{ submission: RESPONSE }, { submission: undefined }])(
      "points to that link and offers no button: $submission",
      async ({ submission }) => {
        // Arrange
        if (!submission) hub.replies.open = { body: { submissionId: "7" } };
        await openPage(submission, { limitOnePerUser: true });
        hub.replies.save = refused("submission_replaced_by_link");

        // Act
        act(() => model().setValue("name", "Ada"));

        // Assert
        const { textContent } = await screen.findByRole("alert");
        expect(textContent).toMatch(/can't save your answers anymore/);
        expect(textContent).toMatch(/personal link to this form was opened/);
        expect(textContent).toMatch(/last changes on this page were not saved/);
        expect(textContent).not.toMatch(/newer response|per person|filled in/);
        expect(screen.queryByTestId("survey")).toBeNull();
        expect(screen.queryByRole("button")).toBeNull();
        expect(sessionStorage).toHaveLength(0);
      },
    );

    it("says so for a page whose opening was not recorded", async () => {
      // Arrange
      hub.replies.open = { status: 500, body: {} };
      await openPage();
      hub.replies.save = refused("submission_replaced_by_link");

      // Act
      act(() => model().setValue("name", "Ada"));

      // Assert
      const { textContent } = await screen.findByRole("alert");
      expect(textContent).toMatch(/personal link to this form was opened/);
      expect(screen.queryByRole("button")).toBeNull();
      expect(sentTo("save")[0].body?.shown).toBeNull();
    });

    it.each([
      ["submission_token_invalid", "Start a new response"],
      ["submission_replaced", "Open the newer response"],
    ])(
      "says so when a button that was already there is pressed: %s",
      async (code, name) => {
        // Arrange
        await openPage(RESPONSE);
        hub.replies.save = refused(code);
        act(() => model().setValue("name", "Ada"));
        const button = await screen.findByRole("button", { name });
        hub.replies.state = { body: { code: "submission_replaced_by_link" } };

        // Act
        fireEvent.click(button);

        // Assert
        await screen.findByText(/personal link to this form was opened/);
        expect(screen.queryByRole("button")).toBeNull();
        expect(reloadPage).not.toHaveBeenCalled();
        expect(sessionStorage).toHaveLength(0);
      },
    );

    it("takes the focus to the new screen when a button is pressed", async () => {
      // Arrange
      vi.mocked(document.hasFocus).mockReturnValue(true);
      await openPage(RESPONSE);
      hub.replies.save = refused("submission_replaced");
      act(() => model().setValue("name", "Ada"));
      const button = await screen.findByRole("button");
      button.focus();
      hub.replies.state = { body: { code: "submission_replaced_by_link" } };

      // Act
      fireEvent.click(button);

      // Assert
      const next = await screen.findByRole("group", { name: /personal link/ });
      // The focus moves in an effect, which can run after the screen is there.
      await waitFor(() => expect(document.activeElement).toBe(next));
    });

    it("still says that the response is submitted, and offers no button", async () => {
      // Arrange
      await openPage(RESPONSE, { limitOnePerUser: true });
      hub.replies.save = refused("submission_ended_before_link");

      // Act
      act(() => model().setValue("name", "Ada"));

      // Assert
      const { textContent } = await screen.findByRole("alert");
      expect(textContent).toMatch(/already submitted/);
      expect(textContent).toMatch(/last changes on this page were not saved/);
      expect(textContent).not.toMatch(
        /can't save|personal link|another browser|new response|per person/,
      );
      expect(screen.queryByTestId("survey")).toBeNull();
      expect(screen.queryByRole("button")).toBeNull();
    });

    it.each([
      // The browser's cookie says that the response is finished.
      ["submission_ended", "submission_ended_before_link"],
      ["submission_token_invalid", "submission_ended_before_link"],
      ["submission_replaced", "submission_ended_before_link"],
      // It was finished on another device: only this page knows.
      ["submission_ended", "submission_replaced_by_link"],
    ])(
      "takes the button away and says that the response is submitted: %s, then %s",
      async (before, after) => {
        // Arrange
        vi.mocked(document.hasFocus).mockReturnValue(true);
        await openPage(RESPONSE);
        hub.replies.save = refused(before);
        act(() => model().setValue("name", "Ada"));
        const button = await screen.findByRole("button");
        button.focus();
        hub.replies.state = { body: { code: after } };

        // Act
        fireEvent.click(button);

        // Assert
        await waitFor(() => expect(screen.queryByRole("button")).toBeNull());
        const next = screen.getByRole("group", { name: /already submitted/ });
        // The focus moves in an effect, which can run after the screen is there.
        await waitFor(() => expect(document.activeElement).toBe(next));
        expect(next.textContent).toMatch(/last changes .* were not saved/);
        expect(next.textContent).not.toMatch(/personal link|new(er)? response/);
        expect(reloadPage).not.toHaveBeenCalled();
        expect(sessionStorage).toHaveLength(0);
      },
    );

    it.each([
      ["on return", "submission_ended_before_link"],
      ["when a button is pressed", "submission_ended"],
    ])("does not doubt a Submit that arrived: %s", async (_when, code) => {
      // Arrange
      await openPage(RESPONSE);
      vi.mocked(fetch).mockRejectedValueOnce(new TypeError("Failed to fetch"));
      await act(async () => {
        model().completeLastPage();
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
      hub.replies.state = { body: { code } };

      // Act
      await comeBack();
      const button = screen.queryByRole("button");
      hub.replies.state = { body: { code: "submission_ended_before_link" } };
      if (button) fireEvent.click(button);

      // Assert
      await waitFor(() => expect(screen.queryByRole("button")).toBeNull());
      const { textContent } = await screen.findByRole("alert");
      expect(textContent).toMatch(/already submitted/);
      expect(textContent).not.toMatch(/may already|outside this page/);
    });

    it("asks once however often the button is pressed, and loads when the check fails", async () => {
      // Arrange
      await openPage(RESPONSE);
      hub.replies.save = refused("submission_replaced");
      act(() => model().setValue("name", "Ada"));
      const button = await screen.findByRole("button");
      const asked = vi.mocked(fetch).mock.calls.length;
      let fail: (error: Error) => void = () => {};
      vi.mocked(fetch).mockImplementationOnce(
        () => new Promise((_, reject) => (fail = reject)),
      );

      // Act
      fireEvent.click(button);
      fireEvent.click(button);

      // Assert
      await waitFor(() => expect(button).toHaveProperty("disabled", true));
      expect(vi.mocked(fetch).mock.calls).toHaveLength(asked + 1);
      expect(vi.mocked(fetch).mock.lastCall?.[1]?.signal).toBeTruthy();
      expect(reloadPage).not.toHaveBeenCalled();

      // Act
      await act(async () => fail(new TypeError("Failed to fetch")));

      // Assert
      await waitFor(() => expect(reloadPage).toHaveBeenCalledTimes(1));
    });

    it("says so on return, before the person types", async () => {
      // Arrange
      await openPage(RESPONSE);
      hub.replies.state = { body: { code: "submission_replaced_by_link" } };

      // Act
      await comeBack();

      // Assert
      const { textContent } = await screen.findByRole("alert");
      expect(textContent).toMatch(/personal link to this form was opened/);
      expect(textContent).not.toMatch(/not saved/);
      expect(screen.queryByRole("button")).toBeNull();
    });

    it("offers nothing after a Submit that may have arrived", async () => {
      // Arrange
      await openPage(RESPONSE);
      vi.mocked(fetch).mockRejectedValueOnce(new TypeError("Failed to fetch"));
      await act(async () => {
        model().completeLastPage();
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
      hub.replies.state = { body: { code: "submission_replaced_by_link" } };

      // Act
      await comeBack();

      // Assert
      const { textContent } = await screen.findByRole("alert");
      expect(textContent).toMatch(/may already be submitted/);
      expect(textContent).toMatch(/personal link to this form was opened/);
      expect(screen.queryByRole("button")).toBeNull();
    });
  });

  it("knows the response that the page itself opened", async () => {
    // Arrange
    hub.replies.open = { body: { submissionId: "7" } };
    await openPage();

    // Act
    act(() => {
      model().setValue("name", "Ada");
    });

    // Assert
    await waitFor(() => expect(sentTo("save")).toHaveLength(1));
    expect(sentTo("save")[0].body?.shown).toEqual({
      submissionId: "7",
      isKept: false,
    });
  });

  it("fills no answers into a response that is already there, and forgets them", async () => {
    // Arrange
    sessionStorage.setItem(
      `endatix-carried-answers:${FORM}`,
      JSON.stringify({
        keptAt: Date.now(),
        person: "anonymous",
        link: "[]",
        answers: { name: { type: "text:text", value: "Ada" } },
        variables: { src: "1" },
      }),
    );

    // Act
    await openPage({ ...RESPONSE, jsonData: JSON.stringify({ name: "Bo" }) });

    // Assert
    expect(model().data).toEqual({ name: "Bo" });
    expect(model().getVariable("src")).toBeUndefined();
    expect(sessionStorage).toHaveLength(0);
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
    hub.sent = [];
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
    expect(hub.sent.map(({ path }) => path)).toEqual(["save"]);
  });

  it("promises no carried answers when one person may give one response", async () => {
    // Arrange
    await openPage(RESPONSE, { limitOnePerUser: true });
    hub.replies.save = refused("submission_token_invalid");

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

  it.each([
    { limitOnePerUser: false, person: "anonymous" },
    { limitOnePerUser: true, person: "ada" },
  ])(
    "leads to the sign-in, with the link's values, and promises nothing else: $person",
    async (options) => {
      // Arrange
      window.history.replaceState(null, "", "/share/42?src=partner&n=1");
      await openPage(RESPONSE, options);
      hub.replies.save = refused("submission_sign_in_required");

      // Act
      act(() => model().setValue("name", "Ada"));

      // Assert
      const { textContent } = await screen.findByRole("alert");
      expect(textContent).toMatch(/Sign in again to continue/);
      expect(textContent).toMatch(/last changes on this page were not saved/);
      expect(textContent).toMatch(/isn't yours, load this page again/);
      expect(textContent).not.toMatch(
        /expired|too long|filled in|per person|starts empty/,
      );
      expect(screen.queryByRole("button")).toBeNull();
      expect(
        screen.getByRole("link", { name: "Sign in" }).getAttribute("href"),
      ).toBe("/signin?returnUrl=%2Fshare%2F42%3Fsrc%3Dpartner%26n%3D1");
      expect(sessionStorage).toHaveLength(0);
    },
  );

  describe("opened through a personal link", () => {
    const LINK_RESPONSE = {
      ...RESPONSE,
      personalization: { source: "link", variables: {} },
    };
    const STOPPED = /can't save your answers anymore.*latest invitation/;

    it.each([
      "token_revoked",
      "token_expired",
      "invalid_access_token",
      "submission_token_invalid",
      // Another link, opened in this browser.
      "submission_replaced",
      "submission_replaced_by_link",
      "submission_sign_in_required",
    ])("points to the link once a save is refused: %s", async (code) => {
      // Arrange
      await openPage(LINK_RESPONSE, { limitOnePerUser: true });
      hub.replies.save = refused(code);

      // Act
      act(() => model().setValue("name", "Ada"));

      // Assert
      const { textContent } = await screen.findByRole("alert");
      expect(textContent).toMatch(STOPPED);
      expect(textContent).toMatch(/last changes on this page were not saved/);
      expect(textContent).not.toMatch(/new response|per person|filled in/);
      expect(screen.queryByTestId("survey")).toBeNull();
      expect(screen.queryByRole("button")).toBeNull();
      expect(sessionStorage).toHaveLength(0);
    });

    it("says so on return, before the person types", async () => {
      // Arrange
      await openPage(LINK_RESPONSE);
      hub.replies.state = { body: { code: "token_revoked" } };

      // Act
      await comeBack();

      // Assert
      const { textContent } = await screen.findByRole("alert");
      expect(textContent).toMatch(STOPPED);
      expect(textContent).not.toMatch(/not saved/);
    });

    it("says so instead of thanking when Submit is refused", async () => {
      // Arrange
      await openPage(LINK_RESPONSE);
      hub.replies.save = refused("token_revoked");

      // Act
      act(() => {
        model().completeLastPage();
      });

      // Assert
      expect((await screen.findByRole("alert")).textContent).toMatch(STOPPED);
    });

    it.each([
      "submission_ended",
      // Another link was opened in this browser too.
      "submission_ended_before_link",
    ])("offers no new response when this one is finished: %s", async (code) => {
      // Arrange
      await openPage(LINK_RESPONSE);
      hub.replies.save = refused(code);

      // Act
      act(() => model().setValue("name", "Ada"));

      // Assert
      const { textContent } = await screen.findByRole("alert");
      expect(textContent).toMatch(/already submitted/);
      expect(textContent).toMatch(/last changes on this page were not saved/);
      expect(textContent).not.toMatch(/new response/);
      expect(screen.queryByRole("button")).toBeNull();
    });

    it("offers nothing after a Submit that may have arrived", async () => {
      // Arrange
      await openPage(LINK_RESPONSE);
      vi.mocked(fetch).mockRejectedValueOnce(new TypeError("Failed to fetch"));
      await act(async () => {
        model().completeLastPage();
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
      hub.replies.state = { body: { code: "token_revoked" } };

      // Act
      await comeBack();

      // Assert
      expect((await screen.findByRole("alert")).textContent).toMatch(
        /may already be submitted/,
      );
      expect(screen.queryByRole("button")).toBeNull();
    });

    it("leaves a page with a token in its address to its own message", async () => {
      // Arrange
      await openPage(LINK_RESPONSE, { token: "1.1.s.signature" });
      hub.replies.save = refused("token_revoked");

      // Act
      act(() => model().setValue("name", "Ada"));
      await waitFor(() => expect(sentTo("save")).toHaveLength(1));
      await comeBack();

      // Assert
      expect(sentTo("state")).toHaveLength(0);
      expect(screen.getByTestId("survey")).toBeTruthy();
      expect(screen.queryByRole("alert")).toBeNull();
    });

    it("keeps the form when a save fails for another reason", async () => {
      // Arrange
      await openPage(LINK_RESPONSE);
      hub.replies.save = { status: 500, body: {} };

      // Act
      act(() => model().setValue("name", "Ada"));
      await waitFor(() => expect(sentTo("save")).toHaveLength(1));

      // Assert
      expect(screen.getByTestId("survey")).toBeTruthy();
      expect(screen.queryByRole("alert")).toBeNull();
    });
  });

  describe("a new response", () => {
    const answer = async (value: string) => {
      const before = sentTo("save").length;
      await act(async () => {
        model().setValue("name", value);
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
      await waitFor(() => expect(sentTo("save")).toHaveLength(before + 1));
      return sentTo("save").at(-1)?.body?.shown;
    };
    const created = ok({ isKept: undefined });

    it("is not taken for kept because it was opened: the browser may have lost the cookie", async () => {
      // Arrange
      hub.replies.open = created;
      await openPage();

      // Act & Assert
      expect(await answer("Ada")).toEqual({ submissionId: "1", isKept: false });
      expect(sentTo("state")).toHaveLength(0);
      expect(await answer("Bo")).toEqual({ submissionId: "1", isKept: true });
    });

    it("that the first save made is asked for once, so that it is not replaced after its cookie expires", async () => {
      // Arrange
      hub.replies.open = { status: 500, body: {} };
      hub.replies.save = created;
      hub.replies.state = { body: { isKept: true } };
      await openPage();

      // Act
      await answer("Ada");
      const second = await answer("Bo");
      await answer("Cy");

      // Assert
      expect(sentTo("state")).toHaveLength(1);
      expect(second).toEqual({ submissionId: "1", isKept: true });
    });

    it("stays unproven when the browser does not send its cookie back", async () => {
      // Arrange
      hub.replies.open = { status: 500, body: {} };
      hub.replies.save = created;
      await openPage();

      // Act
      await answer("Ada");

      // Assert
      expect(await answer("Bo")).toEqual({ submissionId: "1", isKept: false });
      expect(sentTo("state")).toHaveLength(1);
      expect(screen.getByTestId("survey")).toBeTruthy();
    });
  });
});
