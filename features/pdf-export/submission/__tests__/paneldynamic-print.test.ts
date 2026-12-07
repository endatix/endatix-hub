import { createElement as el } from "react";
import { Document, Page, pdf } from "@react-pdf/renderer";
import { Model, type Question } from "survey-core";
import { expect, it, vi } from "vitest";
import "../submission-details-pdf";
import { PdfSubmissionAnswer } from "../pdf-submission-answer";
import { printedInk } from "./printed-ink";

async function printContacts(contacts: { contact: string }[]) {
  const model = new Model({
    elements: [{
      type: "paneldynamic",
      name: "contacts",
      title: "Contacts",
      templateElements: [{ type: "text", name: "contact", title: "Contact name" }],
    }],
  });
  model.data = { contacts };
  const question = model.getQuestionByName("contacts") as Question;
  const onRender = vi.fn();
  await pdf(el(Document, { onRender }, el(Page, { size: "A4" },
    el(PdfSubmissionAnswer, { question }),
  ))).toBlob();
  return printedInk(onRender.mock.lastCall![0]._INTERNAL__LAYOUT__DATA_).map(([line]) => line);
}

it("prints the dynamic panel question's title once, before its panels", async () => {
  // Act
  const lines = await printContacts([{ contact: "First contact" }, { contact: "Second contact" }]);
  // Assert
  expect(lines.filter(line => line === "Contacts:")).toHaveLength(1);
  expect(lines.indexOf("Contacts:")).toBeLessThan(lines.indexOf("Panel 1"));
  expect(lines).toEqual(expect.arrayContaining(["First contact", "Second contact"]));
});

it("prints the title above a single panel that has no panel heading", async () => {
  // Act
  const lines = await printContacts([{ contact: "Only contact" }]);
  // Assert
  expect(lines.slice(0, 2)).toEqual(["Contacts:", "Only contact"]);
});

it("prints the title once beside the empty-panels note", async () => {
  // Act
  const lines = await printContacts([]);
  // Assert
  expect(lines).toEqual(["Contacts:", "There are no panels filled"]);
});
