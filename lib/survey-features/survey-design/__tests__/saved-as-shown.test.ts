// @vitest-environment jsdom
import { Serializer } from "survey-core";
import { SurveyCreatorModel } from "survey-creator-core";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { setCustomQuestionsUnavailable } from "../missing-question-types";
import { registerDragCategorizeModel } from "@/lib/questions/drag-categorize/drag-categorize.registry";
import { registerAudioQuestionModel } from "@/lib/questions/audio-recorder/audio-question-pdf";
import { initializeCustomQuestions } from "@/lib/questions/infrastructure/specialized-survey-question";
import { registerAnyAnsweredGlobals } from "@/lib/survey-features/any-answered/infrastructure/registry";
import { registerBlindSearchTagboxGlobals } from "@/lib/survey-features/blind-search-tagbox/infrastructure/registry";
import { registerAdvancedCarryForwardGlobals } from "@/lib/survey-features/carry-forward/infrastructure/registry";
import { registerCompleteTriggerNavigationProperty } from "@/lib/survey-features/complete-trigger-navigation/infrastructure/registry";
import { registerDataListGlobals } from "@/lib/survey-features/data-lists/infrastructure/registry";
import { registerMatrixCarouselSchema } from "@/lib/survey-features/matrix-carousel/infrastructure/registry";
import { registerQuestionLoopsGlobals } from "@/lib/survey-features/question-loops/infrastructure/registry";
import { registerScreenOutTrigger } from "@/lib/survey-features/screen-out/infrastructure/registry";
import { registerLocalDateTime } from "@/lib/survey-features/local-date-time/infrastructure/registry";
import { registerRegexMatchGlobals } from "@/lib/survey-features/regex-match/infrastructure/registry";
import { registerStorageOnlyFileModeGlobals } from "@/lib/survey-features/storage-only-file-mode/infrastructure/registry";
import { definitionSource } from "../definition-source";
import { showSurvey } from "../ui";

type Item = Record<string, unknown>;
type Edit = (creator: SurveyCreatorModel) => void;

const creators: SurveyCreatorModel[] = [];
afterEach(() => {
  for (const creator of creators.splice(0)) creator.dispose();
});

beforeAll(() => {
  registerDragCategorizeModel();
  registerAudioQuestionModel();
  registerAnyAnsweredGlobals();
  registerBlindSearchTagboxGlobals();
  registerAdvancedCarryForwardGlobals();
  registerCompleteTriggerNavigationProperty();
  registerDataListGlobals();
  registerMatrixCarouselSchema();
  registerQuestionLoopsGlobals();
  registerScreenOutTrigger();
  registerLocalDateTime();
  registerRegexMatchGlobals();
  registerStorageOnlyFileModeGlobals();
  initializeCustomQuestions([
    JSON.stringify({
      name: "tenantcity",
      title: "City",
      questionJSON: { type: "dropdown", choices: ["Sofia", "Varna"] },
    }),
  ]);
});

function open(survey: object) {
  const creator = new SurveyCreatorModel({ showJSONEditorTab: true });
  creators.push(creator);
  showSurvey(creator, survey);
  return creator;
}
const question = (creator: SurveyCreatorModel, name = "c") =>
  creator.survey.getQuestionByName(name) as unknown as Item;
const set =
  (key: string, value: unknown, name?: string): Edit =>
  (creator) => {
    question(creator, name)[key] = value;
  };
const reset =
  (key: string, name?: string): Edit =>
  (creator) =>
    creator.survey.getQuestionByName(name ?? "c").resetPropertyValue(key);
/** As the Creator converts a question, and as an author replaces it by hand. */
const replaceBy =
  (type: string): Edit =>
  (creator) => {
    const [page] = creator.survey.pages;
    const old = creator.survey.getQuestionByName("c");
    const index = page.elements.indexOf(old);
    page.removeElement(old);
    page.addNewQuestion(type, "c", index);
  };
const choices = [1, 2];
const image = (width: number) =>
  `<img src="https://example.invalid/a.png" width="${width}">`;

/** What autosave stores for the canvas as it is. */
const saved = (creator: SurveyCreatorModel) =>
  definitionSource(creator)!.wholeSurvey() ?? creator.JSON;
const reopened = (survey: object) =>
  open(JSON.parse(JSON.stringify(survey))).JSON;

const cases: [string, Item, Edit][] = [
  [
    "hasOther switched off",
    { type: "checkbox", choices, hasOther: true },
    set("showOtherItem", false),
  ],
  [
    "hasNone switched off",
    { type: "checkbox", choices, hasNone: true },
    set("showNoneItem", false),
  ],
  [
    "hasSelectAll switched off",
    { type: "checkbox", choices, hasSelectAll: true },
    set("showSelectAllItem", false),
  ],
  [
    "placeHolder cleared",
    { type: "text", placeHolder: "old" },
    set("placeholder", ""),
  ],
  [
    "placeHolder changed",
    { type: "text", placeHolder: "old" },
    set("placeholder", "new"),
  ],
  [
    "isAllRowRequired switched off",
    { type: "matrix", columns: choices, rows: choices, isAllRowRequired: true },
    reset("eachRowRequired"),
  ],
  [
    "a leftover rateMax on a converted question",
    { type: "text", rateMax: 9 },
    replaceBy("rating"),
  ],
  [
    "a leftover inputType on a converted question",
    { type: "comment", inputType: "date" },
    replaceBy("text"),
  ],
  [
    "a data list on a question of ours",
    { type: "dropdown", choices, edxDataListId: "1" },
    set("title", "New"),
  ],
  [
    "a data list taken off a question",
    { type: "dropdown", choices, edxDataListId: "1", hint: "x" },
    reset("edxDataListId"),
  ],
  [
    "a data list on a question that got another type",
    { type: "text", edxDataListId: "1" },
    replaceBy("dropdown"),
  ],
  [
    "a drag categorize question",
    { type: "dragcategorize", choices, hint: "x" },
    set("title", "New"),
  ],
  [
    "an audio question",
    { type: "audiorecorder", hint: "x" },
    set("title", "New"),
  ],
  [
    "a custom question of the tenant",
    { type: "tenantcity", hint: "x" },
    set("title", "New"),
  ],
  [
    "hasOther switched off in nested panels",
    {
      type: "panel",
      name: "outer",
      elements: [
        {
          type: "panel",
          name: "inner",
          elements: [{ type: "checkbox", name: "c", choices, hasOther: true }],
        },
      ],
    },
    set("showOtherItem", false),
  ],
  [
    "hasOther switched off in a dynamic panel",
    {
      type: "paneldynamic",
      name: "d",
      templateElements: [
        { type: "checkbox", name: "t", choices, hasOther: true },
      ],
    },
    (creator) => {
      const { template } = question(creator, "d") as {
        template: { elements: Item[] };
      };
      template.elements[0].showOtherItem = false;
    },
  ],
  [
    "hasOther switched off in a matrix column",
    {
      type: "matrixdynamic",
      columns: [
        { name: "a", cellType: "checkbox", choices, hasOther: true },
        { name: "b" },
      ],
    },
    (creator) => {
      const { columns } = question(creator) as { columns: Item[] };
      columns[0].showOtherItem = false;
    },
  ],
];
const surveyCases: [string, Item, Edit][] = [
  [
    "maxTimeToFinish cleared",
    { maxTimeToFinish: 60 },
    (c) => c.survey.resetPropertyValue("timeLimit"),
  ],
  [
    "goNextPageAutomatic switched off",
    { goNextPageAutomatic: true },
    (c) => c.survey.resetPropertyValue("autoAdvanceEnabled"),
  ],
  [
    "showProgressBar with a location switched off",
    { showProgressBar: "top" },
    (c) => c.survey.resetPropertyValue("showProgressBar"),
  ],
  [
    "another language",
    { title: { default: "A", de: "B" } },
    (c) => {
      c.survey.locale = "de";
    },
  ],
];

const beside: [string, Item[]][] = [
  [
    "beside a question of an unknown type",
    [{ type: "mysteryWidget", name: "m" }],
  ],
  [
    "with only an unknown property elsewhere",
    [{ type: "text", name: "other", hint: "kept" }],
  ],
];

describe.each(beside)(
  "a draft is saved as the canvas shows it, %s",
  (_, more) => {
    const survey = (item: Item, settings?: Item) => ({
      ...settings,
      pages: [{ name: "p", elements: [{ name: "c", ...item }, ...more] }],
    });

    it.each(cases)("%s", (_, item, edit) => {
      // Arrange
      const creator = open(survey(item));
      const before = JSON.stringify(creator.JSON);

      // Act
      edit(creator);

      // Assert
      expect(JSON.stringify(creator.JSON)).not.toBe(before);
      expect(reopened(saved(creator))).toEqual(reopened(creator.JSON));
    });

    it.each(surveyCases)("%s", (_, settings, edit) => {
      // Arrange
      const creator = open(survey({ type: "text", hint: "x" }, settings));
      const before = JSON.stringify(creator.JSON);

      // Act
      edit(creator);

      // Assert
      expect(JSON.stringify(creator.JSON)).not.toBe(before);
      expect(reopened(saved(creator))).toEqual(reopened(creator.JSON));
    });
  },
);

describe("a draft after an inline image edit", () => {
  const picture = { type: "text", name: "i", hint: "kept", title: image(10) };
  const openAndEdit = (item: Item, settings?: Item) => {
    const creator = open({
      ...settings,
      pages: [{ name: "p", elements: [{ name: "c", ...item }, picture] }],
    });
    question(creator, "i").title = image(20);
    return creator;
  };

  it.each(cases)("is saved as the canvas shows it: %s", (_, item, edit) => {
    // Arrange
    const creator = openAndEdit(item);

    // Act
    edit(creator);

    // Assert
    const survey = saved(creator);
    expect(reopened(survey)).toEqual(reopened(creator.JSON));
    expect(JSON.stringify(survey)).toContain('"hint":"kept"');
  });

  const clearTime: Edit = (creator) =>
    creator.survey.resetPropertyValue("timeLimit");

  it("is not saved when a setting would come back and unknown properties would go", () => {
    // Arrange
    const creator = openAndEdit({ type: "text" }, { maxTimeToFinish: 60 });

    // Act
    clearTime(creator);

    // Assert
    expect(() => saved(creator)).toThrow();
  });

  describe("without anything unknown", () => {
    const openKnown = () => {
      const creator = open({
        maxTimeToFinish: 60,
        pages: [
          {
            name: "p",
            elements: [{ type: "text", name: "i", title: image(10) }],
          },
        ],
      });
      question(creator, "i").title = image(20);
      return creator;
    };

    it("is saved as the canvas has it when a setting would come back", () => {
      // Arrange
      const creator = openKnown();

      // Act
      clearTime(creator);

      // Assert
      expect(saved(creator)).toEqual(creator.JSON);
    });

    it("is not saved so once an unknown property was typed in the JSON tab", () => {
      // Arrange
      const creator = openKnown();
      const typed = structuredClone(creator.JSON);
      typed.pages[0].elements[0].hint = "typed";
      const buffer = {
        savedText: JSON.stringify(creator.JSON),
        text: JSON.stringify(typed),
      };
      creator.JSON = structuredClone(typed);
      definitionSource(creator)!.acceptEditorText(buffer);
      expect(JSON.stringify(saved(creator))).toContain("typed");

      // Act
      clearTime(creator);

      // Assert
      expect(() => saved(creator)).toThrow();
    });
  });
});

describe("a draft with questions or pages without a name", () => {
  const first = { type: "text", title: "First" };
  const second = { type: "text", title: "Second" };

  it.each<[string, Item, Edit]>([
    [
      "a question is moved",
      { pages: [{ name: "p", elements: [{ ...first, hint: "x" }, second] }] },
      ({ survey }) => {
        const [page] = survey.pages;
        const [question] = page.elements;
        page.removeElement(question);
        page.addElement(question);
      },
    ],
    [
      "a question is deleted",
      { pages: [{ name: "p", elements: [first, { ...second, hint: "x" }] }] },
      ({ survey }) => survey.pages[0].elements[0].delete(),
    ],
    [
      "a page is deleted",
      {
        pages: [
          { elements: [{ type: "text", name: "c" }] },
          { elements: [{ type: "text", name: "a", hint: "x" }] },
        ],
      },
      ({ survey }) => survey.pages[0].delete(),
    ],
  ])("opens as it was shown when %s", (_, survey, edit) => {
    // Arrange
    const creator = open(survey);

    // Act
    edit(creator);

    // Assert
    expect(reopened(saved(creator))).toEqual(reopened(creator.JSON));
  });
});

describe("a draft that does not read back as itself", () => {
  const numbered: Edit = ({ survey }) => {
    survey.showQuestionNumbers = true;
  };
  const text = { type: "text", name: "c", hint: "kept" };

  it.each<[string, Item]>([
    [
      "a grid layout",
      {
        gridLayoutEnabled: true,
        pages: [
          { name: "p", elements: [text] },
          {
            name: "q",
            elements: [
              {
                type: "panel",
                name: "o",
                elements: [{ type: "text", name: "z" }],
                gridLayoutColumns: [{ width: 50 }],
              },
            ],
          },
        ],
      },
    ],
    [
      "a rating with values and a maximum",
      {
        pages: [
          {
            name: "p",
            elements: [
              {
                type: "rating",
                name: "c",
                rateValues: [1, 2],
                rateMax: 4,
                hint: "kept",
              },
            ],
          },
        ],
      },
    ],
  ])("keeps unknown properties: %s", (_, survey) => {
    // Arrange
    const creator = open(survey);

    // Act
    numbered(creator);

    // Assert
    expect(JSON.stringify(saved(creator))).toContain('"hint":"kept"');
  });
});

describe("a draft with a renamed page", () => {
  const pages = [
    {
      name: "p",
      meta: "page",
      elements: [{ type: "text", name: "c", hint: "x" }],
    },
    { name: "q", elements: [{ type: "text", name: "d" }] },
  ];
  const rename = (creator: SurveyCreatorModel) => {
    creator.survey.pages[0].name = "renamed";
  };

  it.each([
    ["", []],
    [" beside an unknown question", [{ type: "mysteryWidget", name: "m" }]],
  ])("keeps the unknown properties on it%s", (_, more) => {
    // Arrange
    const [page, ...others] = pages;
    const elements = [...page.elements, ...more];
    const creator = open({ pages: [{ ...page, elements }, ...others] });

    // Act
    rename(creator);

    // Assert
    const survey = saved(creator);
    expect(survey).toMatchObject({
      pages: [{ name: "renamed", meta: "page" }, { name: "q" }],
    });
    expect(JSON.stringify(survey)).toContain('"hint":"x"');
    expect(reopened(survey)).toEqual(reopened(creator.JSON));
  });

  it("does not give a page's unknown properties to the page that replaces it", () => {
    // Arrange
    const creator = open({ pages });

    // Act
    creator.survey.pages[0].delete();
    creator.survey.addNewPage("new", 0);

    // Assert
    expect(JSON.stringify(saved(creator))).not.toContain("meta");
  });
});

describe("a draft that is emptied", () => {
  it("keeps the unknown properties of the survey", () => {
    // Arrange
    const text = { type: "text", name: "c" };
    const calculatedValues = [{ name: "v", meta: "kept" }];
    const pages = [{ name: "page1", elements: [text] }];
    const creator = open({ calculatedValues, pages });

    // Act
    creator.survey.getQuestionByName("c").delete();

    // Assert
    expect(creator.JSON).not.toHaveProperty("pages");
    expect(saved(creator)).toMatchObject({ calculatedValues });
  });
});

describe("a question taken from the canvas", () => {
  const own = { name: "c", myPluginProp: "keep-me" };
  const openBeside = (item: Item) =>
    open({
      pages: [
        {
          name: "p",
          elements: [
            item,
            { type: "text", name: "i", title: image(10), hint: "beside" },
          ],
        },
      ],
    });
  const editImage: Edit = (creator) => {
    question(creator, "i").title = image(20);
  };
  const changeRule: Edit = (creator) => {
    const { validators } = question(creator) as { validators: Item[] };
    validators.at(-1)!.minValue = 2;
  };
  const rule = { type: "numeric", minValue: 1 };

  it("keeps its own unknown properties", () => {
    // Arrange
    const creator = openBeside({
      ...own,
      type: "checkbox",
      choices,
      hasOther: true,
    });
    editImage(creator);

    // Act
    set("showOtherItem", false)(creator);

    // Assert
    const survey = saved(creator);
    expect(JSON.stringify(survey)).toContain("keep-me");
    expect(JSON.stringify(survey)).not.toContain("hasOther");
    expect(reopened(survey)).toEqual(reopened(creator.JSON));
  });

  const plugin = { itemProp: "nested-keep" };
  const nested: [string, Item, Edit][] = [
    [
      "a choice",
      {
        type: "checkbox",
        choices: [{ value: 1, text: "a", ...plugin }],
        hasOther: true,
      },
      set("showOtherItem", false),
    ],
    [
      "a matrix column",
      {
        type: "matrix",
        columns: [{ value: 1, text: "a", ...plugin }],
        rows: choices,
        isAllRowRequired: true,
      },
      reset("eachRowRequired"),
    ],
    [
      "a column of a dynamic matrix",
      {
        type: "matrixdynamic",
        columns: [
          { name: "a", cellType: "checkbox", choices, hasOther: true },
          { name: "b", ...plugin },
        ],
      },
      (creator) => {
        const { columns } = question(creator) as { columns: Item[] };
        columns[0].showOtherItem = false;
      },
    ],
    [
      "a question of a dynamic panel",
      {
        type: "paneldynamic",
        templateElements: [
          {
            type: "checkbox",
            name: "t",
            choices: [{ value: 1, text: "a", ...plugin }],
            hasOther: true,
          },
        ],
      },
      (creator) => {
        const { template } = question(creator) as unknown as {
          template: { elements: Item[] };
        };
        template.elements[0].showOtherItem = false;
      },
    ],
    [
      "an unknown validator",
      { type: "text", validators: [{ type: "mysteryRule" }, rule] },
      changeRule,
    ],
  ];

  it.each(nested)(
    "is not saved after an image edit when it would lose %s",
    (_, item, edit) => {
      // Arrange
      const creator = openBeside({ name: "c", ...item });
      editImage(creator);

      // Act
      edit(creator);

      // Assert
      expect(() => saved(creator)).toThrow();
    },
  );

  it.each(nested)(
    "is saved without %s when no image was edited, and the rest is kept",
    (_, item, edit) => {
      // Arrange
      const creator = openBeside({ name: "c", ...item });

      // Act
      edit(creator);

      // Assert
      const survey = saved(creator);
      expect(JSON.stringify(survey)).toContain('"hint":"beside"');
      expect(reopened(survey)).toEqual(reopened(creator.JSON));
    },
  );

  it("is not saved once an image is edited after it was taken", () => {
    // Arrange
    const [[, item, edit]] = nested;
    const creator = openBeside({ name: "c", ...item });
    edit(creator);
    saved(creator);

    // Act
    editImage(creator);

    // Assert
    expect(() => saved(creator)).toThrow();
  });

  it("is saved after an image edit when the author deletes what would be lost", () => {
    // Arrange
    const creator = openBeside({
      name: "c",
      type: "checkbox",
      choices: [{ value: 1, ...plugin }, 2],
      hasOther: true,
    });
    editImage(creator);

    // Act
    (question(creator).choices as Item[]).shift();
    set("showOtherItem", false)(creator);

    // Assert
    expect(reopened(saved(creator))).toEqual(reopened(creator.JSON));
  });

  it("does not keep settings of the type it had before", () => {
    // Arrange
    const creator = open({
      pages: [
        {
          name: "p",
          elements: [
            { ...own, type: "text", inputType: "date" },
            { type: "text", name: "i", title: image(10) },
          ],
        },
      ],
    });
    question(creator, "i").title = image(20);

    // Act
    replaceBy("comment")(creator);

    // Assert
    expect(JSON.stringify(saved(creator))).not.toContain("inputType");
  });
});

describe("a draft with names that SurveyJS reads as one", () => {
  it("keeps the known question and not the unknown one", () => {
    // Arrange
    const creator = open({
      pages: [
        {
          name: "p",
          elements: [
            { type: "text", name: "c " },
            { type: "mysteryWidget", name: "c" },
          ],
        },
      ],
    });

    // Act
    question(creator).title = "New";

    // Assert
    expect(reopened(saved(creator))).toEqual(reopened(creator.JSON));
    expect(JSON.stringify(saved(creator))).not.toContain("mysteryWidget");
  });
});

describe("a draft with a translation that repeats the default text", () => {
  const title = { default: "Old", fr: "Vieux" };
  const openTranslated = (languages: Item) =>
    open({
      pages: [
        {
          name: "p",
          elements: [
            { type: "text", name: "c", hint: "kept", title: languages },
          ],
        },
      ],
    });

  it("is saved with its unknown properties", () => {
    // Arrange
    const creator = openTranslated(title);

    // Act
    creator.survey.getQuestionByName("c").locTitle.setLocaleText("fr", "Old");

    // Assert
    expect(JSON.stringify(saved(creator))).toContain('"hint":"kept"');
  });

  it("does not bring back a translation that was removed", () => {
    // Arrange
    const creator = openTranslated(title);

    // Act
    creator.survey.getQuestionByName("c").locTitle.setLocaleText("fr", "");

    // Assert
    expect(JSON.stringify(saved(creator))).not.toContain("Vieux");
  });
});

describe("a draft opened while the custom questions could not be loaded", () => {
  it("is not saved when the canvas left one of its questions out", () => {
    // Arrange
    const creator = new SurveyCreatorModel({ showJSONEditorTab: true });
    creators.push(creator);
    setCustomQuestionsUnavailable(creator, true);

    // Act
    showSurvey(creator, {
      pages: [{ name: "p", elements: [{ type: "mysteryWidget", name: "m" }] }],
    });

    // Assert
    expect(() => saved(creator)).toThrow("mysteryWidget");
    expect(() => definitionSource(creator)!.wholeSurvey()).toThrow(
      "mysteryWidget",
    );
  });
});

describe("a draft without pages", () => {
  it("keeps unknown properties when it is split over two pages", () => {
    // Arrange
    const creator = open({
      elements: [
        { type: "text", name: "a", hint: "kept" },
        { type: "text", name: "c" },
        { type: "mysteryWidget", name: "m" },
      ],
    });

    // Act
    const page = creator.survey.addNewPage("page2");
    page.addElement(creator.survey.getQuestionByName("c"));

    // Assert
    expect(JSON.stringify(saved(creator))).toContain('"hint":"kept"');
    expect(reopened(saved(creator))).toEqual(reopened(creator.JSON));
  });
});

it("knows the Hub's own question types", () => {
  for (const type of ["dragcategorize", "audiorecorder", "tenantcity"])
    expect(Serializer.findClass(type), type).toBeTruthy();
  expect(Serializer.findProperty("dropdown", "edxDataListId")).toBeTruthy();
});
