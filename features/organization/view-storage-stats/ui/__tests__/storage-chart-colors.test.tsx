import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { builtInToken } from "@/lib/branding/__tests__/globals-css";
import { FormsStorageBarChart } from "../form-storage-bar-chart";
import { SubmissionDataPieChart } from "../submission-data-pie-chart";

const tenForms = Array.from({ length: 10 }, (_, index) => ({
  formId: index + 1,
  formName: `Form ${index + 1}`,
  submissionCount: 1,
  versionCount: 1,
  estimatedStorageBytes: 10_000 - index,
}));

describe("storage chart colors", () => {
  it("draws the pie value labels in the foreground color", async () => {
    // Arrange & Act
    render(
      <SubmissionDataPieChart submissionCount={1234} versionCount={567} />,
    );

    // Assert
    const submissions = await screen.findByText("1,234", {}, { timeout: 5000 });
    const versions = await screen.findByText("567");
    expect(submissions.getAttribute("fill")).toBe("var(--foreground)");
    expect(versions.getAttribute("fill")).toBe("var(--foreground)");
  });

  // A name that only `@theme` declares does not count: Tailwind emits those
  // only when it finds the full name in the source.
  it.each([":root", ".dark"] as const)(
    "draws all 10 bars in a palette color that %s declares",
    async (selector) => {
      // Arrange & Act
      const { container } = render(
        <FormsStorageBarChart formStats={tenForms} />,
      );

      // Assert
      await waitFor(() =>
        expect(
          container.querySelectorAll(".recharts-bar-rectangle path"),
        ).toHaveLength(10),
      );
      const chartStyle = container.querySelector("style")?.textContent ?? "";
      const paletteNames = [
        ...container.querySelectorAll(".recharts-bar-rectangle path"),
      ].map((bar) => paletteNameOf(bar.getAttribute("fill"), chartStyle));
      const undeclared = paletteNames.filter(
        (name) => builtInToken(selector, name) === undefined,
      );
      expect(undeclared).toEqual([]);
      expect(new Set(paletteNames).size).toBe(5);
    },
  );
});

/** Follows a bar's `var(--color-<formId>)` fill to the variable the chart sets it to. */
function paletteNameOf(fill: string | null, chartStyle: string): string {
  const chartVariable = /^var\((--[\w-]+)\)$/.exec(fill ?? "")?.[1];
  const value = new RegExp(`${chartVariable}: var\\(--([\\w-]+)\\);`);
  return value.exec(chartStyle)?.[1] ?? `nothing for ${fill}`;
}
