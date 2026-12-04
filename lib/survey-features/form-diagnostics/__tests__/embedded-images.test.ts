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

it("does not convert remote catalogs, expressions, custom JSON or submitted values, and lists them as skipped", () => {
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
  expect(review.skipped.map((item) => item.location)).toEqual([
    "Survey › Element 1 (entry) › Choice 1 · imageLink",
    "Survey · elements.0.visibleIf",
    "Survey · elements.0.choicesByUrl.url",
    "Survey · elements.0.choices.0.value",
    "Survey · elements.0.custom.text",
    "Survey · elements.0.defaultValue",
  ]);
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

it("lists an embedded image outside the known fields as skipped, so the count never reads zero", () => {
  // Arrange
  const survey = {
    customLogo: png,
    elements: [{ type: "matrix", name: "m", cells: { r1: { c1: html(png) } } }],
  };

  // Act
  const review = reviewEmbeddedImages(survey);

  // Assert
  expect(review.eligible).toHaveLength(0);
  expect(review.skipped).toEqual([
    { location: "Survey · customLogo", reason: "Not a supported image field. Edit it by hand." },
    { location: "Survey · elements.0.cells.r1.c1", reason: "Not a supported image field. Edit it by hand." },
  ]);
});

it("uploads one file for the same image written padded, unpadded or wrapped", () => {
  // Arrange
  const survey = {
    logo: png,
    title: html("data:image/png;base64,iVBORw0KGgo"),
    description: html("data:image/png;base64,iVBO\r\nRw0K Ggo="),
  };

  // Act
  const review = reviewEmbeddedImages(survey);

  // Assert
  expect(review.eligible.map((item) => item.key)).toEqual(["iVBORw0KGgo=", "iVBORw0KGgo=", "iVBORw0KGgo="]);
  expect(review.files.map((file) => [file.key, file.location, Array.from(file.bytes)])).toEqual([
    ["iVBORw0KGgo=", "Survey · logo", [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  ]);
});

it.each([
  ["png first", ["png", "jpeg"]],
  ["jpeg first", ["jpeg", "png"]],
])("skips PNG bytes declared as JPEG whatever comes %s", (_, order) => {
  // Arrange
  const [title, description] = order.map((type) => html(`data:image/${type};base64,iVBORw0KGgo=`));

  // Act
  const review = reviewEmbeddedImages({ title, description });

  // Assert
  expect(review.eligible.map((item) => item.field.location)).toEqual([`Survey · ${order[0] === "png" ? "title" : "description"}`]);
  expect(review.skipped.map((item) => item.reason)).toEqual(["Image bytes do not match the declared format."]);
});
