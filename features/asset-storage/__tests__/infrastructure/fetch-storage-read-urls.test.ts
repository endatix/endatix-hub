import { describe, expect, it, vi } from "vitest";
import {
  fetchStorageReadUrls,
  pickStorageReadEndpoint,
} from "../../infrastructure/fetch-storage-read-urls";
import { HUB_STORAGE_READ_URLS_PATH, PUBLIC_STORAGE_READ_URLS_PATH } from "../../infrastructure/storage-api-policy";

describe("pickStorageReadEndpoint", () => {
  it("routes public policy to the public read-urls path", () => {
    expect(pickStorageReadEndpoint("public")).toBe(
      PUBLIC_STORAGE_READ_URLS_PATH,
    );
  });

  it("routes hub policy to the hub read-urls path", () => {
    expect(pickStorageReadEndpoint("hub")).toBe(HUB_STORAGE_READ_URLS_PATH);
  });
});

describe("fetchStorageReadUrls request body", () => {
  const url = "https://store/content/f/1/a.png";
  const publicRuntime = {
    policyName: "public",
    formId: "1",
    submissionId: "2",
    token: "abc123",
    tokenType: "SubmissionToken",
  } as const;

  async function sentBody(...args: Parameters<typeof fetchStorageReadUrls>) {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(Response.json({ resolved: {} }));
    await fetchStorageReadUrls(...args);
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    fetchMock.mockRestore();
    return body;
  }

  it("sends a public rich-text read as richTextImages with the gate fields", async () => {
    // Act
    const body = await sentBody([url], publicRuntime, "richTextImages");

    // Assert
    expect(body).toEqual({
      formId: "1",
      submissionId: "2",
      token: "abc123",
      tokenType: "SubmissionToken",
      richTextImages: [url],
    });
  });

  it("sends a public read as urls", async () => {
    // Act
    const body = await sentBody([url], publicRuntime);

    // Assert
    expect(body).toEqual({
      formId: "1",
      submissionId: "2",
      token: "abc123",
      tokenType: "SubmissionToken",
      urls: [url],
    });
  });

  it("sends a hub read as urls whatever the request type", async () => {
    // Act
    const body = await sentBody(
      [url],
      { policyName: "hub", formId: "1" },
      "richTextImages",
    );

    // Assert
    expect(body).toEqual({ urls: [url], formId: "1" });
  });
});
