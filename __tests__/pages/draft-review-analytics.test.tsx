import { render } from "@testing-library/react";
import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";
import proxy from "@/proxy";
import { toAuthRedirectUrl } from "@/features/auth/utils";
import { PostHogPageView } from "@/features/analytics/posthog/client/pageview";

const { trackEvent, search } = vi.hoisted(() => ({ trackEvent: vi.fn(), search: vi.fn() }));
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("next/navigation", () => ({ usePathname: () => "/signin", useSearchParams: search }));
vi.mock("@/features/analytics/posthog", () => ({ useTrackEvent: () => ({ trackEvent }) }));

it("retains the real review redirect for sign-in and omits it from sign-in page views", async () => {
  const path = "/forms/42/draft-reviews/3aa8db09-8e1c-45d9-9b99-bc0938adc3cc";
  const response = await proxy(new NextRequest(`https://fixture.test${path}`));
  const signIn = new URL(response.headers.get("Location")!);
  search.mockReturnValue(signIn.searchParams);
  render(<PostHogPageView />);
  expect(signIn.pathname).toBe("/signin");
  expect(toAuthRedirectUrl(signIn.searchParams.get("returnUrl")!)).toBe(path);
  expect(trackEvent).not.toHaveBeenCalled();
});

it("still tracks a sign-in without a review destination or referrer", () => {
  search.mockReturnValue(new URLSearchParams({ returnUrl: "/forms" }));
  render(<PostHogPageView />);
  expect(trackEvent).toHaveBeenCalledWith("$pageview", expect.objectContaining({ path: "/signin" }));
});
