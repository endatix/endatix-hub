import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TextDiff } from "..";

const diffCalls = vi.hoisted(() => [] as unknown[][]);

vi.mock("diff", async (importOriginal) => {
  const actual = await importOriginal<typeof import("diff")>();
  return {
    ...actual,
    structuredPatch: (...args: Parameters<typeof actual.structuredPatch>) => {
      diffCalls.push(args);
      return actual.structuredPatch(...args);
    },
  };
});

const lines = (count: number, prefix = "line") =>
  Array.from({ length: count }, (_, index) => `${prefix} ${index + 1}`);

function renderDiff(before: string, after: string) {
  render(<TextDiff before={before} after={after} aria-label="Terms changes" />);
  return screen.getByRole("region", { name: "Terms changes" });
}

describe("TextDiff", () => {
  afterEach(() => {
    diffCalls.length = 0;
  });

  it("marks added and removed lines for screen readers, and leaves context lines unmarked", () => {
    // Act
    const diff = renderDiff("one\ntwo\nthree\n", "one\n2\nthree\n");

    // Assert
    expect(diff.textContent).toContain("removed: -two");
    expect(diff.textContent).toContain("added: +2");
    const context = screen.getByText("one");
    expect(context.querySelector(".sr-only")).toBeNull();
  });

  it("collapses unchanged stretches to the context around each change", () => {
    // Arrange
    const before = lines(20);
    const after = [...before];
    after[1] = "changed 2";
    after[17] = "changed 18";

    // Act
    const diff = renderDiff(before.join("\n"), after.join("\n"));

    // Assert
    expect(diff.querySelectorAll("[data-hunk]")).toHaveLength(2);
    expect(diff.textContent).toContain("line 5");
    expect(diff.textContent).not.toContain("line 10");
    expect(diff.textContent).toContain("line 15");
  });

  it("honours a custom context size", () => {
    // Arrange
    const before = lines(10);
    const after = [...before];
    after[4] = "changed 5";

    // Act
    render(
      <TextDiff
        before={before.join("\n")}
        after={after.join("\n")}
        context={1}
      />,
    );

    // Assert
    const diff = screen.getByRole("region", { name: "Changes" });
    expect(diff.textContent).toContain("line 4");
    expect(diff.textContent).not.toContain("line 3");
  });

  it("does not show a no-newline marker when the texts lack a final line break", () => {
    // Act
    const diff = renderDiff("# Terms\nold", "# Terms\nnew");

    // Assert
    expect(diff.textContent).toContain("added: +new");
    expect(diff.textContent).not.toContain("No newline");
  });

  it("shows the no-newline marker when only the final line break changed", () => {
    // Act
    const diff = renderDiff("# Terms\nlast", "# Terms\nlast\n");

    // Assert
    expect(diff.textContent).toContain("removed: -last");
    expect(diff.textContent).toContain("No newline at end of file");
    expect(diff.textContent).toContain("added: +last");
  });

  it("ignores Windows line endings", () => {
    // Act
    const diff = renderDiff("one\r\ntwo\r\n", "one\ntwo\n");

    // Assert
    expect(diff.textContent).toBe("No changes");
  });

  it("shows every line as added when the old text is empty", () => {
    // Act
    const diff = renderDiff("", "first\nsecond\n");

    // Assert
    expect(diff.textContent).toContain("added: +first");
    expect(diff.textContent).toContain("added: +second");
    expect(diff.textContent).not.toContain("removed:");
  });

  it("shows every line as removed when the new text is empty", () => {
    // Act
    const diff = renderDiff("first\nsecond\n", "");

    // Assert
    expect(diff.textContent).toContain("removed: -first");
    expect(diff.textContent).toContain("removed: -second");
    expect(diff.textContent).not.toContain("added:");
  });

  it("shows No changes when the texts are identical", () => {
    // Act
    const diff = renderDiff("same\ntext\n", "same\ntext\n");

    // Assert
    expect(diff.textContent).toBe("No changes");
  });

  it("shows both texts under their labels when the diff passes the edit limit", () => {
    // Act
    render(
      <TextDiff
        before={"a\nb\nc"}
        after={"x\ny\nz"}
        beforeLabel="Published"
        afterLabel="Draft"
        maxEditLength={2}
        aria-label="Terms changes"
      />,
    );

    // Assert
    const diff = screen.getByRole("region", { name: "Terms changes" });
    expect(diff.textContent).toBe("Publisheda\nb\ncDraftx\ny\nz");
  });

  it("shows both texts without diffing when a text is over the line cap", () => {
    // Act
    render(
      <TextDiff
        before={"a\nb\nc"}
        after={"a\nb"}
        maxLines={2}
        aria-label="Terms changes"
      />,
    );

    // Assert
    const diff = screen.getByRole("region", { name: "Terms changes" });
    expect(diffCalls).toHaveLength(0);
    expect(diff.textContent).toBe("Beforea\nb\ncAftera\nb");
  });

  it("caps the diff at 5000 lines by default", () => {
    // Act
    render(<TextDiff before={lines(5001).join("\n")} after="" />);

    // Assert
    expect(diffCalls).toHaveLength(0);
  });

  it("diffs a text exactly at the line cap", () => {
    // Act
    render(<TextDiff before={"a\nb"} after={"a\nc"} maxLines={2} />);

    // Assert
    expect(diffCalls).toHaveLength(1);
    expect(screen.getByRole("region").textContent).toContain("added: +c");
  });

  it("does not count a trailing line break as a line", () => {
    // Act
    render(<TextDiff before={"a\nb\n"} after={"a\nc\n"} maxLines={2} />);

    // Assert
    expect(diffCalls).toHaveLength(1);
    expect(screen.getByRole("region").textContent).toContain("added: +c");
  });

  it("gives the diff a 1000-line edit limit and 3 lines of context by default", () => {
    // Act
    renderDiff("a", "b");

    // Assert
    expect(diffCalls.at(-1)?.at(-1)).toMatchObject({
      context: 3,
      maxEditLength: 1000,
    });
  });

  it("passes a custom edit limit to the diff", () => {
    // Act
    render(<TextDiff before="a" after="b" maxEditLength={50} />);

    // Assert
    expect(diffCalls.at(-1)?.at(-1)).toMatchObject({ maxEditLength: 50 });
  });
});
