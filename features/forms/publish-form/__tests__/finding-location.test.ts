import { expect, it } from "vitest";
import { findingLocation } from "../finding-location";

it.each([
  [{ element: "/pages/name:page1/elements/name:city" }, "Question city"],
  [{ element: "/pages/name:p/elements/name:a~1b~0c" }, "Question a/b~c"],
  [
    { element: "/pages/name:p/elements/name:panel/elements/index:1" },
    "Question 2",
  ],
  [{ page: "/pages/name:page1" }, "Page page1"],
  [{ page: "/pages/index:0" }, "Page 1"],
  [{ property: "pages" }, undefined],
])("names the place of %j", (path, place) => {
  expect(findingLocation(path)).toBe(place);
});
