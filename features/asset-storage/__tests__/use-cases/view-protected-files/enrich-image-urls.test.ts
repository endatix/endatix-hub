// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  enrichImageElement,
  enrichImagesInContainer,
} from "@/features/asset-storage/use-cases/view-protected-files/enrich-image-urls";
import { storedImageSource } from "@/features/asset-storage/use-cases/view-protected-files/image-src-projection";

describe("enrich-image-urls", () => {
  const mockResolveStorageUrl = vi.fn((url: string) => `${url}?token=abc123`);

  beforeEach(() => {
    document.body.innerHTML = "";
  });

  describe("enrichImageElement", () => {
    it("should return false if img is null", () => {
      const result = enrichImageElement(null as any, mockResolveStorageUrl);
      expect(result).toBe(false);
    });

    it("should return false if resolveStorageUrl is not provided", () => {
      const img = document.createElement("img");
      const result = enrichImageElement(img, null as any);
      expect(result).toBe(false);
    });

    it("should enrich image src when no original src attribute exists", () => {
      const img = document.createElement("img");
      img.src = "https://example.com/image.jpg";
      mockResolveStorageUrl.mockReturnValue(
        "https://example.com/image.jpg?token=abc123",
      );

      const result = enrichImageElement(img, mockResolveStorageUrl);

      expect(result).toBe(true);
      expect(img.src).toBe("https://example.com/image.jpg?token=abc123");
      expect(storedImageSource(img)).toBe("https://example.com/image.jpg");
      expect(mockResolveStorageUrl).toHaveBeenCalledWith(
        "https://example.com/image.jpg",
      );
    });

    it("should not enrich if resolved URL is the same as current src", () => {
      const img = document.createElement("img");
      img.src = "https://example.com/image.jpg";
      mockResolveStorageUrl.mockReturnValue("https://example.com/image.jpg");

      const result = enrichImageElement(img, mockResolveStorageUrl);

      expect(result).toBe(false);
      expect(img.src).toBe("https://example.com/image.jpg");
    });

    it("should use stored original src if current src matches previously resolved URL", () => {
      const img = document.createElement("img");
      img.src = "https://example.com/image.jpg";
      mockResolveStorageUrl.mockReturnValue(
        "https://example.com/image.jpg?token=abc123",
      );
      enrichImageElement(img, mockResolveStorageUrl);
      mockResolveStorageUrl.mockClear();

      const result = enrichImageElement(img, mockResolveStorageUrl);

      expect(result).toBe(false);
      expect(mockResolveStorageUrl).toHaveBeenCalledWith(
        "https://example.com/image.jpg",
      );
    });

    it("should update original src if current src has changed", () => {
      const img = document.createElement("img");
      img.src = "https://example.com/old-image.jpg";
      mockResolveStorageUrl.mockReturnValue(
        "https://example.com/old-image.jpg?token=abc123",
      );
      enrichImageElement(img, mockResolveStorageUrl);
      img.src = "https://example.com/new-image.jpg";
      mockResolveStorageUrl.mockReturnValue(
        "https://example.com/new-image.jpg?token=abc123",
      );

      const result = enrichImageElement(img, mockResolveStorageUrl);

      expect(result).toBe(true);
      expect(img.src).toBe("https://example.com/new-image.jpg?token=abc123");
      expect(storedImageSource(img)).toBe("https://example.com/new-image.jpg");
    });
  });

  describe("enrichImagesInContainer", () => {
    it("should return early if container is null", () => {
      enrichImagesInContainer(null, mockResolveStorageUrl);
      expect(mockResolveStorageUrl).not.toHaveBeenCalled();
    });

    it("should return early if resolveStorageUrl is not provided", () => {
      const container = document.createElement("div");
      enrichImagesInContainer(container, null as any);
      expect(mockResolveStorageUrl).not.toHaveBeenCalled();
    });

    it("should enrich all images in container", () => {
      const container = document.createElement("div");
      const img1 = document.createElement("img");
      img1.src = "https://example.com/image1.jpg";
      const img2 = document.createElement("img");
      img2.src = "https://example.com/image2.jpg";
      container.appendChild(img1);
      container.appendChild(img2);

      mockResolveStorageUrl.mockImplementation((url) => `${url}?token=abc123`);

      enrichImagesInContainer(container, mockResolveStorageUrl);

      expect(img1.src).toBe("https://example.com/image1.jpg?token=abc123");
      expect(img2.src).toBe("https://example.com/image2.jpg?token=abc123");
      expect(mockResolveStorageUrl).toHaveBeenCalledTimes(2);
    });

    it("should not enrich images that are not in the container", () => {
      const container = document.createElement("div");
      const img1 = document.createElement("img");
      img1.src = "https://example.com/image1.jpg";
      container.appendChild(img1);

      const img2 = document.createElement("img");
      img2.src = "https://example.com/image2.jpg";
      document.body.appendChild(img2);

      mockResolveStorageUrl.mockImplementation((url) => `${url}?token=abc123`);

      enrichImagesInContainer(container, mockResolveStorageUrl);

      expect(img1.src).toBe("https://example.com/image1.jpg?token=abc123");
      expect(img2.src).toBe("https://example.com/image2.jpg");
      expect(mockResolveStorageUrl).toHaveBeenCalledTimes(1);
    });
  });
});

describe("images StoragePresignedImage renders", () => {
  it.each([
    ["a managed image", '<img data-storage-presign-managed="true" src="https://example.com/a.jpg">'],
    ["an image under a pending placeholder", '<span data-storage-presign-pending="true"><img src="https://example.com/a.jpg"></span>'],
  ])("leaves %s to the component", (_case, markup) => {
    // Arrange
    document.body.innerHTML = markup;
    const img = document.querySelector("img")!;

    // Act
    const changed = enrichImageElement(img, (url) => `${url}?token=abc123`);

    // Assert
    expect(changed).toBe(false);
    expect(img.getAttribute("src")).toBe("https://example.com/a.jpg");
  });
});
