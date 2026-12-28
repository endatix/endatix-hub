import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FORM,
  hub,
  model,
  openPage,
  page,
  refused,
  reloadPage,
  restorePage,
  sentTo,
  stubPage,
} from "./ended-page.harness";

const KEY = `endatix-carried-answers:${FORM}`;
const NEW = { body: { submissionId: "2" } };
const keepAda = () =>
  sessionStorage.setItem(
    KEY,
    JSON.stringify({
      keptAt: Date.now(),
      person: "anonymous",
      link: "[]",
      answers: { name: { type: "text:text", value: "Ada" } },
      variables: {},
    }),
  );

describe("SurveyComponent when the response for kept answers can't be opened", () => {
  beforeEach(() => {
    stubPage();
    keepAda();
  });
  afterEach(restorePage);

  it("says so and keeps the answers, and fills them in once it opens", async () => {
    // Arrange
    hub.replies.open = { status: 429, body: { title: "Too many requests" } };

    // Act
    const { unmount } = render(page());

    // Assert
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/couldn't open a new response/);
    expect(alert.textContent).toMatch(/answers are still here/);
    expect(screen.queryByTestId("survey")).toBeNull();
    expect(sentTo("open")).toHaveLength(1);
    expect(sentTo("save")).toHaveLength(0);

    // Act: long after the answers would have been too old
    vi.setSystemTime(Date.now() + 30 * 60_000);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reloadPage).toHaveBeenCalledOnce();
    unmount();
    hub.sent = [];
    hub.replies.open = NEW;
    hub.replies.save = NEW;
    await openPage();

    // Assert
    expect(model().data).toEqual({ name: "Ada" });
    await waitFor(() => expect(sentTo("save")).toHaveLength(1));
    expect(sessionStorage).toHaveLength(0);
  });

  it("still finds the answers when the person loads the page again", async () => {
    // Arrange
    hub.replies.open = refused("anything");
    const { unmount } = render(page());
    await screen.findByRole("alert");
    unmount();
    hub.sent = [];
    hub.replies.open = NEW;

    // Act
    await openPage();

    // Assert
    expect(model().data).toEqual({ name: "Ada" });
  });

  it("stops waiting for an answer that never comes", async () => {
    // Arrange
    const limit = new AbortController();
    const timeout = vi
      .spyOn(AbortSignal, "timeout")
      .mockReturnValue(limit.signal);
    vi.mocked(fetch).mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Timed out", "TimeoutError")),
          );
        }),
    );
    render(page());
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(screen.queryByRole("alert")).toBeNull();

    // Act
    limit.abort();

    // Assert
    await screen.findByRole("alert");
    expect(timeout).toHaveBeenCalledWith(15_000);
    expect(sessionStorage.getItem(KEY)).not.toBeNull();
  });

  it("opens the form as before when no answers were kept", async () => {
    // Arrange
    sessionStorage.clear();
    hub.replies.open = { status: 429, body: { title: "Too many requests" } };

    // Act
    await openPage();

    // Assert
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("forgets the answers when the browser already holds a response", async () => {
    // Act: the open names a response that is there already
    render(page());

    // Assert: the page loads again to show it
    await waitFor(() => expect(reloadPage).toHaveBeenCalled());
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });
});
