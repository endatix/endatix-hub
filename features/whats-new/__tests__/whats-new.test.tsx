import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SidebarProvider } from "@/components/ui/sidebar";
import { HubGuideProvider } from "@/features/hub-guide/hub-guide-provider";
import type { HubGuide } from "@/features/hub-guide/types";
import { BrandProvider } from "@/lib/branding/brand-provider";
import { Result } from "@/lib/result";
import { packBrand } from "@/test/pack-brand";
import { stubResizeObserver } from "@/test/stubs/resize-observer";
import type { Release } from "../types";
import { WhatsNewMenuItem } from "../ui/whats-new-menu-item";
import { WhatsNewTour } from "../ui/whats-new-tour";
import { SAMPLE_MAJOR, SAMPLE_SMALL } from "./sample-releases";

const BRAND = packBrand();
const content = vi.hoisted(() => ({ releases: [] as Release[] }));

vi.mock("../releases", () => ({
  get RELEASES() {
    return content.releases;
  },
}));
vi.mock("@/features/hub-guide/record-seen-edition.action", () => ({
  recordSeenEditionAction: vi.fn(async () => Result.success(undefined)),
}));
vi.mock("@/lib/utils/hooks/use-media-query.hook", () => ({
  useMediaQuery: () => true,
  useIsMobile: () => false,
}));

async function renderHub(
  guide: HubGuide | null,
  { releases = [SAMPLE_MAJOR], inDesigner = false } = {},
) {
  content.releases = releases;
  await act(async () =>
    render(
      <BrandProvider brand={BRAND}>
        <SidebarProvider>
          <HubGuideProvider guide={Promise.resolve(guide)} releases={releases}>
            {!inDesigner && (
              <>
                <WhatsNewMenuItem />
                <WhatsNewTour />
              </>
            )}
          </HubGuideProvider>
        </SidebarProvider>
      </BrandProvider>,
    ),
  );
}

const AUTHOR = { seenEdition: 0, canEditForms: true };
const READER = { seenEdition: 0, canEditForms: false };
const entry = () => screen.queryByRole("button", { name: /^What's new/ });
const button = (name: string) => screen.getByRole("button", { name });

describe("What's new", () => {
  beforeEach(() => {
    content.releases = [];
    stubResizeObserver();
  });

  it("opens by itself for an author, and leaves nothing unread", async () => {
    // Act
    await renderHub(AUTHOR);

    // Assert
    const dialog = await screen.findByRole("dialog", {
      name: `What's new in ${BRAND.shortName} 0.9.1`,
    });
    expect(dialog.textContent).toContain("1 of 2");
    expect(document.querySelector("[data-slot=whats-new-unread]")).toBeNull();
  });

  it("only marks the entry unread for someone who cannot edit forms", async () => {
    // Act
    await renderHub(READER);

    // Assert
    expect(entry()?.textContent).toBe("What's new, unread");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens from the entry when this session has no record", async () => {
    // Arrange
    await renderHub(null);

    // Act
    fireEvent.click(button("What's new"));

    // Assert
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  it("shows nothing while no release has news", async () => {
    // Act
    await renderHub(AUTHOR, { releases: [] });

    // Assert
    expect(entry()).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("goes through the pages and back, with the focus on the page's title", async () => {
    // Arrange
    await renderHub(AUTHOR);
    await screen.findByRole("dialog");
    const hadBack = screen.queryByRole("button", { name: "Back" }) !== null;

    // Act
    fireEvent.click(button("Next"));
    const second = document.activeElement?.textContent;
    fireEvent.click(button("Back"));
    const first = document.activeElement?.textContent;

    // Assert
    expect(hadBack).toBe(false);
    expect([second, first]).toEqual(["Publishing", "Saving"]);
  });

  it("shows skipped releases in one dialog, newest first", async () => {
    // Arrange
    await renderHub(AUTHOR, { releases: [SAMPLE_MAJOR, SAMPLE_SMALL] });
    const dialog = await screen.findByRole("dialog");
    const first = dialog.textContent;

    // Act
    fireEvent.click(button("Next"));

    // Assert
    expect(first).toContain("0.9.2");
    expect(first).toContain("1 of 3");
    expect(dialog.textContent).toContain("0.9.1");
  });

  it("closes from the first page and returns the focus to the entry", async () => {
    // Arrange
    await renderHub(null);
    const opener = button("What's new");
    opener.focus();
    fireEvent.click(opener);
    await screen.findByRole("dialog");

    // Act
    fireEvent.click(screen.getAllByText("Close")[0]);

    // Assert
    await waitFor(() => expect(document.activeElement).toBe(opener));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
