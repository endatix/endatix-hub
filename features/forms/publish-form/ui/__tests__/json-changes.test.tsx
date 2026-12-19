import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { JsonChanges } from "../json-changes";

function renderChanges(publishedJson?: string, draftJson?: string) {
  render(<JsonChanges diff={{ publishedJson, draftJson }} />);
  return screen.getByRole("region", {
    name: "JSON changes against the live version",
  });
}

describe("JsonChanges", () => {
  it("indents both canonical texts and shows the changed lines", () => {
    // Arrange & Act
    const region = renderChanges(
      '{"title":"Old","pages":[]}',
      '{"title":"New","pages":[]}',
    );

    // Assert
    expect(region.textContent).toContain('-  "title": "Old",');
    expect(region.textContent).toContain('+  "title": "New",');
    expect(region.textContent).toContain('"pages": []');
  });

  it("keeps number literals a JS number cannot hold", () => {
    // Arrange & Act
    const region = renderChanges('{"n":1}', '{"n":12345678901234567890.10}');

    // Assert
    expect(region.textContent).toContain('+  "n": 12345678901234567890.10');
  });

  it("says there are no changes when the comparison carries no texts", () => {
    // Arrange & Act
    const region = renderChanges();

    // Assert
    expect(region.textContent).toContain("No changes");
  });

  it("indents a text the parser refuses without dropping any of it", () => {
    // Arrange & Act
    const region = renderChanges('{"a":', '{"a":1}');

    // Assert
    expect(region.textContent).toContain('removed: -  "a":');
    expect(region.textContent).toContain('added: +  "a": 1');
  });
});
