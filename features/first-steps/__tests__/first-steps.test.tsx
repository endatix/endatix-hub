import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  Sidebar,
  SidebarMenu,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { registerOpenCreateFormSheet } from "@/features/forms/use-cases/create-form/open-sheet";
import { HubGuideProvider, type FirstStep } from "@/features/hub-guide";
import { changeHubGuideAction } from "@/features/hub-guide/change-hub-guide.action";
import { Result } from "@/lib/result";
import { stubResizeObserver } from "@/test/stubs/resize-observer";
import {
  FirstStepsMenuGroup,
  FirstStepsOnFormsPage,
  GetStartedMenuItem,
} from "..";

const page = vi.hoisted(() => ({
  pathname: "/forms",
  isMobile: false,
  push: vi.fn(),
  toastError: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => page.pathname,
  useRouter: () => ({ push: page.push }),
}));
vi.mock("@/lib/utils/hooks/use-media-query.hook", () => ({
  useIsMobile: () => page.isMobile,
}));
vi.mock("@/components/ui/toast", () => ({ toast: { error: page.toastError } }));
vi.mock("@/features/hub-guide/change-hub-guide.action", () => ({
  changeHubGuideAction: vi.fn(),
}));

const STEPS: FirstStep[] = [
  { step: "CreateForm", done: false },
  { step: "PublishForm", done: false },
  { step: "AddResponse", done: false },
  { step: "InviteTeammate", done: false },
];
const stepsWith = (step: FirstStep["step"], change: Partial<FirstStep>) =>
  STEPS.map((each) => (each.step === step ? { ...each, ...change } : each));

function Menu() {
  const { setOpen, setOpenMobile } = useSidebar();
  return (
    <>
      <button onClick={() => setOpen(false)}>collapse</button>
      <button onClick={() => setOpenMobile(true)}>open on phone</button>
      <Sidebar collapsible="icon">
        <FirstStepsMenuGroup />
        <SidebarMenu>
          <GetStartedMenuItem />
        </SidebarMenu>
      </Sidebar>
      <SidebarTrigger />
      <FirstStepsOnFormsPage />
    </>
  );
}

const guideWith = (checklist: FirstStep[] | null) => ({
  seenEdition: 0,
  canEditForms: true,
  checklist,
  canGetStarted: true,
});
async function renderHub(checklist: FirstStep[] | null) {
  const guide = Promise.resolve(guideWith(checklist));
  await act(async () =>
    render(
      <SidebarProvider>
        <HubGuideProvider guide={guide} releases={[]}>
          <Menu />
        </HubGuideProvider>
      </SidebarProvider>,
    ),
  );
}
const list = () => screen.queryByRole("region", { name: /^Get started/ });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const click = (name: string | RegExp) =>
  act(async () => fireEvent.click(button(name)));

describe("the first steps in the menu", () => {
  beforeEach(() => {
    document.cookie = "first_steps_expanded=; max-age=0";
    page.pathname = "/forms";
    page.isMobile = false;
    page.push.mockReset();
    page.toastError.mockReset();
    stubResizeObserver();
    vi.mocked(changeHubGuideAction).mockResolvedValue(
      Result.success(undefined),
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json(guideWith(STEPS))),
    );
  });

  it("leads to where each step is done", async () => {
    // Act
    await renderHub(stepsWith("AddResponse", { formId: "42" }));

    // Assert
    const links = screen
      .getAllByRole("link")
      .map((link) => [link.textContent, link.getAttribute("href")]);
    expect(links).toEqual([
      ["Publish your form", "/forms"],
      ["Add a sample response", "/forms/42/submissions"],
      ["Invite a teammate", "/settings/organization/users"],
    ]);
  });

  it("ticks a step that is done, which then leads nowhere", async () => {
    // Act
    await renderHub(stepsWith("PublishForm", { done: true }));

    // Assert
    expect(list()?.textContent).toContain("1 of 4");
    expect(list()?.textContent).toContain("Publish your form, done");
    expect(
      screen.queryByRole("link", { name: "Publish your form" }),
    ).toBeNull();
  });

  it("says why a sample response cannot be added yet", async () => {
    // Act
    await renderHub(STEPS);

    // Assert
    expect(
      screen.queryByRole("link", { name: "Add a sample response" }),
    ).toBeNull();
    expect(list()?.textContent).toContain(
      "You need a published form that is open.",
    );
  });

  it("opens the create sheet of this page, or goes to the forms for it", async () => {
    // Arrange
    await renderHub(STEPS);
    const open = vi.fn();
    const unregister = registerOpenCreateFormSheet(open);

    // Act
    await click("Create a form");
    const pushedHere = page.push.mock.calls.length;
    unregister();
    await click("Create a form");
    registerOpenCreateFormSheet(open)();

    // Assert
    expect(pushedHere).toBe(0);
    expect(page.push).toHaveBeenCalledExactlyOnceWith("/forms");
    expect(open).toHaveBeenCalledTimes(2);
  });

  it("says when everything is done, also collapsed, and records that it was seen", async () => {
    // Arrange
    document.cookie = "first_steps_expanded=false";

    // Act
    await renderHub(STEPS.map((step) => ({ ...step, done: true })));

    // Assert
    expect(screen.getByRole("status").textContent).toContain("All done");
    expect(changeHubGuideAction).toHaveBeenCalledExactlyOnceWith({
      checklistDismissed: true,
    });
  });

  it("comes back from the lower group after it was dismissed, and the focus follows", async () => {
    // Arrange
    await renderHub(STEPS);

    // Act
    await click("Dismiss Get started");
    const dismissed = list();
    const focused = document.activeElement;
    const entry = button("Get started");
    await click("Get started");

    // Assert
    expect(dismissed).toBeNull();
    expect(focused).toBe(entry);
    expect(list()).not.toBeNull();
    expect(document.activeElement).toBe(button(/^Get started/));
    expect(document.activeElement?.getAttribute("aria-expanded")).toBe("true");
  });

  it("says so when it cannot come back", async () => {
    // Arrange
    await renderHub(null);
    vi.mocked(fetch).mockRejectedValue(new Error("offline"));

    // Act
    await click("Get started");

    // Assert
    expect(list()).toBeNull();
    expect(page.toastError).toHaveBeenCalledOnce();
  });

  it("comes back on a second try when only the answer was lost", async () => {
    // Arrange
    await renderHub(null);
    vi.mocked(fetch).mockRejectedValueOnce(new Error("offline"));
    await click("Get started");

    // Act
    await click("Get started");

    // Assert
    expect(list()).not.toBeNull();
    expect(page.toastError).toHaveBeenCalledOnce();
  });

  it("forgets a create request that no page answered in time", async () => {
    // Arrange
    vi.useFakeTimers({ toFake: ["Date"] });
    await renderHub(STEPS);
    const open = vi.fn();
    await click("Create a form");

    // Act
    vi.advanceTimersByTime(60_000);
    registerOpenCreateFormSheet(open)();
    vi.useRealTimers();

    // Assert
    expect(open).not.toHaveBeenCalled();
  });

  it("remembers in this browser that it was collapsed", async () => {
    // Arrange
    await renderHub(STEPS);

    // Act
    await click(/^Get started/);

    // Assert
    expect(screen.queryByText("Create a form")).toBeNull();
    expect(document.cookie).toContain("first_steps_expanded=false");
  });

  it("is one icon in the collapsed menu, which opens the menu", async () => {
    // Arrange
    await renderHub(STEPS);
    await click("collapse");
    const collapsed = list();

    // Act
    await click("Get started");

    // Assert
    expect(collapsed).toBeNull();
    expect(list()).not.toBeNull();
  });
});

describe("the first steps on a phone", () => {
  beforeEach(() => {
    page.isMobile = true;
    page.pathname = "/forms";
    stubResizeObserver();
    vi.mocked(changeHubGuideAction).mockResolvedValue(
      Result.success(undefined),
    );
  });

  it.each([
    ["/forms", true],
    ["/forms/42/submissions", false],
  ])("on %s: %s", async (pathname, isShown) => {
    // Arrange
    page.pathname = pathname;

    // Act
    await renderHub(STEPS);

    // Assert
    expect(list() !== null).toBe(isShown);
  });

  it("puts the focus on the menu button when it was dismissed above the forms", async () => {
    // Arrange
    await renderHub(STEPS);

    // Act
    await click("Dismiss Get started");

    // Assert
    expect(list()).toBeNull();
    expect(document.activeElement).toBe(button("Toggle Sidebar"));
  });

  it("closes the menu before it goes to a step", async () => {
    // Arrange
    page.pathname = "/settings";
    await renderHub(STEPS);
    await click("open on phone");
    const inMenu = list();

    // Act
    await click("Create a form");

    // Assert
    expect(inMenu).not.toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
