// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { buildSampleResponse } from "../build-sample-response";
import { prepareSurvey } from "../prepare-survey";

async function sampleOf(definition: object, extensionsEnabled = true) {
  const bind = await prepareSurvey({ definition, extensionsEnabled });
  return buildSampleResponse(definition, bind);
}

describe("prepareSurvey", () => {
  it("answers each panel of a question loop", async () => {
    // Arrange
    const definition = {
      pages: [
        {
          elements: [
            { type: "checkbox", name: "brands", choices: ["a", "b", "c"] },
          ],
        },
        {
          elements: [
            {
              type: "paneldynamic",
              name: "loop",
              loopSource: ["brands"],
              templateElements: [
                { type: "text", name: "why", isRequired: true },
              ],
            },
          ],
        },
      ],
    };

    // Act
    const sample = await sampleOf(definition);

    // Assert
    expect(sample).toMatchObject({
      ok: true,
      data: {
        brands: ["a", "b"],
        loop: [{ why: expect.any(String) }, { why: expect.any(String) }],
      },
    });
  });

  it("registers a custom question that came with the form", async () => {
    // Arrange
    const definition = {
      elements: [{ type: "samplecity", name: "city", isRequired: true }],
    };
    const customQuestions = [
      JSON.stringify({
        name: "samplecity",
        title: "City",
        questionJSON: { type: "dropdown", choices: ["Sofia"] },
      }),
    ];

    // Act
    const bind = await prepareSurvey({
      definition,
      customQuestions,
      extensionsEnabled: true,
    });

    // Assert
    expect(buildSampleResponse(definition, bind)).toEqual({
      ok: true,
      data: { city: "Sofia" },
    });
  });

  it("asks a data list for nothing, and reports the question that needs it", async () => {
    // Arrange
    const fetched = vi.spyOn(globalThis, "fetch");
    const definition = {
      elements: [
        {
          type: "dropdown",
          name: "country",
          isRequired: true,
          edxDataListId: "77",
          choicesLazyLoadEnabled: true,
        },
      ],
    };

    // Act
    const sample = await sampleOf(definition);

    // Assert
    expect(sample).toMatchObject({
      ok: false,
      blockedBy: [{ name: "country" }],
    });
    expect(fetched).not.toHaveBeenCalled();
  });
});
