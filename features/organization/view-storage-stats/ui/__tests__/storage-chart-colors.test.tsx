import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import postcss from "postcss";
import { describe, expect, it } from "vitest";
import { FormsStorageBarChart } from "../form-storage-bar-chart";
import { SubmissionDataPieChart } from "../submission-data-pie-chart";

const globalsCss = postcss.parse(readFileSync("app/globals.css", "utf8"));

/**
 * The variables a theme rule declares. `@theme` is left out on purpose:
 * Tailwind emits those only when it finds the full name in the source.
 */
function declaredIn(selector: ":root" | ".dark"): Set<string> {
  const names = new Set<string>();
  globalsCss.each((node) => {
    if (node.type === "rule" && node.selector === selector) {
      node.walkDecls(/^--/, (declaration) => {
        names.add(declaration.prop);
      });
    }
  });
  return names;
}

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

  it.each([":root", ".dark"] as const)(
    "gives all 10 bars a palette color that %s declares",
    (selector) => {
      // Arrange
      const declared = declaredIn(selector);

      // Act
      const { container } = render(
        <FormsStorageBarChart formStats={tenForms} />,
      );

      // Assert
      const styles = container.querySelector("style")?.textContent ?? "";
      const barColors = tenForms.map(
        ({ formId }) =>
          new RegExp(`--color-${formId}: var\\((--[\\w-]+)\\)`).exec(
            styles,
          )?.[1] ?? `no color for form ${formId}`,
      );
      expect(barColors.filter((name) => !declared.has(name))).toEqual([]);
      expect(new Set(barColors).size).toBe(5);
    },
  );
});
