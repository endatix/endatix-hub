import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import sharp from "sharp";

describe("Image Service", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  describe("IMAGE_SERVICE_CONFIG", () => {
    const originalEnv = { ...process.env };

    afterEach(() => {
      process.env = { ...originalEnv };
    });

    it('should set isResizeEnabled to true when RESIZE_IMAGES is "true"', async () => {
      // Arrange
      process.env.RESIZE_IMAGES = "true";

      // Act
      const imageModule = await import("../../infrastructure/image-service");

      // Assert
      expect(imageModule.IMAGE_SERVICE_CONFIG.isResizeEnabled).toBe(true);
    });

    it("should set isResizeEnabled to false when RESIZE_IMAGES is unset or empty", async () => {
      // Arrange
      delete process.env.RESIZE_IMAGES;

      // Act
      const imageModule = await import("../../infrastructure/image-service");

      // Assert
      expect(imageModule.IMAGE_SERVICE_CONFIG.isResizeEnabled).toBe(false);
    });

    it('should set isResizeEnabled to false when RESIZE_IMAGES is "false"', async () => {
      // Arrange
      process.env.RESIZE_IMAGES = "false";

      // Act
      const imageModule = await import("../../infrastructure/image-service");

      // Assert
      expect(imageModule.IMAGE_SERVICE_CONFIG.isResizeEnabled).toBe(false);
    });

    it("should set isResizeEnabled to false when RESIZE_IMAGES is not 'true' (e.g. 'invalid')", async () => {
      // Arrange
      process.env.RESIZE_IMAGES = "invalid";

      // Act
      const imageModule = await import("../../infrastructure/image-service");

      // Assert
      expect(imageModule.IMAGE_SERVICE_CONFIG.isResizeEnabled).toBe(false);
    });

    it("should set isResizeEnabled to true when RESIZE_IMAGES is 'true' case-insensitive", async () => {
      // Arrange
      process.env.RESIZE_IMAGES = "True";

      // Act
      const imageModule = await import("../../infrastructure/image-service");

      // Assert
      expect(imageModule.IMAGE_SERVICE_CONFIG.isResizeEnabled).toBe(true);
    });

    it("should use default width when RESIZE_IMAGES_WIDTH is not set", async () => {
      // Arrange
      process.env.RESIZE_IMAGES = "true"; // Ensure valid value for RESIZE_IMAGES
      process.env.RESIZE_IMAGES_WIDTH = "";

      // Act
      const imageModule = await import("../../infrastructure/image-service");

      // Assert
      expect(imageModule.IMAGE_SERVICE_CONFIG.defaultResizeWidth).toBe(800); // 800 is the default value
    });

    it("should use specified width when RESIZE_IMAGES_WIDTH is set", async () => {
      // Arrange
      process.env.RESIZE_IMAGES = "true"; // Ensure valid value for RESIZE_IMAGES
      process.env.RESIZE_IMAGES_WIDTH = "1200";

      // Act
      const imageModule = await import("../../infrastructure/image-service");

      // Assert
      expect(imageModule.IMAGE_SERVICE_CONFIG.defaultResizeWidth).toBe(1200);
    });

    it("should throw error when RESIZE_IMAGES_WIDTH is invalid", async () => {
      // Arrange
      process.env.RESIZE_IMAGES = "true"; // Ensure valid value for RESIZE_IMAGES
      process.env.RESIZE_IMAGES_WIDTH = "invalid";

      // Act & Assert
      await expect(async () => {
        await import("../../infrastructure/image-service");
      }).rejects.toThrow("RESIZE_IMAGES_WIDTH must be a valid number");
    });
  });

  describe("optimizeImageSize", () => {
    const originalEnv = { ...process.env };

    afterEach(() => {
      process.env = { ...originalEnv };
    });

    const loadWithResize = async (enabled: boolean) => {
      process.env.RESIZE_IMAGES = enabled ? "true" : "false";
      process.env.RESIZE_IMAGES_WIDTH = "800";
      return import("../../infrastructure/image-service");
    };

    const createImage = (
      width: number,
      height: number,
      format: "jpeg" | "png" | "webp" | "avif" | "gif",
    ) =>
      sharp({
        create: {
          width,
          height,
          channels: 3,
          background: { r: 200, g: 40, b: 40 },
        },
      })
        .toFormat(format)
        .toBuffer();

    it.each([
      ["image/jpeg", "jpeg"],
      ["image/png", "png"],
      ["image/webp", "webp"],
      ["image/avif", "heif"],
    ] as const)(
      "resizes a wide %s to the configured width and keeps its format",
      async (contentType, expectedFormat) => {
        const imageModule = await loadWithResize(true);
        const format = contentType.split("/")[1] as
          | "jpeg"
          | "png"
          | "webp"
          | "avif";
        const source = await createImage(1600, 1000, format);

        const result = await imageModule.optimizeImageSize(source, contentType);

        const meta = await sharp(result).metadata();
        expect(meta.width).toBe(800);
        expect(meta.height).toBe(500);
        expect(meta.format).toBe(expectedFormat);
      },
    );

    it("resizes to the width passed by the caller", async () => {
      const imageModule = await loadWithResize(true);
      const source = await createImage(1600, 1000, "jpeg");

      const result = await imageModule.optimizeImageSize(
        source,
        "image/jpeg",
        80,
        400,
      );

      expect((await sharp(result).metadata()).width).toBe(400);
    });

    it("does not enlarge an image narrower than the target width", async () => {
      const imageModule = await loadWithResize(true);
      const source = await createImage(300, 200, "png");

      const result = await imageModule.optimizeImageSize(source, "image/png");

      const meta = await sharp(result).metadata();
      expect(meta.width).toBe(300);
      expect(meta.height).toBe(200);
    });

    it("applies the EXIF orientation so a rotated photo is stored upright", async () => {
      const imageModule = await loadWithResize(true);
      // Orientation 6: stored landscape, displayed rotated 90° clockwise.
      const source = await sharp(await createImage(1600, 1000, "jpeg"))
        .withMetadata({ orientation: 6 })
        .jpeg()
        .toBuffer();

      const result = await imageModule.optimizeImageSize(source, "image/jpeg");

      const meta = await sharp(result).metadata();
      expect(meta.width).toBe(800);
      expect(meta.height).toBe(1280);
      expect(meta.orientation).toBeUndefined();
    });

    // sharp keeps the input format on its own, so only the quality setting shows
    // that each format's encoder was applied.
    it.each(["jpeg", "png", "webp", "avif"] as const)(
      "applies the requested quality to a %s",
      async (format) => {
        const imageModule = await loadWithResize(true);
        const source = await sharp({
          create: {
            width: 400,
            height: 300,
            channels: 3,
            background: { r: 0, g: 0, b: 0 },
            noise: { type: "gaussian", mean: 128, sigma: 40 },
          },
        })
          .toFormat(format, { quality: 100 })
          .toBuffer();
        const contentType = `image/${format}`;

        const high = await imageModule.optimizeImageSize(
          source,
          contentType,
          90,
        );
        const low = await imageModule.optimizeImageSize(
          source,
          contentType,
          30,
        );

        expect(low.length).toBeLessThan(high.length);
      },
    );

    it("resizes a GIF without changing its format", async () => {
      const imageModule = await loadWithResize(true);
      const source = await createImage(1600, 1000, "gif");

      const result = await imageModule.optimizeImageSize(source, "image/gif");

      const meta = await sharp(result).metadata();
      expect(meta.width).toBe(800);
      expect(meta.format).toBe("gif");
    });

    it("rejects bytes that are not an image", async () => {
      const imageModule = await loadWithResize(true);

      await expect(
        imageModule.optimizeImageSize(Buffer.from("test"), "image/jpeg"),
      ).rejects.toThrow();
    });

    it("returns the original buffer when RESIZE_IMAGES is off", async () => {
      const imageModule = await loadWithResize(false);
      const source = Buffer.from("test");

      const result = await imageModule.optimizeImageSize(source, "image/jpeg");

      expect(result).toBe(source);
    });

    it.each(["application/pdf", "image/svg+xml"])(
      "returns the original buffer for %s",
      async (contentType) => {
        const imageModule = await loadWithResize(true);
        const source = Buffer.from("test");

        const result = await imageModule.optimizeImageSize(source, contentType);

        expect(result).toBe(source);
      },
    );

    it("throws when contentType is missing", async () => {
      const imageModule = await loadWithResize(true);

      await expect(
        imageModule.optimizeImageSize(Buffer.from("test"), ""),
      ).rejects.toThrow("contentType is not provided");
    });

    it("throws when imageBuffer is missing", async () => {
      const imageModule = await loadWithResize(true);

      await expect(
        imageModule.optimizeImageSize(
          undefined as unknown as Buffer,
          "image/jpeg",
        ),
      ).rejects.toThrow("imageBuffer is not provided");
    });
  });
});
