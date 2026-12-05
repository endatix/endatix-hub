import { render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FormRuntimeProvider } from "@/lib/form-runtime/form-runtime.context";
import { clientStorageConfig } from "../../__tests__/test-storage-config";
import { AssetStorageClientProvider } from "../asset-storage.context";
import { StoragePresignedImage } from "../storage-presigned-image";

const config = clientStorageConfig({ isPrivate: true });
const src = `https://${config.hostName}/content/f/1/picture.png`;

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Promise(() => {})),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it("keeps the image's final box while its read grant is pending", () => {
  // Arrange
  const { container } = render(
    <FormRuntimeProvider initialState={{ formId: "1" }}>
      <AssetStorageClientProvider config={config}>
        <StoragePresignedImage
          src={src}
          width={150}
          height={100}
          alt="Picture"
        />
      </AssetStorageClientProvider>
    </FormRuntimeProvider>,
  );

  // Act
  const placeholder = container.querySelector<HTMLElement>(
    "[data-storage-presign-pending]",
  );

  // Assert
  expect(placeholder?.tagName).toBe("IMG");
  expect(placeholder?.hasAttribute("src")).toBe(false);
  expect(placeholder?.getAttribute("width")).toBe("150");
  expect(placeholder?.getAttribute("height")).toBe("100");
});
