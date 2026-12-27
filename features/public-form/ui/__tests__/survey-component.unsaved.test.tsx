import {
  cleanup,
  act,
  fireEvent,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FORM,
  model,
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
});
