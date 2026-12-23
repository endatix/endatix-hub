import { describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/hub/v0/hub-guide/route";
import { readHubGuide } from "@/features/hub-guide/read-hub-guide.server";

const SESSION = { accessToken: "token" };
vi.mock("@/auth", () => ({ auth: async () => SESSION }));
vi.mock("@/features/hub-guide/read-hub-guide.server", () => ({
  readHubGuide: vi.fn(),
}));

describe("GET /api/hub/v0/hub-guide", () => {
  it("answers the signed-in person's guide, and nothing keeps it", async () => {
    // Arrange
    const guide = {
      seenEdition: 0,
      canEditForms: true,
      checklist: null,
      canGetStarted: true,
    };
    vi.mocked(readHubGuide).mockResolvedValue(guide);

    // Act
    const response = await GET();

    // Assert
    expect(readHubGuide).toHaveBeenCalledWith(SESSION);
    expect(await response.json()).toEqual(guide);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });
});
