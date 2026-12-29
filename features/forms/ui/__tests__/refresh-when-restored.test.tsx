// @vitest-environment jsdom
import { act, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { addLeavingSave } from "../../leaving-saves";
import { RefreshWhenRestored } from "../refresh-when-restored";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

describe("RefreshWhenRestored", () => {
  it("reads a restored page again only after the designer's save", async () => {
    // Arrange
    const form = { id: "42" };
    render(<RefreshWhenRestored read={form} />).unmount();
    const save = Promise.withResolvers<void>();
    addLeavingSave(save.promise);

    // Act
    render(<RefreshWhenRestored read={form} />);
    expect(refresh).not.toHaveBeenCalled();
    await act(async () => save.resolve());

    // Assert
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
