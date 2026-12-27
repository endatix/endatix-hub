import { describe, expect, it } from "vitest";
import { describeFormAccess, linkCopiedMessage } from "../form-access";

describe("form access", () => {
  it.each([
    {
      name: "public",
      access: { isPublic: true, isEnabled: true },
      who: "Anyone with the link can open this form.",
      copied: "Link copied",
    },
    {
      name: "private",
      access: { isPublic: false, isEnabled: true },
      who: "Only people in your organization can open this form, after they sign in.",
      copied: "Link copied. Only people in your organization can open it",
    },
    {
      name: "closed",
      access: { isPublic: true, isEnabled: false },
      who: "This form is closed, so no one can open it.",
      copied: "Link copied. This form is closed",
    },
    {
      name: "closed and private",
      access: { isPublic: false, isEnabled: false },
      who: "This form is closed, so no one can open it.",
      copied: "Link copied. This form is closed",
    },
    {
      name: "not published yet",
      access: { isPublic: true, isEnabled: true, publishedAt: null },
      who: "This form is not published yet, so no one can open it. Publish it from the designer.",
      copied: "Link copied. This form is not published yet",
    },
    {
      name: "off and not published yet",
      access: { isPublic: true, isEnabled: false, publishedAt: null },
      who: "This form is not published yet, so no one can open it. Publish it from the designer.",
      copied: "Link copied. This form is not published yet",
    },
    {
      name: "published",
      access: {
        isPublic: true,
        isEnabled: true,
        publishedAt: "2026-12-20T10:00:00Z",
      },
      who: "Anyone with the link can open this form.",
      copied: "Link copied",
    },
  ])("says who can open a form that is $name", ({ access, who, copied }) => {
    // Arrange
    const formAccess = access;

    // Act
    const line = describeFormAccess(formAccess);
    const message = linkCopiedMessage(formAccess);

    // Assert
    expect(line.text).toBe(who);
    expect(message).toBe(copied);
  });

  it("claims nothing about a form that failed to load", () => {
    // Arrange
    const unknown = null;

    // Act
    const message = linkCopiedMessage(unknown);

    // Assert
    expect(message).toBe("Link copied");
  });
});
