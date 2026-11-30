import { expect, it } from "vitest";
import { readChoice } from "../interaction";

it.each([
  ["productScope", "offline_access"], ["productScope", "forms:write"],
  ["renewal", "true"], ["decision", "deny"], ["approvedScopes", "forms:read"],
])("rejects an invalid posted %s value", (field, value) => {
  // Arrange
  const form = new FormData();
  form.set("decision", "allow");
  form.append(field, value);

  // Act & Assert
  expect(readChoice(form)).toBeNull();
});

it("does not collapse duplicate renewal values into one approval", () => {
  const form = new FormData();
  form.set("decision", "allow");
  form.append("renewal", "yes");
  form.append("renewal", "yes");
  expect(readChoice(form)).toBeNull();
});
