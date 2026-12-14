import { expect, test } from "@playwright/test";
import { SignInPage } from "../../pages/auth/sign-in.page";
import { publishE2eForm } from "../../utils/form-api";
import { e2eCredentials, signInE2eApi } from "../../utils/screen-out-api";

const question = { type: "text", name: "lines", title: "Read the lines", description: "Top" };
const definition = { pages: [{ name: "page", elements: [question] }] };

test("keeps Home, End and the line keys on the current Shift+Enter line", async ({ page }) => {
  test.setTimeout(120_000);
  const api = await signInE2eApi();
  const id = await publishE2eForm(api, {
    name: `Lines ${Date.now()}`, definitionJson: JSON.stringify(definition), isPublic: false, limitOnePerUser: false,
  });
  try {
    const { email, password } = e2eCredentials()!;
    await new SignInPage(page).performSignInFlow(email, password);
    await page.goto(`/forms/${id}/design`);
    await page.locator(".svc-question__content").filter({ hasText: question.title }).click();
    const field = page.locator('.spg-question[data-name="description"]:visible');
    if (!await field.isVisible()) await page.getByRole("button", { name: "General", exact: true }).click();
    const editor = field.locator(".tiptap");
    await editor.click();
    // Caret after "Top": the keys under test must not place it.
    await editor.evaluate(root => {
      root.ownerDocument.getSelection()?.setBaseAndExtent(root, root.childNodes.length, root, root.childNodes.length);
    });

    await page.keyboard.press("Shift+Enter");
    await page.keyboard.type("Middle");
    await page.keyboard.press("Shift+Enter");
    await page.keyboard.type("Bottom");

    // macOS maps Home/End to scrolling in WebKit and Firefox; its line keys are ⌘← / ⌘→.
    const mac = process.platform === "darwin";
    const lineEnd = mac ? "Meta+ArrowRight" : "End";
    const passes = [["Home", "End"], mac ? ["Meta+ArrowLeft", "Meta+ArrowRight"] : ["Home", "End"]];
    const middles: string[] = [];
    for (const [start, end] of passes) {
      await page.keyboard.press("ArrowUp");
      await page.keyboard.press(start);
      await page.keyboard.type("[");
      await page.keyboard.press(end);
      await page.keyboard.type("]");
      const lines = (await editor.innerText()).replace(/\n$/, "").split("\n");
      expect([lines.length, lines[0], lines[2]]).toEqual([3, "Top", "Bottom"]);
      middles.push(lines[1]);
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press(lineEnd);
    }

    // Home and End never leave the middle line; the line keys reach its start and end.
    expect(middles[0].replaceAll(/[[\]]/g, "")).toBe("Middle");
    expect(middles[1]).toMatch(/^\[.*\]$/);
    expect(middles[1].replaceAll(/[[\]]/g, "")).toBe("Middle");
  } finally {
    const deleted = await api.forms.delete(id);
    if (!deleted.success) throw new Error(deleted.error.message);
  }
});
