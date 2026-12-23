// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SurveyCreatorModel,
  type TabJsonEditorBasePlugin,
} from "survey-creator-core";
import { definitionSource } from "@/lib/survey-features/survey-design/definition-source";
import { showSurvey } from "@/lib/survey-features/survey-design/ui";
import { SURVEY_CREATOR_BUILT_IN_TAB } from "@/lib/survey-js";
import { DraftAutosave } from "../controller";
import { attachCreatorJournal } from "../creator-journal";
import { base, editor } from "./draft-editor-fixture";

const survey = (title: string, more?: object) => ({
  title,
  pages: [{ name: "p", elements: [{ type: "text", name: "q", ...more }] }],
});
const creators: SurveyCreatorModel[] = [];

afterEach(() => {
  for (const creator of creators.splice(0)) creator.dispose();
});

/** A designer whose canvas is bound the way the form designer binds it. */
function designer(opened: object, onBlocked = vi.fn()) {
  const head = { ...base, jsonData: JSON.stringify(opened) };
  const session = editor(DraftAutosave.empty(head), head);
  const creator = new SurveyCreatorModel({ showJSONEditorTab: true });
  creators.push(creator);
  showSurvey(creator, opened);
  const journal = attachCreatorJournal(creator, session.controller, {
    show: (json) => showSurvey(creator, JSON.parse(json)),
    wholeSurvey: () => definitionSource(creator)?.wholeSurvey(),
    onBlocked,
  });
  session.ports.load.mockImplementation((json: string) => journal.show(json));
  session.ports.send.mockImplementation(async ({ version, jsonData }) => ({
    kind: "saved",
    head: { ...head, version: String(BigInt(version) + BigInt(1)), jsonData },
  }));
  const sent = () =>
    session.ports.send.mock.calls.map(([request]) => ({
      ...request,
      survey: JSON.parse(request.jsonData),
    }));
  return { ...session, creator, journal, sent, onBlocked, head };
}

const settle = () => new Promise<void>((done) => setTimeout(done));

describe("a survey that loads while the JSON tab is open", () => {
  it.each([
    ["untouched", undefined],
    ["edited", JSON.stringify(survey("Typed"))],
    ["broken", "{ not json"],
  ])("never saves the old document, with %s text", async (_, typed) => {
    // Arrange
    const { controller, creator, sent, head } = designer(survey("Opened"));
    creator.activeTab = SURVEY_CREATOR_BUILT_IN_TAB.json;
    const { model } = creator.getPlugin<TabJsonEditorBasePlugin>(
      SURVEY_CREATOR_BUILT_IN_TAB.json,
    );
    if (typed) model.text = typed;

    // Act
    await controller.refreshPublishedHead({
      ...head,
      version: "9007199254741000",
      contentHash: "theirs",
      jsonData: JSON.stringify(survey("Theirs")),
    });
    await settle();
    await controller.flush();

    // Assert
    expect(creator.JSON).toEqual(survey("Theirs"));
    expect(sent()).toEqual([]);
    creator.survey.title = "Next";
    await settle();
    await controller.flush();
    expect(sent().map((request) => request.survey)).toEqual([survey("Next")]);
  });
});

describe("values that Creator does not know", () => {
  const stored = survey("Opened", { hint: "unknown", title: { de: "Karte" } });

  it("are not an edit when the draft is shown", async () => {
    // Arrange
    const { controller, journal, sent } = designer(stored);

    // Act
    journal.show(JSON.stringify(stored));
    await settle();
    await controller.flush();

    // Assert
    expect(sent()).toEqual([]);
  });

  it("stay in the whole survey that is saved after a conversion", async () => {
    // Arrange
    const { controller, creator, sent } = designer(stored);
    const converted = survey("Converted", {
      hint: "unknown",
      title: { de: "Karte" },
    });
    creator.survey.title = "Converted";
    creator.survey.getQuestionByName("q").locTitle.setJson({ de: "Karte" });
    definitionSource(creator)!.recordConversion(converted, creator.JSON);

    // Act
    creator.survey.description = "New";
    await settle();
    await controller.flush();

    // Assert
    const [request] = sent();
    expect(request.batch).toBeUndefined();
    expect(request.survey).toEqual({ ...converted, description: "New" });
  });

  it("block the save, with nothing queued, while an edit cannot be matched to them", async () => {
    // Arrange
    const { controller, creator, sent, onBlocked } = designer(stored);
    const wholeSurvey = vi
      .spyOn(definitionSource(creator)!, "wholeSurvey")
      .mockImplementation(() => {
        throw new Error("ambiguous");
      });

    // Act
    creator.survey.title = "Edited";
    await settle();
    await controller.flush();
    const blocked = { calls: onBlocked.mock.calls.length, sent: sent() };
    wholeSurvey.mockReturnValue(undefined);
    creator.survey.title = "Edited again";
    await settle();
    await controller.flush();

    // Assert
    expect(blocked).toEqual({ calls: 1, sent: [] });
    expect(onBlocked).toHaveBeenLastCalledWith(undefined);
    expect(sent().map(({ survey: { title } }) => title)).toEqual([
      "Edited again",
    ]);
  });
});
