// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PostHogProvider } from "../provider";

const pathname = vi.hoisted(() => ({ value: "/" }));
const init = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({ usePathname: () => pathname.value }));
vi.mock("../client", () => ({ initPostHog: init }));
vi.mock("../pageview", () => ({ PostHogPageView: () => null }));
vi.mock("../user-identity", () => ({ PostHogUserIdentity: () => null }));
vi.mock("../../shared/config", () => ({
  createPostHogConfig: () => ({ enabled: true }),
  isPostHogEnabled: () => true,
  isDebugMode: () => false,
}));

const renderAt = (path: string) => {
  pathname.value = path;
  render(
    <PostHogProvider>
      <p>page</p>
    </PostHogProvider>,
  );
};

beforeEach(() => init.mockReset());

describe("PostHogProvider", () => {
  it("records nothing on the staff preview of a form", () => {
    // Act
    renderAt("/share/7/preview");

    // Assert
    expect(init).not.toHaveBeenCalled();
    expect(screen.getByText("page")).toBeTruthy();
  });

  it("still records the shared form", () => {
    // Act
    renderAt("/share/7");

    // Assert
    expect(init).toHaveBeenCalled();
  });
});
