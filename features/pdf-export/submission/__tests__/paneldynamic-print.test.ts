import { createElement as el } from "react";
import { Document, Page, View, pdf } from "@react-pdf/renderer";
import { Model, type Question } from "survey-core";
import { expect, it, vi } from "vitest";
import "../submission-details-pdf";
import { PdfSubmissionAnswer } from "../pdf-submission-answer";
import { printedInk } from "./printed-ink";

type Printed = Parameters<typeof printedInk>[0];

async function printPages(contacts: { contact: string }[], { title = "Contacts", above = 0 } = {}) {
  const model = new Model({
    elements: [
      { type: "text", name: "company" },
      {
        type: "paneldynamic",
        name: "contacts",
        title,
        templateElements: [{ type: "text", name: "contact", title: "Contact name" }],
      },
    ],
  });
  model.data = { company: "Acme", contacts };
  const question = model.getQuestionByName("contacts") as Question;
  const onRender = vi.fn();
  await pdf(el(Document, { onRender }, el(Page, { size: "A4" },
    el(View, { style: { height: above } }),
    el(PdfSubmissionAnswer, { question }),
  ))).toBlob();
  const pages: Printed[] = onRender.mock.lastCall![0]._INTERNAL__LAYOUT__DATA_.children;
  return pages.map(page => printedInk(page).map(([line]) => line));
}

async function printContacts(contacts: { contact: string }[], title?: string) {
  return (await printPages(contacts, { title })).flat();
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

it("prints a piped title with its value", async () => {
  // Act
  const lines = await printContacts([], "{company} contacts");
  // Assert
  expect(lines[0]).toBe("Acme contacts:");
});

it("moves the title to the next page with its first panel instead of leaving it at the bottom", async () => {
  // Arrange: room for the title line on page 1, not for the first answer below it.
  const contacts = [{ contact: "First contact" }, { contact: "Second contact" }];
  // Act
  const pages = await printPages(contacts, { above: 810 });
  // Assert
  const titlePage = pages.find(page => page.includes("Contacts:"))!;
  expect(titlePage).toEqual(expect.arrayContaining(["Panel 1", "First contact"]));
});
