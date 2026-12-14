// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useCreatorJson } from "../ui/use-creator-json";
import { SurveyCreatorModel } from "survey-creator-core";
import { conversionSession } from "../../form-diagnostics/conversion-session";
import { definitionSource } from "../definition-source";

type FakeCreator = { JSON: object | null };
type CreatorJsonProps = { creator: FakeCreator; json: object | null };

const createCreator = (): FakeCreator => ({ JSON: null });

const renderCreatorJson = (initialProps: CreatorJsonProps) =>
  renderHook<void, CreatorJsonProps>(
    ({ creator, json }) => useCreatorJson(creator as never, json),
    { initialProps },
  );

describe("useCreatorJson", () => {
  it("keeps the fetched localized source independent of the editable model", () => {
    // Arrange
    const creator = new SurveyCreatorModel();
    const map = '<img src="https://example.invalid/map.png">';
    const description = { default: map, fr: "Carte" };
    const source = { elements: [{ name: "map", type: "text", description }] };
    renderHook(() => useCreatorJson(creator, source));

    // Act
    creator.survey.getQuestionByName("map").description = "Updated";

    // Assert
    expect(description.default).toBe(map);
    expect(definitionSource(creator)?.prepare(creator.JSON).payload).toEqual({
      elements: [{ name: "map", type: "text", description: { default: "Updated", fr: "Carte" } }],
    });
    creator.dispose();
  });
  it.each(["form", "template"])("retains %s edits when an acknowledged Save refresh follows a failed Save", owner => {
    // Arrange
    const creator = new SurveyCreatorModel();
    const original: object = { logo: "data:image/png;base64,iVBORw0KGgo=", pages: [{ name: "page", visible: true }] };
    const { rerender } = renderHook(({ source, version }: { source: object; version?: string }) =>
      useCreatorJson(creator, source, version), { initialProps: { source: original, version: owner === "form" ? "1" : undefined } });
    const session = conversionSession(creator)!;
    const review = session.review();
    const logo = "https://storage.example/content/image.png";
    session.uploads.set(review.inventory.files[0].key, logo);
    session.apply(review);
    const saved = definitionSource(creator)!.prepare(creator.JSON);
    expect(saved.acknowledge()).toBe(true);

    // Act: the later request fails, then the successful request's readback arrives.
    creator.survey.title = "Keep this edit";
    definitionSource(creator)!.prepare(creator.JSON);
    rerender({ source: saved.payload, version: owner === "form" ? "2" : undefined });

    // Assert
    expect(creator.survey.title).toBe("Keep this edit");
    expect(definitionSource(creator)?.prepare(creator.JSON).payload).toEqual({
      ...original, logo, title: "Keep this edit",
    });
    creator.dispose();
  });
  it("keeps a newer canvas edit when saving a conversion creates a new active version", () => {
    // Arrange
    const creator = new SurveyCreatorModel();
    const json: object = { logo: "data:image/png;base64,iVBORw0KGgo=", pages: [{ name: "p", visible: true }] };
    const { rerender } = renderHook(({ source, id }: { source: object; id: string }) => useCreatorJson(creator, source, id),
      { initialProps: { source: json, id: "1" } });
    const session = conversionSession(creator)!;
    const review = session.review();
    session.uploads.set(review.inventory.files[0].key, "https://storage.example/content/f/1/a.png");
    session.apply(review);
    const submitted = definitionSource(creator)!.prepare(creator.JSON);
    creator.survey.title = "Edited during Save";

    // Act
    rerender({ source: submitted.payload, id: "2" });

    // Assert
    expect(creator.survey.title).toBe("Edited during Save");
    expect(submitted.acknowledge()).toBe(false);
    expect(session.review().source).toEqual({ ...submitted.payload, title: "Edited during Save" });
    rerender({ source: submitted.payload, id: "3" });
    expect(conversionSession(creator)).not.toBe(session);
    expect(creator.survey.title).not.toBe("Edited during Save");
    creator.dispose();
  });
  it("keeps undo history when an unconverted Save echoes back under a new definition id", () => {
    // Arrange
    const creator = new SurveyCreatorModel();
    const { rerender } = renderHook(({ source, id }: { source: object; id: string }) => useCreatorJson(creator, source, id),
      { initialProps: { source: { pages: [{ name: "page1", elements: [{ type: "text", name: "q1" }] }] } as object, id: "1" } });
    creator.survey.title = "Saved edit";
    const saved = definitionSource(creator)!.prepare(creator.JSON);

    // Act
    rerender({ source: structuredClone(saved.payload), id: "2" });

    // Assert
    expect(creator.undoRedoManager.canUndo()).toBe(true);
    creator.dispose();
  });
  it("keeps an edit made while an unconverted Save is in flight", () => {
    // Arrange
    const creator = new SurveyCreatorModel();
    const { rerender } = renderHook(({ source, id }: { source: object; id: string }) => useCreatorJson(creator, source, id),
      { initialProps: { source: { pages: [{ name: "page1", elements: [{ type: "text", name: "q1" }] }] } as object, id: "1" } });
    creator.survey.title = "Saved edit";
    const session = conversionSession(creator)!;
    const saved = definitionSource(creator)!.prepare(creator.JSON);
    creator.survey.description = "Edited during Save";

    // Act
    rerender({ source: saved.payload, id: "2" });

    // Assert
    expect(creator.survey.description).toBe("Edited during Save");
    expect(conversionSession(creator)).toBe(session);
    expect(session.review().source).toEqual({ ...saved.payload, description: "Edited during Save" });
    rerender({ source: { pages: [{ name: "page1", elements: [{ type: "text", name: "other" }] }] }, id: "3" });
    expect(creator.survey.getQuestionByName("other")).toBeTruthy();
    creator.dispose();
  });
  it("does not overwrite live edits when the same snapshot is refetched", () => {
    // Arrange
    const creator = createCreator();
    const savedJson = { pages: [{ name: "page1", elements: [] }] };
    const { rerender } = renderCreatorJson({ creator, json: savedJson });

    // Act
    const unsavedJson = {
      pages: [{ name: "page1", elements: [{ type: "text", name: "q1" }] }],
    };
    creator.JSON = unsavedJson;
    rerender({ creator, json: { pages: [{ name: "page1", elements: [] }] } });

    // Assert
    expect(creator.JSON).toBe(unsavedJson);
  });

  it("does not reset the canvas when a save revalidates the edits back", () => {
    // Arrange
    const creator = createCreator();
    const savedJson = { pages: [{ name: "page1", elements: [] }] };
    const { rerender } = renderCreatorJson({ creator, json: savedJson });

    // Act — the user's edit is saved, then revalidatePath refetches that same content.
    const edited = {
      pages: [{ name: "page1", elements: [{ type: "text", name: "q1" }] }],
    };
    creator.JSON = edited;
    rerender({
      creator,
      json: {
        pages: [{ name: "page1", elements: [{ type: "text", name: "q1" }] }],
      },
    });

    // Assert
    expect(creator.JSON).toBe(edited);
  });

  it("applies a later distinct snapshot on the same Creator", () => {
    // Arrange
    const creator = createCreator();
    const firstTurn = { pages: [{ name: "page1", elements: [] }] };
    const secondTurn = {
      pages: [{ name: "page1", elements: [{ type: "text", name: "q1" }] }],
    };
    const { rerender } = renderCreatorJson({ creator, json: firstTurn });

    // Act
    rerender({ creator, json: secondTurn });

    // Assert
    expect(creator.JSON).toEqual(secondTurn);
  });

  it("assigns JSON when it arrives after the Creator", () => {
    // Arrange
    const creator = createCreator();
    const json = { pages: [{ name: "page1" }] };
    const { rerender } = renderCreatorJson({ creator, json: null });

    // Act
    rerender({ creator, json });

    // Assert
    expect(creator.JSON).toEqual(json);
  });

  it("assigns JSON again when the Creator instance is replaced", () => {
    // Arrange
    const first = createCreator();
    const second = createCreator();
    const json = { pages: [{ name: "page1" }] };
    const { rerender } = renderCreatorJson({ creator: first, json });

    // Act
    rerender({ creator: second, json });

    // Assert
    expect(first.JSON).toEqual(json);
    expect(second.JSON).toEqual(json);
  });
});

describe("useCreatorJson snapshot comparison", () => {
  const rerenderWith = (applied: object, next: object) => {
    const creator = createCreator();
    const { rerender } = renderCreatorJson({ creator, json: applied });
    rerender({ creator, json: next });
    return creator.JSON;
  };

  it("skips a snapshot that differs only by object key order", () => {
    // Act & Assert
    expect(
      rerenderWith(
        { title: "Form", pages: [{ name: "p1", elements: [] }] },
        { pages: [{ elements: [], name: "p1" }], title: "Form" },
      ),
    ).toEqual({ title: "Form", pages: [{ name: "p1", elements: [] }] });
  });

  it("applies a snapshot whose array order changed", () => {
    // Arrange
    const reordered = { pages: [{ name: "b" }, { name: "a" }] };

    // Act & Assert
    expect(
      rerenderWith({ pages: [{ name: "a" }, { name: "b" }] }, reordered),
    ).toEqual(reordered);
  });

  it("applies a title edit that only changes letter case", () => {
    // Arrange
    const titleCased = { pages: [{ name: "p1", title: "First Name" }] };

    // Act & Assert
    expect(
      rerenderWith({ pages: [{ name: "p1", title: "first name" }] }, titleCased),
    ).toEqual(titleCased);
  });

  it("applies an edit that only retypes a value from string to number", () => {
    // Arrange
    const numeric = { pages: [{ name: "p1", rateMax: 5 }] };

    // Act & Assert
    expect(
      rerenderWith({ pages: [{ name: "p1", rateMax: "5" }] }, numeric),
    ).toEqual(numeric);
  });
});
