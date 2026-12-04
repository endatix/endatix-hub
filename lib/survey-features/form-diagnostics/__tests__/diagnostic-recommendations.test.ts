import { expect, it } from "vitest";
import { choiceListCheck } from "../diagnostic-recommendations";
import { getUtf8ByteLength } from "@/lib/utils/string-utils";
import { ESTIMATED_LINK_BYTES, estimatedImageSavings, sizeChange } from "../definition-size";

const definitionBytes = (value: unknown) => getUtf8ByteLength(JSON.stringify(value));
import { replaceEmbeddedImages, reviewEmbeddedImages } from "../embedded-images";

const png = "data:image/png;base64,iVBORw0KGgo=";
it("estimates encoded bytes per placement, including when the stored links would be larger", () => {
  const source = { title: `<img src="${png}"><b>é</b><img src='${png}'>` };
  const review = reviewEmbeddedImages(source);
  const url = "https://cdn.example/content/f/1/test.png";
  const after = replaceEmbeddedImages(source, review, new Map([[review.files[0].key, url]]));

  expect(review.files).toHaveLength(1);
  expect(estimatedImageSavings(review)).toBe(2 * (png.length - ESTIMATED_LINK_BYTES));
  expect(definitionBytes(source)).toBe(Buffer.byteLength(JSON.stringify(source)));
  expect(sizeChange(definitionBytes(source), definitionBytes(after)).delta).toBe(2 * (png.length - url.length));
});

it("uses only convertible inline lists for size and count recommendations", () => {
  const choices = Array.from({length: 1200}, (_, i) => `${i}${"x".repeat(96)}`);
  const question = { type: "radiogroup", name: "pick", choices };
  const check = (elements: object[]) => choiceListCheck({ elements }, true);
  expect(check([question])).toMatchObject({ recommended: false, count: 0 });
  expect(check([question, { type: "dropdown", name: "tiny", choices: ["A"] }])).toMatchObject({ recommended: false, count: 1 });
  expect(check([{ ...question, type: "tagbox" }])).toMatchObject({ recommended: true, count: 1 });
  expect(choiceListCheck({ elements: [{ ...question, type: "dropdown" }] }, false).count).toBe(0);
  expect(check([{...question,type:"dropdown",choices:Array(220).fill("repeated")}])).toMatchObject({recommended:false,eligible:0,impact:0});
});

it("models the stored binding and applies the converter's default threshold when comparing actions", () => {
  const values = Array.from({length:220}, (_,i) => `Choice ${i}`);
  const eligible = {type:"dropdown", name:"city", choices:values};
  const ineligible = {type:"dropdown",name:"other",choices:["x".repeat(200000)]};
  const check = choiceListCheck({elements:[eligible,ineligible]},true);
  const projected = {...eligible,choices:[],edxDataListId:"1000000000000000000",choicesLazyLoadEnabled:true};
  expect(check.impact).toBe(definitionBytes(eligible)-definitionBytes(projected));
  expect(check.recommended).toBe(true);
});
