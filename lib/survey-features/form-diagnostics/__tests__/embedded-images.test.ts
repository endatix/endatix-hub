import { expect, it } from "vitest";
import {
  reviewEmbeddedImages,
  replaceEmbeddedImages,
} from "../embedded-images";

const png = "data:image/png;base64,iVBORw0KGgo=";
const stored = "https://storage.example/content/f/1/a.png";

const html = (src: string) =>
  `<img  style='width:100%; max-width:100px' SRC = '${src}'><b>Caption</b>`;
const definition = (src: string) => ({
  pages: [
    {
      name: "page",
      elements: [
        {
          type: "radiogroup",
          name: "question",
          visible: true,
          choices: [
            {
              value: "stable",
              text: { default: html(src) + html(src), fr: html(src) },
            },
          ],
        },
      ],
    },
  ],
  description: `<img srcset='${png} 2x'><img src='https://example.invalid/external'>`,
});
it("replaces only source spans, using one file across locales and repeated placements", () => {
  // Arrange
  const source = definition(png);

  // Act
  const review = reviewEmbeddedImages(source);
  const result = replaceEmbeddedImages(
    source,
    review,
    new Map([[review.files[0].key, stored]]),
  );

  // Assert
  expect(review.eligible).toHaveLength(3);
  expect(review.skipped).toHaveLength(1);
  expect(review.files).toHaveLength(1);
  expect(review.files[0].bytes).toHaveLength(8);
  expect(result).toEqual(definition(stored));
  expect(source).toEqual(definition(png));
  expect(reviewEmbeddedImages(result).eligible).toHaveLength(0);
});

it("does not traverse remote catalogs, expressions, custom JSON or submitted values", () => {
  // Arrange
  const survey = {
    elements: [
      {
        type: "imagepicker",
        name: "entry",
        visibleIf: html(png),
        choicesByUrl: { url: html(png) },
        choices: [{ value: html(png), imageLink: png }],
        custom: { text: html(png) },
        defaultValue: png,
      },
    ],
  };

  // Act
  const review = reviewEmbeddedImages(survey);

  // Assert
  expect(review.eligible).toHaveLength(0);
  expect(review.skipped).toHaveLength(1);
  expect(review.skipped[0].location).toContain("imageLink");
});

it("reports malformed bytes, unsupported formats, CSS, and ambiguous attributes individually", () => {
  // Arrange
  const survey = {
    title: html("data:image/png;base64,AAAA"),
    description: html("data:image/svg+xml;base64,AAAA"),
    completedHtml: `<img src="${png}" src="${png}"><span style="background:url(${png})"></span>`,
  };

  // Act
  const review = reviewEmbeddedImages(survey);

  // Assert
  expect(review.files).toHaveLength(0);
  expect(review.skipped).toHaveLength(5);
});

const storedFor = (review: ReturnType<typeof reviewEmbeddedImages>) =>
  new Map(review.files.map((file) => [file.key, stored]));

it("converts a src written with character references and keeps the tag well formed", () => {
  // Arrange
  const survey = { title: `<img src="data:image/png;base64,iVBORw0KGgo&#61;">` };

  // Act
  const review = reviewEmbeddedImages(survey);

  // Assert
  expect(review.skipped).toEqual([]);
  expect(replaceEmbeddedImages(survey, review, storedFor(review))).toEqual({ title: `<img src="${stored}">` });
});

it("gives malformed HTML its own skip reason instead of CSS or srcset", () => {
  // Arrange
  const survey = { title: `<img src=${png}/>` };

  // Act
  const review = reviewEmbeddedImages(survey);

  // Assert
  expect(review.skipped).toEqual([{ location: "Survey · title", reason: "The HTML around this image is malformed. Edit it by hand." }]);
});

it("converts an unquoted src closed by /> and a base64 payload wrapped across lines", () => {
  // Arrange
  const survey = {
    title: "<img src=data:image/png;base64,iVBORw0KGgo/>",
    description: `<img src="data:image/png;base64,iVBO\nRw0KGgo=">`,
  };

  // Act
  const review = reviewEmbeddedImages(survey);

  // Assert
  expect(replaceEmbeddedImages(survey, review, storedFor(review))).toEqual({
    title: `<img src=${stored}>`,
    description: `<img src="${stored}">`,
  });
});
