import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SidebarProvider } from "@/components/ui/sidebar";
import { HubGuideProvider } from "@/features/hub-guide";
import type { HubGuide } from "@/features/hub-guide";
import { BrandProvider } from "@/lib/branding/brand-provider";
import { Result } from "@/lib/result";
import { packBrand } from "@/test/pack-brand";
import { stubResizeObserver } from "@/test/stubs/resize-observer";
import type { Release } from "../types";
import WhatsNewDialog from "../ui/whats-new-dialog";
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
vi.mock("@/features/hub-guide/change-hub-guide.action", () => ({
  changeHubGuideAction: vi.fn(async () => Result.success(undefined)),
}));
const location = vi.hoisted(() => ({ pathname: "/forms" }));
vi.mock("next/navigation", () => ({ usePathname: () => location.pathname }));
vi.mock("@/lib/utils/hooks/use-media-query.hook", () => ({
  useMediaQuery: () => true,
  useIsMobile: () => false,
}));

function Hub({
  guide,
  hasMenu = true,
}: Readonly<{ guide: Promise<HubGuide | null>; hasMenu?: boolean }>) {
  return (
    <BrandProvider brand={BRAND}>
      <SidebarProvider>
        <HubGuideProvider guide={guide} releases={content.releases}>
          {hasMenu && (
            <>
              <WhatsNewMenuItem />
              <WhatsNewTour />
            </>
          )}
        </HubGuideProvider>
      </SidebarProvider>
    </BrandProvider>
  );
}

async function renderHub(
  record: HubGuide | null,
  releases: Release[] = [SAMPLE_MAJOR],
) {
  content.releases = releases;
  const guide = Promise.resolve(record);
  const view = await act(async () => render(<Hub guide={guide} />));
  return {
    rerender: (hasMenu = true) =>
      act(async () => view.rerender(<Hub guide={guide} hasMenu={hasMenu} />)),
  };
}

const AUTHOR = {
  seenEdition: 0,
  canEditForms: true,
  checklist: null,
  canGetStarted: true,
};
const READER = { ...AUTHOR, canEditForms: false };
const entry = () => screen.queryByRole("button", { name: /^What's new/ });
const button = (name: string) => screen.getByRole("button", { name });

describe("What's new", () => {
  beforeEach(() => {
    location.pathname = "/forms";
    document.body.innerHTML = "";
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
    expect(document.activeElement?.textContent).toBe("Saving");
    expect(document.querySelector("[data-slot=whats-new-unread]")).toBeNull();
  });

  it("waits for the next page while something else is open", async () => {
    // Arrange
    document.body.innerHTML = '<div role="dialog" id="other"></div>';
    const { rerender } = await renderHub(AUTHOR);
    const openedOver = screen.queryByRole("dialog", { name: /^What's new/ });

    // Act
    document.getElementById("other")?.remove();
    location.pathname = "/folders";
    await rerender();

    // Assert
    expect(openedOver).toBeNull();
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });

  it("focuses the menu button when nothing had the focus before", async () => {
    // Arrange
    const trigger = document.createElement("button");
    trigger.dataset.sidebar = "trigger";
    document.body.append(trigger);
    await renderHub(AUTHOR);
    const dialog = await screen.findByRole("dialog");

    // Act
    fireEvent.keyDown(dialog, { key: "Escape" });

    // Assert
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("stays closed after leaving for a page without the menu", async () => {
    // Arrange
    const { rerender } = await renderHub(AUTHOR);
    await screen.findByRole("dialog");

    // Act
    await rerender(false);
    await rerender();

    // Assert
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(entry()).toBeTruthy();
  });

  it("only marks the entry unread for someone who cannot edit forms", async () => {
    // Act
    await renderHub(READER);

    // Assert
    const dot = document.querySelector("[data-slot=whats-new-unread]");
    // The collapsed menu shows only the first child, and no text.
    expect(entry()?.firstElementChild?.contains(dot)).toBe(true);
    expect(entry()?.getAttribute("aria-label")).toBe("What's new, unread");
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
    await renderHub(AUTHOR, []);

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
    await renderHub(AUTHOR, [SAMPLE_MAJOR, SAMPLE_SMALL]);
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

  it("starts at the first page when it reopens with fewer pages before it has closed", async () => {
    // Arrange
    const next = {
      ...SAMPLE_MAJOR,
      edition: SAMPLE_MAJOR.edition + 1,
      version: "0.9.9",
    };
    content.releases = [SAMPLE_MAJOR, next];
    const dialog = (seenBefore: number) => (
      <BrandProvider brand={BRAND}>
        <WhatsNewDialog open seenBefore={seenBefore} onClose={vi.fn()} />
      </BrandProvider>
    );
    const { rerender } = render(dialog(0));
    for (let page = 1; page < 4; page++) fireEvent.click(button("Next"));
    const lastPage = screen.getByRole("dialog").textContent;

    // Act
    rerender(dialog(next.edition));

    // Assert
    expect(lastPage).toContain("4 of 4");
    expect(screen.getByRole("dialog").textContent).toContain("1 of 2");
  });
});
