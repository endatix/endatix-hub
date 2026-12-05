// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { clientStorageConfig } from "../../../__tests__/test-storage-config";
import { enrichImageElement } from "../enrich-image-urls";
import { bindRichTextImages } from "../project-rich-text-images";
import { storedImageSource } from "../image-src-projection";

const config = clientStorageConfig({ isPrivate: true });
const source = `https://${config.hostName}/content/t/2/img.png`;
const firstGrant = `${source}?grant=first`;
const secondGrant = `${source}?grant=second`;

function storedImage(parent: HTMLElement = document.body) {
  const image = document.createElement("img");
  image.setAttribute("src", source);
  parent.append(image);
  return image;
}

function thumbnail() {
  const image = storedImage();
  image.dataset.imageThumbnail = "";
  return image;
}

function viewer() {
  const span = document.createElement("span");
  span.className = "sv-string-viewer";
  document.body.append(span);
  return span;
}

const grants = (grant: string) => (url: string) => (url === source ? grant : url);

afterEach(() => {
  document.body.innerHTML = "";
});

describe("the resolver projector (file and choice images)", () => {
  it("shows the newer grant once the cached one is replaced", () => {
    // Arrange
    const image = storedImage();
    enrichImageElement(image, grants(firstGrant), config.hostName);

    // Act
    enrichImageElement(image, grants(secondGrant), config.hostName);

    // Assert
    expect(image.getAttribute("src")).toBe(secondGrant);
  });

  it("keeps the stored source out of the markup", () => {
    // Arrange
    const image = storedImage();

    // Act
    enrichImageElement(image, grants(firstGrant), config.hostName);

    // Assert
    expect(image.outerHTML).toBe(`<img src="${firstGrant}">`);
  });

  it("shows the grant once it arrives for an image it held back", () => {
    // Arrange
    const image = storedImage();
    enrichImageElement(image, (url) => url, config.hostName);

    // Act
    enrichImageElement(image, grants(firstGrant), config.hostName);

    // Assert
    expect(image.getAttribute("src")).toBe(firstGrant);
  });

  it("leaves an image the rich-text projector shows", async () => {
    // Arrange
    const image = thumbnail();
    const unbind = bindRichTextImages(document.body, config, () => Promise.resolve(firstGrant));
    await vi.waitFor(() => expect(image.getAttribute("src")).toBe(firstGrant));

    // Act
    const changed = enrichImageElement(image, (url) => url, config.hostName);

    // Assert
    expect(changed).toBe(false);
    expect(image.getAttribute("src")).toBe(firstGrant);
    unbind();
  });
});

describe("the rich-text projector", () => {
  it("restores the stored source when unbound", async () => {
    // Arrange
    const image = storedImage(viewer());
    const unbind = bindRichTextImages(document.body, config, () => Promise.resolve(firstGrant));
    await vi.waitFor(() => expect(image.getAttribute("src")).toBe(firstGrant));

    // Act
    unbind();

    // Assert
    expect(image.getAttribute("src")).toBe(source);
  });

  it("leaves an image the resolver projector holds back", async () => {
    // Arrange
    const image = thumbnail();
    enrichImageElement(image, (url) => url, config.hostName);
    const read = vi.fn(() => Promise.resolve(firstGrant));

    // Act
    const unbind = bindRichTextImages(document.body, config, read);
    await Promise.resolve();
    unbind();

    // Assert
    expect(read).not.toHaveBeenCalled();
    expect(image.hasAttribute("src")).toBe(false);
  });

  it("shows the source written over a held-back image while its read is pending", async () => {
    // Arrange
    const other = `https://${config.hostName}/content/t/2/other.png`;
    const image = document.createElement("img");
    image.setAttribute("data-stored-src", source);
    image.setAttribute("src", "data:image/svg+xml,%3Csvg%2F%3E");
    viewer().append(image);
    const pending = Promise.withResolvers<string>();
    const unbind = bindRichTextImages(document.body, config, (url) => (url === source ? pending.promise : Promise.resolve(`${url}?grant=other`)));

    // Act
    image.setAttribute("src", other);
    pending.resolve(firstGrant);

    // Assert
    await vi.waitFor(() => expect(image.getAttribute("src")).toBe(`${other}?grant=other`));
    unbind();
  });

  it("gives an unsized held-back image its alt text back when another host's source replaces it", async () => {
    // Arrange
    const image = document.createElement("img");
    image.setAttribute("data-stored-src", source);
    image.setAttribute("data-stored-alt", "Reef");
    image.setAttribute("alt", "");
    viewer().append(image);
    const pending = Promise.withResolvers<string>();
    const unbind = bindRichTextImages(document.body, config, () => pending.promise);

    // Act
    image.setAttribute("src", "https://images.example.com/reef.png");
    pending.resolve(firstGrant);

    // Assert
    await vi.waitFor(() => expect(image.getAttribute("alt")).toBe("Reef"));
    expect(image.getAttribute("src")).toBe("https://images.example.com/reef.png");
    expect([image.hasAttribute("data-stored-src"), image.hasAttribute("data-stored-alt")]).toEqual([false, false]);
    unbind();
  });

  it("keeps an outer binding's grant when an inner binding unbinds", async () => {
    // Arrange
    const outer = document.createElement("div");
    document.body.append(outer);
    const inner = document.createElement("div");
    outer.append(inner);
    const image = storedImage(viewer());
    inner.append(image.parentElement!);
    const unbindInner = bindRichTextImages(inner, config, () => Promise.resolve(firstGrant));
    const unbindOuter = bindRichTextImages(outer, config, () => Promise.resolve(secondGrant));
    await vi.waitFor(() => expect(image.getAttribute("src")).toBe(firstGrant));

    // Act
    unbindInner();

    // Assert
    await vi.waitFor(() => expect(image.getAttribute("src")).toBe(secondGrant));
    unbindOuter();
    expect(image.getAttribute("src")).toBe(source);
  });
});

describe("one projector per image", () => {
  it("leaves a rich-text image to the rich-text projector", () => {
    // Arrange
    const image = storedImage(viewer());

    // Act
    const changed = enrichImageElement(image, grants(firstGrant), config.hostName);

    // Assert
    expect(changed).toBe(false);
    expect(image.getAttribute("src")).toBe(source);
  });

  it("holds the src back once a shown grant leaves the cache", () => {
    // Arrange
    const image = storedImage();
    enrichImageElement(image, grants(firstGrant), config.hostName);

    // Act
    enrichImageElement(image, (url) => url, config.hostName);

    // Assert
    expect(image.hasAttribute("src")).toBe(false);
    expect(storedImageSource(image)).toBe(source);
  });

  it("puts the source back when a shown grant leaves the cache and the host is unknown", () => {
    // Arrange
    const image = storedImage();
    enrichImageElement(image, grants(firstGrant));

    // Act
    enrichImageElement(image, (url) => url);
    enrichImageElement(image, grants(secondGrant));

    // Assert
    expect(image.getAttribute("src")).toBe(secondGrant);
  });
});
