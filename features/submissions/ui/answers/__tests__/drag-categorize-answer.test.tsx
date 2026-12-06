import { render, waitFor } from "@testing-library/react";
import { Model, type Question } from "survey-core";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { RichTextImagePolicy } from "@/components/common/rich-text";
import { clientStorageConfig } from "@/features/asset-storage/__tests__/test-storage-config";
import { AssetStorageClientProvider } from "@/features/asset-storage/ui/asset-storage.context";
import { RichTextImageDisplay } from "@/features/asset-storage/ui/rich-text-image-display";
import { DesignerRuntimeProvider } from "@/lib/designer-runtime";
import { dragCategorizeExtension } from "@/lib/questions/drag-categorize/drag-categorize.extension";
import { syncSingleCarryForwardTarget } from "@/lib/survey-features/carry-forward/use-cases/sync-carry-forward-target";
import AnswerViewer from "../answer-viewer";

const BOLD_LINK_LABEL =
  '<strong>Bold</strong> <a href="https://example.com/terms">terms</a>';
/** An image Hub never loads (plain http), so only its alt text can name it. */
const IMAGE_ONLY_LABEL =
  '<img alt="Sunrise" src="http://cdn.example.com/a.png">';
const NO_ALT_IMAGE_LABEL = '<img src="http://cdn.example.com/b.png">';

const RESPONDENT_VALUES = [
  "<b>x</b>",
  "<img src=x onerror=alert(1)>",
  "<script>alert(1)</script>",
];

const storage = clientStorageConfig({ isPrivate: true });
const STORED_SRC = `https://${storage.hostName}/content/t/2/item.png`;
const SIGNED_SRC = `${STORED_SRC}?signature=temporary`;

function storedQuestion(): Question {
  const model = new Model({
    elements: [
      {
        type: "dragcategorize",
        name: "q",
        choices: [
          {
            value: "stored",
            text: `<img alt="Stored badge" src="${STORED_SRC}"> <b>Stored</b>`,
          },
        ],
        zones: [{ value: "zone_a", text: "Zone A" }],
      },
    ],
  });
  model.data = { q: { zone_a: ["stored"] } };
  return model.getQuestionByName("q");
}

function renderOnDetails(question: Question) {
  return render(
    <DesignerRuntimeProvider initialState={{ formId: "1", submissionId: "2" }}>
      <AssetStorageClientProvider config={storage}>
        <RichTextImagePolicy allowedHosts={[storage.hostName]}>
          <RichTextImageDisplay>
            <AnswerViewer forQuestion={question} />
          </RichTextImageDisplay>
        </RichTextImagePolicy>
      </AssetStorageClientProvider>
    </DesignerRuntimeProvider>,
  );
}

function authorQuestion(): Question {
  const model = new Model({
    elements: [
      {
        type: "dragcategorize",
        name: "q",
        choices: [
          { value: "rich", text: BOLD_LINK_LABEL },
          { value: "item_img", text: IMAGE_ONLY_LABEL },
          { value: "item_bare", text: NO_ALT_IMAGE_LABEL },
        ],
        zones: [{ value: "zone_a", text: "<em>Zone A</em>" }],
      },
    ],
  });
  model.data = { q: { zone_a: ["rich", "item_img", "item_bare"] } };
  return model.getQuestionByName("q");
}

/** Items carried forward from a lazy-loaded tagbox: the respondent's own values. */
function carriedQuestion(): Question {
  const model = new Model({
    elements: [
      { type: "tagbox", name: "src", choicesLazyLoadEnabled: true },
      {
        type: "dragcategorize",
        name: "q",
        zones: [{ value: "zone_a", text: "Zone A" }],
        edxCarryForwardEnabled: true,
        edxCarryForwardSources: ["src"],
        edxCarryForwardMode: "selected",
      },
    ],
  });
  model.data = { src: RESPONDENT_VALUES };
  const question = model.getQuestionByName("q");
  syncSingleCarryForwardTarget(
    model,
    question as Parameters<typeof syncSingleCarryForwardTarget>[1],
  );
  question.value = { zone_a: RESPONDENT_VALUES };
  return question;
}

/** An author label that pipes a respondent's answer: SurveyJS hands it out processed. */
function pipedQuestion(): Question {
  const model = new Model({
    elements: [
      { type: "text", name: "name" },
      {
        type: "dragcategorize",
        name: "q",
        choices: [{ value: "bin", text: "<b>Bin for {name}</b>" }],
        zones: [{ value: "zone_a", text: "Zone A" }],
      },
    ],
  });
  model.data = { name: "Alice", q: { zone_a: ["bin"] } };
  return model.getQuestionByName("q");
}

describe("drag-categorize answer on Submission Details", () => {
  beforeAll(() => {
    dragCategorizeExtension.onInit?.();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders the author's item and zone labels as rich text", () => {
    // Act
    const { container } = render(
      <AnswerViewer forQuestion={authorQuestion()} />,
    );

    // Assert
    expect(container.querySelector("strong")?.textContent).toBe("Bold");
    expect(container.querySelector("a")?.getAttribute("href")).toBe(
      "https://example.com/terms",
    );
    expect(container.querySelector("em")?.textContent).toBe("Zone A");
  });

  it("shows a stored item image through a signed read", async () => {
    // Arrange
    const fetchRead = vi.fn(() =>
      Promise.resolve(
        Response.json({ resolved: { [STORED_SRC]: { url: SIGNED_SRC } } }),
      ),
    );
    vi.stubGlobal("fetch", fetchRead);

    // Act
    const { getByRole } = renderOnDetails(storedQuestion());

    // Assert
    await waitFor(() =>
      expect(getByRole("img").getAttribute("src")).toBe(SIGNED_SRC),
    );
    expect(getByRole("img").getAttribute("alt")).toBe("Stored badge");
    const [url, init] = fetchRead.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toContain("/api/hub/v0/storage/read-urls");
    expect(JSON.parse(String(init.body))).toEqual({
      urls: [STORED_SRC],
      formId: "1",
      submissionId: "2",
    });
  });

  it("shows a stored item imageUrl through a signed read, never unsigned", async () => {
    // Arrange
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          Response.json({ resolved: { [STORED_SRC]: { url: SIGNED_SRC } } }),
        ),
      ),
    );
    const model = new Model({
      elements: [
        {
          type: "dragcategorize",
          name: "q",
          choices: [{ value: "pic", text: "Picture", imageUrl: STORED_SRC }],
          zones: [{ value: "zone_a", text: "Zone A" }],
        },
      ],
    });
    model.data = { q: { zone_a: ["pic"] } };
    const sources: (string | null)[] = [];

    // Act
    const { container } = renderOnDetails(model.getQuestionByName("q"));
    const firstImage = container.querySelector("img");
    sources.push(firstImage?.getAttribute("src") ?? null);

    // Assert
    await waitFor(() =>
      expect(container.querySelector("img")?.getAttribute("src")).toBe(
        SIGNED_SRC,
      ),
    );
    expect(sources).not.toContain(STORED_SRC);
    expect(container.querySelector("img")?.getAttribute("alt")).toBe("Picture");
  });

  it("names an image-only item by its alt text, never its id", () => {
    // Act
    const { container } = render(
      <AnswerViewer forQuestion={authorQuestion()} />,
    );

    // Assert
    const text = container.textContent ?? "";
    expect(text).toContain("Sunrise");
    expect(text).not.toContain("item_img");
    expect(text).not.toContain("item_bare");
  });

  it("never renders carried-forward respondent text as HTML", () => {
    // Arrange
    const question = carriedQuestion();
    const carried = (question as unknown as { choices: { value: unknown }[] })
      .choices;

    // Act
    const { container } = render(<AnswerViewer forQuestion={question} />);

    // Assert: carry forward put the values in the live choices, where the
    // author set would pick them up without the carry-forward skip
    expect(carried.map((item) => item.value)).toEqual(RESPONDENT_VALUES);
    const badges = [...container.querySelectorAll("[data-slot='badge']")];
    // Tags stripped, as for every respondent value on the page; a value that
    // is only markup shows as typed, inert, instead of an empty badge
    expect(badges.map((badge) => badge.textContent)).toEqual([
      "x",
      "<img src=x onerror=alert(1)>",
      "<script>alert(1)</script>",
    ]);
    expect(container.querySelector("b, img, script")).toBeNull();
  });

  it("shows a piped author label as plain text, not raw markup", () => {
    // Act
    const { container } = render(
      <AnswerViewer forQuestion={pipedQuestion()} />,
    );

    // Assert
    const badge = container.querySelector("[data-slot='badge']");
    expect(badge?.textContent).toBe("Bin for Alice");
  });
});
