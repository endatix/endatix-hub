import { describe, expect, it } from "vitest";
import FormDesignerMenu from "@/app/(main)/@nav/forms/[formId]/design/page";
import TemplateDesignerMenu from "@/app/(main)/@nav/forms/templates/[templateId]/page";

describe("the designers' left menu", () => {
  // The tour is rendered with the menu, so this is what keeps it out of the designers.
  it.each([
    ["form", FormDesignerMenu],
    ["template", TemplateDesignerMenu],
  ])("is absent in the %s designer", (_name, Menu) => {
    // Act
    const menu = Menu();

    // Assert
    expect(menu).toBeNull();
  });
});
