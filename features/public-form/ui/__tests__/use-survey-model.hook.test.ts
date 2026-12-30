// @vitest-environment jsdom
import { renderHook, waitFor } from "@testing-library/react";
import type { SurveyModel } from "survey-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TelemetryLogger } from "@/features/telemetry";
import type { Submission } from "@/lib/endatix-api";
import type { ResponsePage } from "../../application/response-end";
import type { FormRuntimeContextValue } from "@/lib/form-runtime/form-runtime.context";
import { useSurveyModel } from "../use-survey-model.hook";

vi.mock("@/features/telemetry", () => ({
  TelemetryLogger: { error: vi.fn() },
}));
const { mockUseSearchParamsVariables } = vi.hoisted(() => {
  const handlers = { processSearchParams: vi.fn(), cleanupUrl: vi.fn() };
  return { mockUseSearchParamsVariables: vi.fn(() => handlers) };
});
vi.mock("../../application/use-search-params-variables.hook", () => ({
  useSearchParamsVariables: mockUseSearchParamsVariables,
}));

const { enqueueSubmission } = vi.hoisted(() => ({
  enqueueSubmission: vi.fn(),
}));
vi.mock("../../application/submission-queue", () => ({
  useSubmissionQueue: () => ({ enqueueSubmission }),
}));

it("gives the query-string save the link's token", () => {
  // Arrange & Act
  renderHook(() =>
    useSurveyModel({ formId: "1", definition: "{}", urlToken: "link-token" }),
  );

  // Assert
  expect(mockUseSearchParamsVariables).toHaveBeenCalledWith("1", {
    urlToken: "link-token",
  });
});

it("reports an initialization failure without logging definition contents", async () => {
  // Arrange & Act
  const { result } = renderHook(() =>
    useSurveyModel({ formId: "1", definition: "private malformed definition" }),
  );

  // Assert
  await waitFor(() =>
    expect(result.current.error).toBe("Failed to initialize survey"),
  );
  expect(TelemetryLogger.error).toHaveBeenCalledExactlyOnceWith(
    "Failed to initialize survey",
    undefined,
    { failureKind: "syntax" },
  );
});

it("resumes on the saved page with translated controls and restored answers", async () => {
  // Arrange
  const submission: Submission = {
    id: "1",
    formId: "2",
    formDefinitionId: "3",
    createdAt: new Date(),
    isComplete: false,
    status: "draft",
    token: "",
    currentPage: 1,
    jsonData: '{"name":"Ada"}',
    metadata: '{"variables":{"team":"West"}}',
  };
  const definition = JSON.stringify({
    locale: "fr-CA",
    pages: [
      { elements: [{ type: "text", name: "name" }] },
      { elements: [{ type: "text", name: "email" }] },
    ],
  });

  // Act
  const { result } = renderHook(() =>
    useSurveyModel({ formId: submission.formId, definition, submission }),
  );

  // Assert
  await waitFor(() => expect(result.current.surveyModel).not.toBeNull());
  const model = result.current.surveyModel;
  expect(model?.currentPageNo).toBe(1);
  expect(model?.pageNextText).toBe("Suivant");
  expect(model?.data.name).toBe("Ada");
  expect(model?.getVariable("team")).toBe("West");
});

it.each([
  { viewport: "a phone", width: 375, mobile: true },
  { viewport: "a desktop", width: 1280, mobile: false },
])(
  "lays the survey out for $viewport from its first render",
  async ({ width, mobile }) => {
    // Arrange
    vi.stubGlobal("innerWidth", width);
    const definition = JSON.stringify({
      elements: [
        {
          type: "checkbox",
          name: "brands",
          colCount: 3,
          choices: ["a", "b", "c"],
        },
      ],
    });

    // Act
    const { result } = renderHook(() =>
      useSurveyModel({ formId: "1", definition }),
    );

    // Assert
    await waitFor(() => expect(result.current.surveyModel).toBeTruthy());
    expect(result.current.surveyModel?.isMobile).toBe(mobile);
    vi.unstubAllGlobals();
  },
);

it("restores a loop's answers for a brand that only a personalization variable shows", async () => {
  // Arrange
  const brands = {
    type: "checkbox",
    name: "brands",
    choices: [{ value: "a", visibleIf: "{tier}='gold'" }],
  };
  const loop = {
    type: "paneldynamic",
    name: "loop",
    loopSource: ["brands"],
    templateElements: [{ type: "text", name: "why" }],
  };
  const definition = JSON.stringify({ elements: [brands, loop] });
  const entry = { itemText: "a", itemValue: "a", loopIndex: 0, why: "x" };
  const data = { brands: ["a"], loop: [entry] };
  const submission = {
    id: "1",
    jsonData: JSON.stringify(data),
    personalization: { variables: { tier: "gold" } },
  } as never;

  // Act
  const { result } = renderHook(() =>
    useSurveyModel({ formId: "7", definition, submission }),
  );

  // Assert
  await waitFor(() => expect(result.current.surveyModel).toBeTruthy());
  expect(result.current.surveyModel!.data).toEqual(data);
});

describe("filling in the answers of an ended response", () => {
  const LOOP = {
    type: "paneldynamic",
    name: "loop",
    loopSource: ["brands"],
    templateElements: [
      { type: "text", name: "why" },
      { type: "radiogroup", name: "score", choices: [1, 2] },
    ],
  };
  const BRANDS = {
    type: "checkbox",
    name: "brands",
    choices: ["a", "b", "c"],
  };
  const entry = (brand: string, loopIndex: number, more = {}) => ({
    itemText: brand,
    itemValue: brand,
    loopIndex,
    why: `because ${brand}`,
    ...more,
  });
  /** What the link does. */
  const setsVariable = (name: string, value: unknown) =>
    mockUseSearchParamsVariables().processSearchParams.mockImplementationOnce(
      (model: SurveyModel) => model.setVariable(name, value),
    );
  const formRuntime = {
    stateRef: { current: { formId: "7", respondentKey: "anonymous" } },
    updateState: vi.fn(),
  } as unknown as FormRuntimeContextValue;
  const page: ResponsePage = {
    getShown: () => undefined,
    onSaved: vi.fn(),
    openFirst: async () => "new",
  };
  /** Opens the form in a tab that kept these answers. */
  const openWith = async (
    elements: object[],
    answers: Record<string, { type: string; value: unknown }>,
    {
      variables = {},
      calculatedValues = [],
    }: {
      variables?: Record<string, unknown>;
      calculatedValues?: object[];
    } = {},
  ) => {
    const kept = JSON.stringify({
      keptAt: Date.now(),
      person: "anonymous",
      link: "[]",
      answers,
      variables,
    });
    sessionStorage.setItem("endatix-carried-answers:7", kept);
    const definition = JSON.stringify({ elements, calculatedValues });
    const { result } = renderHook(() =>
      useSurveyModel({ formId: "7", definition, formRuntime, page }),
    );
    await waitFor(() => expect(result.current.surveyModel).toBeTruthy());
    return result.current.surveyModel!.data;
  };

  afterEach(() => sessionStorage.clear());

  it("keeps the answers inside a question loop, without those that no longer fit", async () => {
    // Act
    const data = await openWith([BRANDS, LOOP], {
      brands: { type: "checkbox", value: ["b", "c"] },
      loop: {
        type: "paneldynamic",
        value: [
          entry("b", 0, { score: 2 }),
          entry("c", 1, { score: 9, removed: "x" }),
        ],
      },
    });

    // Assert
    expect(data).toEqual({
      brands: ["b", "c"],
      loop: [entry("b", 0, { score: 2 }), entry("c", 1)],
    });
  });

  it("keeps the answers of a loop inside another loop", async () => {
    // Arrange
    const inner = { ...LOOP, name: "inner", loopSource: ["parts"] };
    const outer = {
      ...LOOP,
      name: "outer",
      templateElements: [
        { type: "checkbox", name: "parts", choices: ["x", "y"] },
        inner,
      ],
    };
    const value = [
      {
        itemText: "b",
        itemValue: "b",
        loopIndex: 0,
        parts: ["y"],
        inner: [entry("y", 0)],
      },
    ];

    // Act
    const data = await openWith([BRANDS, outer], {
      brands: { type: "checkbox", value: ["b"] },
      outer: { type: "paneldynamic", value },
    });

    // Assert
    expect(data.outer).toEqual(value);
  });

  it("keeps the answers of a loop inside a plain dynamic panel", async () => {
    // Arrange
    const people = {
      type: "paneldynamic",
      name: "people",
      templateElements: [
        { type: "checkbox", name: "parts", choices: ["x", "y"] },
        { ...LOOP, name: "inner", loopSource: ["parts"] },
      ],
    };
    const value = [
      { parts: ["x", "y"], inner: [entry("x", 0), entry("y", 1)] },
      { parts: ["y"], inner: [entry("y", 0)] },
    ];

    // Act
    const data = await openWith([people], {
      people: { type: "paneldynamic", value },
    });

    // Assert
    expect(data).toEqual({ people: value });
  });

  it("keeps a loop's answers for a brand that only the link's variable shows", async () => {
    // Arrange
    setsVariable("src", 1);
    const brands = {
      ...BRANDS,
      choices: [{ value: "a", visibleIf: "{src}=1" }, "b"],
    };
    const kept = {
      brands: { type: "checkbox", value: ["a", "b"] },
      loop: { type: "paneldynamic", value: [entry("a", 0), entry("b", 1)] },
    };

    // Act
    const data = await openWith([brands, LOOP], kept);

    // Assert
    expect(data).toEqual({
      brands: ["a", "b"],
      loop: [entry("a", 0), entry("b", 1)],
    });
  });

  it("keeps an answer carried forward from a choice that only the link's variable shows", async () => {
    // Arrange
    setsVariable("src", 1);
    const first = {
      type: "checkbox",
      name: "first",
      choices: [{ value: "a", visibleIf: "{src}=1" }, "b"],
    };
    const brands = {
      type: "checkbox",
      name: "brands",
      choicesFromQuestion: "first",
    };

    // Act
    const data = await openWith([first, brands, LOOP], {
      first: { type: "checkbox", value: ["a", "b"] },
      brands: { type: "checkbox", value: ["a", "b"] },
      loop: { type: "paneldynamic", value: [entry("a", 0), entry("b", 1)] },
    });

    // Assert
    expect(data).toEqual({
      first: ["a", "b"],
      brands: ["a", "b"],
      loop: [entry("a", 0), entry("b", 1)],
    });
  });

  it("keeps the answers of two loops that share their entries, and drops those of removed questions", async () => {
    // Arrange
    const second = {
      ...LOOP,
      name: "second",
      valueName: "loop",
      templateElements: [{ type: "text", name: "more", showCommentArea: true }],
    };
    const kept = entry("a", 0, { more: "x", "more-Comment": "y" });

    // Act
    const data = await openWith([BRANDS, LOOP, second], {
      brands: { type: "checkbox", value: ["a"] },
      loop: { type: "paneldynamic", value: [{ ...kept, "why-not": "z" }] },
    });

    // Assert
    expect(data.loop).toEqual([kept]);
  });

  it("never gives an answer to another item when a loop loses one", async () => {
    // Arrange: "vip" is no longer offered, and only it showed the part "x".
    const outer = {
      ...LOOP,
      name: "outer",
      templateElements: [
        { type: "radiogroup", name: "seat", choices: ["standard"] },
        {
          type: "checkbox",
          name: "parts",
          choices: [{ value: "x", visibleIf: "{panel.seat}='vip'" }, "y"],
        },
        { ...LOOP, name: "inner", loopSource: ["parts"] },
      ],
    };
    const b = { itemText: "b", itemValue: "b", loopIndex: 0 };

    // Act
    const data = await openWith([BRANDS, outer], {
      brands: { type: "checkbox", value: ["b"] },
      outer: {
        type: "paneldynamic",
        value: [
          {
            ...b,
            seat: "vip",
            parts: ["x", "y"],
            inner: [entry("x", 0), entry("y", 1)],
          },
        ],
      },
    });

    // Assert
    const inner = (data.outer as { inner: object[] }[])[0].inner;
    expect(inner).toEqual([entry("y", expect.any(Number))]);
  });

  it("keeps a choice that only the link's variable makes visible", async () => {
    // Arrange
    setsVariable("src", 1);
    const choices = [
      { value: "vip", visibleIf: "{src}=1" },
      { value: "staff", visibleIf: "{src}=2" },
    ];

    // Act
    const data = await openWith(
      [
        { type: "radiogroup", name: "seat", choices },
        { type: "radiogroup", name: "meal", choices },
      ],
      {
        seat: { type: "radiogroup", value: "vip" },
        meal: { type: "radiogroup", value: "staff" },
      },
    );

    // Assert
    expect(data).toEqual({ seat: "vip" });
  });

  describe("with the variables of the link that opened it", () => {
    const seat = {
      type: "radiogroup",
      name: "seat",
      choices: [
        { value: "vip", visibleIf: "{src}=1" },
        { value: "staff", visibleIf: "{src}=2" },
      ],
    };
    const answer = (value: string) => ({ seat: { type: "radiogroup", value } });
    const saved = () => {
      const [data] = enqueueSubmission.mock.lastCall ?? [];
      return { ...data, metadata: JSON.parse(data?.metadata ?? "{}") };
    };

    it("keeps an answer that depends on a variable the page has no more, and saves both", async () => {
      // Act
      const data = await openWith([seat], answer("vip"), {
        variables: { src: "1" },
      });

      // Assert
      expect(data).toEqual({ seat: "vip" });
      expect(saved()).toMatchObject({
        jsonData: JSON.stringify({ seat: "vip" }),
        metadata: { variables: { src: "1" } },
      });
    });

    it("saves variables that the next visit can read, without the calculated ones", async () => {
      // Arrange
      const total = { name: "total", expression: "{brands}" };
      const kept = { brands: { type: "checkbox", value: ["a"] } };

      // Act
      await openWith([BRANDS], kept, {
        variables: { src: "1" },
        calculatedValues: [total],
      });

      // Assert
      expect(saved().metadata.variables).toEqual({ src: "1" });
    });

    it("leaves a variable alone that the page set itself", async () => {
      // Arrange
      setsVariable("src", "2");

      // Act
      const data = await openWith([seat], answer("vip"), {
        variables: { src: "1" },
      });

      // Assert
      expect(data).toEqual({});
    });

    it("saves the variables also when no answer fits any more", async () => {
      // Act
      await openWith([seat], answer("gone"), { variables: { src: "1" } });

      // Assert
      expect(saved()).toMatchObject({ metadata: { variables: { src: "1" } } });
      expect(saved().jsonData).toBeUndefined();
    });
  });
});
