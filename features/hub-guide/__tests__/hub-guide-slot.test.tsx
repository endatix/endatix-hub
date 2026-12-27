import { describe, expect, it, vi } from "vitest";
import { HubGuideSlot } from "../hub-guide-slot";

vi.mock("../read-hub-guide.server", () => ({
  readHubGuide: async () => null,
}));
vi.mock("../hub-guide-provider", () => ({ HubGuideProvider: vi.fn() }));

describe("HubGuideSlot", () => {
  it("sends no release text to the browser with a page", () => {
    // Arrange
    const release = { edition: 1, major: true, pages: [{ title: "Text" }] };

    // Act
    const slot = HubGuideSlot({
      session: null,
      releases: [release],
      children: null,
    });

    // Assert
    expect(slot.props.releases).toEqual([{ edition: 1, major: true }]);
  });
});
