import { describe, expect, it } from "vitest";
import { choiceLabelText } from "../choice-label-text";

describe("choiceLabelText", () => {
  it("strips tags and decodes entities", () => {
    // Arrange
    const item = {
      value: "a",
      text: '<p><strong style="color: rgb(255, 0, 0);"><em>Donde</em></strong><strong><em> esta &amp; la</em></strong></p>',
    };

    // Act
    const text = choiceLabelText(item);

    // Assert
    expect(text).toBe("Donde esta & la");
  });

  it("uses an image's alt text when the label is only an image", () => {
    // Arrange
    const item = {
      value: "b",
      text: '<img alt="Brand &amp; Co" src="data:image/png;base64,AAAA">',
    };

    // Act
    const text = choiceLabelText(item);

    // Assert
    expect(text).toBe("Brand & Co");
  });

  it("falls back to the choice value when the label shows no text", () => {
    // Arrange
    const item = {
      value: 3,
      text: '<img src="https://cdn.example.com/a.png">',
    };

    // Act
    const text = choiceLabelText(item);

    // Assert
    expect(text).toBe("3");
  });
});
