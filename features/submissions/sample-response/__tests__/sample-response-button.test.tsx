import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { getRedirectError } from "next/dist/client/components/redirect";
import { Component, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "@/components/ui/toast";
import { TelemetryLogger } from "@/features/telemetry";
import { Result } from "@/lib/result";
import {
  addSampleResponseAction,
  loadSampleDefinitionAction,
} from "../sample-response.action";
import { SampleResponseButton } from "../ui/sample-response-button";

vi.mock("../sample-response.action", () => ({
  addSampleResponseAction: vi.fn(),
  loadSampleDefinitionAction: vi.fn(),
}));
vi.mock("@/features/telemetry", () => ({
  TelemetryLogger: { error: vi.fn() },
}));
vi.mock("@/components/ui/toast", () => ({ toast: { success: vi.fn() } }));
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/components/providers/endatix-config-provider", () => ({
  useEndatixConfig: () => ({ extensionsEnabled: true }),
}));

function loadsForm(...elements: object[]) {
  vi.mocked(loadSampleDefinitionAction).mockResolvedValue(
    Result.success({ jsonData: JSON.stringify({ elements }) }),
  );
}
function addSample() {
  render(<SampleResponseButton formId="5" isFormOn />);
  const button = screen.getByRole<HTMLButtonElement>("button");
  button.focus();
  fireEvent.click(button);
  return button;
}

/** Stands in for the boundary that Next puts around a page. */
class RedirectBoundary extends Component<{ children: ReactNode }> {
  state = { digest: "" };
  static getDerivedStateFromError({ digest }: { digest: string }) {
    return { digest };
  }
  render() {
    return this.state.digest || this.props.children;
  }
}

describe("SampleResponseButton", () => {
  afterEach(cleanup);
  beforeEach(() => {
    vi.mocked(addSampleResponseAction).mockResolvedValue(Result.success("9"));
  });

  it("sends answers that follow the form's logic, and links to them", async () => {
    // Arrange
    loadsForm(
      { type: "radiogroup", name: "a", choices: ["x"] },
      { type: "text", name: "b", visibleIf: "anyAnswered({a})" },
      { type: "text", name: "c", visibleIf: "{a} = 'y'" },
    );

    // Act
    addSample();

    // Assert
    await waitFor(() => expect(toast.success).toHaveBeenCalledOnce(), {
      timeout: 20_000,
    });
    const [formId, data] = vi.mocked(addSampleResponseAction).mock.calls[0];
    expect(formId).toBe("5");
    expect(Object.keys(data)).toEqual(["a", "b"]);
    const { action } = vi.mocked(toast.success).mock.calls[0][0] as {
      action: { onClick: () => void };
    };
    action.onClick();
    expect(push).toHaveBeenCalledWith("/forms/5/submissions/9");
  }, 30_000);

  it("sends nothing and names the question that needs a person", async () => {
    // Arrange
    loadsForm({ type: "file", name: "cv", title: "Your CV", isRequired: true });

    // Act
    addSample();

    // Assert
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Nothing was sent. These required questions need a real answer: “Your CV”.",
    );
    expect(addSampleResponseAction).not.toHaveBeenCalled();
  });

  it("shows the API's reason", async () => {
    // Arrange
    loadsForm({ type: "text", name: "a" });
    vi.mocked(addSampleResponseAction).mockResolvedValue(
      Result.error("The form is busy; try again shortly."),
    );

    // Act
    addSample();

    // Assert
    expect((await screen.findByRole("alert")).textContent).toBe(
      "The form is busy; try again shortly.",
    );
  });

  it("says so when the form cannot be read", async () => {
    // Arrange
    vi.mocked(loadSampleDefinitionAction).mockResolvedValue(
      Result.success({ jsonData: "not json" }),
    );

    // Act
    addSample();

    // Assert
    expect((await screen.findByRole("alert")).textContent).toBe(
      "The sample response could not be added.",
    );
    expect(TelemetryLogger.error).toHaveBeenCalledWith(
      "Failed to build a sample response",
      undefined,
      { failureKind: "SyntaxError" },
    );
  });

  it("lets a redirect through when the session has ended", async () => {
    // Arrange
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(loadSampleDefinitionAction).mockRejectedValue(
      getRedirectError("/signin", "push"),
    );

    // Act
    render(
      <RedirectBoundary>
        <SampleResponseButton formId="5" isFormOn />
      </RedirectBoundary>,
    );
    fireEvent.click(screen.getByRole("button"));

    // Assert
    expect(await screen.findByText(/^NEXT_REDIRECT.*signin/)).toBeDefined();
    expect(TelemetryLogger.error).not.toHaveBeenCalled();
  });

  it("adds one response for two clicks, and keeps the focus", async () => {
    // Arrange
    const loading = Promise.withResolvers<never>();
    vi.mocked(loadSampleDefinitionAction).mockReturnValue(loading.promise);
    const button = addSample();
    await waitFor(() => expect(button.textContent).toBe("Adding…"));

    // Act
    fireEvent.click(button);

    // Assert
    expect(loadSampleDefinitionAction).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(button);
  });
});
