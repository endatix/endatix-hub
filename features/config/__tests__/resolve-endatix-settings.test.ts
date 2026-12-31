import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  resolveEndatixSettings,
  resetResolveEndatixSettingsCacheForTests,
} from "../resolve-endatix-settings";

describe("resolveEndatixSettings", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    resetResolveEndatixSettingsCacheForTests();
    process.env = { ...originalEnv };
    delete process.env.STORAGE_PROVIDER;
    delete process.env.AZURE_STORAGE_ACCOUNT_NAME;
    delete process.env.AZURE_STORAGE_ACCOUNT_KEY;
    delete process.env.AZURE_STORAGE_CUSTOM_DOMAIN;
    delete process.env.STORAGE_AZURE_ACCOUNT_NAME;
    delete process.env.STORAGE_AZURE_ACCOUNT_KEY;
    delete process.env.STORAGE_AZURE_ENDPOINT;
    delete process.env.S3_ENDPOINT;
    delete process.env.S3_ACCESS_KEY_ID;
    delete process.env.S3_SECRET_ACCESS_KEY;
    delete process.env.STORAGE_S3_ENDPOINT;
    delete process.env.STORAGE_S3_ACCESS_KEY_ID;
    delete process.env.STORAGE_S3_SECRET_ACCESS_KEY;
    delete process.env.ENDATIX_BASE_URL;
    delete process.env.ENDATIX_API_URL;
    delete process.env.ENDATIX_API_PREFIX;
    delete process.env.ENDATIX_BROWSER_API_URL;
    delete process.env.ENDATIX_ENABLE_EXTENSIONS;
  });

  afterEach(() => {
    resetResolveEndatixSettingsCacheForTests();
    process.env = { ...originalEnv };
  });

  describe("source withEndatix", () => {
    it("reuses cached storage slice reference for env-only storage", () => {
      process.env.STORAGE_AZURE_ACCOUNT_NAME = "acct";
      process.env.STORAGE_AZURE_ACCOUNT_KEY = "key";
      const a = resolveEndatixSettings({ source: "withEndatix", options: {} });
      const b = resolveEndatixSettings({ source: "withEndatix", options: {} });
      expect(a.storage).toBe(b.storage);
    });

    it("STORAGE_PROVIDER=none yields none and no Azure image hosts", () => {
      process.env.STORAGE_PROVIDER = "none";
      process.env.STORAGE_AZURE_ACCOUNT_NAME = "acct";
      process.env.STORAGE_AZURE_ACCOUNT_KEY = "key";
      const r = resolveEndatixSettings({ source: "withEndatix", options: {} });
      expect(r.storage.provider).toBe("none");
      expect(r.storage.invalidProviderRaw).toBeNull();
      expect(r.storage.azureCredentialsPresent).toBe(true);
      expect(r.storage.imageRemoteHostnames).toEqual([]);
    });

    it("STORAGE_PROVIDER=s3 yields s3 and no Azure image hosts", () => {
      process.env.STORAGE_PROVIDER = "s3";
      process.env.STORAGE_AZURE_ACCOUNT_NAME = "acct";
      process.env.STORAGE_AZURE_ACCOUNT_KEY = "key";
      const r = resolveEndatixSettings({ source: "withEndatix", options: {} });
      expect(r.storage.provider).toBe("s3");
      expect(r.storage.imageRemoteHostnames).toEqual([]);
    });

    it("STORAGE_PROVIDER=s3 adds STORAGE_S3_ENDPOINT hostname when credentials are set", () => {
      process.env.STORAGE_PROVIDER = "s3";
      process.env.STORAGE_S3_ENDPOINT = "https://rust.example.com";
      process.env.STORAGE_S3_ACCESS_KEY_ID = "k";
      process.env.STORAGE_S3_SECRET_ACCESS_KEY = "secret";
      const r = resolveEndatixSettings({ source: "withEndatix", options: {} });
      expect(r.storage.imageRemoteHostnames).toEqual(["rust.example.com"]);
    });

    it("STORAGE_PROVIDER=azure with credentials", () => {
      process.env.STORAGE_PROVIDER = "azure";
      process.env.STORAGE_AZURE_ACCOUNT_NAME = "myacct";
      process.env.STORAGE_AZURE_ACCOUNT_KEY = "secret";
      process.env.STORAGE_AZURE_ENDPOINT = "myacct.blob.core.windows.net";
      const r = resolveEndatixSettings({ source: "withEndatix", options: {} });
      expect(r.storage.provider).toBe("azure");
      expect(r.storage.azureCredentialsPresent).toBe(true);
      expect(r.storage.imageRemoteHostnames).toContain(
        "myacct.blob.core.windows.net",
      );
    });

    it("STORAGE_PROVIDER=azure without credentials", () => {
      process.env.STORAGE_PROVIDER = "azure";
      process.env.STORAGE_AZURE_ACCOUNT_NAME = "";
      process.env.STORAGE_AZURE_ACCOUNT_KEY = "";
      const r = resolveEndatixSettings({ source: "withEndatix", options: {} });
      expect(r.storage.provider).toBe("azure");
      expect(r.storage.azureCredentialsPresent).toBe(false);
      expect(r.storage.imageRemoteHostnames).toEqual([]);
    });

    it("unset defaults to none and does not add Azure image hosts", () => {
      process.env.STORAGE_AZURE_ACCOUNT_NAME = "autoacct";
      process.env.STORAGE_AZURE_ACCOUNT_KEY = "k";
      const r = resolveEndatixSettings({ source: "withEndatix", options: {} });
      expect(r.storage.provider).toBe("none");
      expect(r.storage.invalidProviderRaw).toBeNull();
      expect(r.storage.azureCredentialsPresent).toBe(true);
      expect(r.storage.imageRemoteHostnames).toEqual([]);
    });

    it("unset without credentials yields none and empty image hostnames", () => {
      const r = resolveEndatixSettings({ source: "withEndatix", options: {} });
      expect(r.storage.provider).toBe("none");
      expect(r.storage.azureCredentialsPresent).toBe(false);
      expect(r.storage.imageRemoteHostnames).toEqual([]);
    });

    it("unknown STORAGE_PROVIDER sets invalidProviderRaw and provider none", () => {
      process.env.STORAGE_PROVIDER = "unknown-value";
      process.env.STORAGE_AZURE_ACCOUNT_NAME = "x";
      process.env.STORAGE_AZURE_ACCOUNT_KEY = "y";
      const r = resolveEndatixSettings({ source: "withEndatix", options: {} });
      expect(r.storage.provider).toBe("none");
      expect(r.storage.invalidProviderRaw).toBe("unknown-value");
      expect(r.storage.azureCredentialsPresent).toBe(true);
      expect(r.storage.imageRemoteHostnames).toEqual([]);
    });

    it("STORAGE_S3_ENDPOINT adds hostname only when STORAGE_PROVIDER=s3", () => {
      process.env.STORAGE_PROVIDER = "s3";
      process.env.STORAGE_S3_ENDPOINT = "https://cdn.example.com";
      process.env.STORAGE_S3_ACCESS_KEY_ID = "k";
      process.env.STORAGE_S3_SECRET_ACCESS_KEY = "secret";
      const r = resolveEndatixSettings({ source: "withEndatix", options: {} });
      expect(r.storage.imageRemoteHostnames).toEqual(["cdn.example.com"]);
    });

    it("reports S3 credentials when S3 endpoint and keys are set", () => {
      process.env.STORAGE_PROVIDER = "s3";
      process.env.STORAGE_S3_ENDPOINT = "http://localhost:9000";
      process.env.STORAGE_S3_ACCESS_KEY_ID = "k";
      process.env.STORAGE_S3_SECRET_ACCESS_KEY = "secret";
      const r = resolveEndatixSettings({ source: "withEndatix", options: {} });
      expect(r.storage.s3CredentialsPresent).toBe(true);
    });

    it("reports no S3 credentials when S3 keys are incomplete", () => {
      process.env.STORAGE_PROVIDER = "s3";
      process.env.STORAGE_S3_ACCESS_KEY_ID = "k";
      const r = resolveEndatixSettings({ source: "withEndatix", options: {} });
      expect(r.storage.s3CredentialsPresent).toBe(false);
    });

    it("options.api overrides env for merged API URL without inlining into envPatch", () => {
      process.env.ENDATIX_BASE_URL = "https://env.example.com";
      process.env.ENDATIX_API_PREFIX = "/api";
      const r = resolveEndatixSettings({
        source: "withEndatix",
        options: {
          api: { baseUrl: "https://opts.example.com", prefix: "/v2" },
        },
      });
      expect(r.mergedApiConfig?.apiUrl).toBe("https://opts.example.com/v2");
      expect(r.envPatch.ENDATIX_API_URL).toBeUndefined();
      expect(r.envPatch.ENDATIX_ENABLE_EXTENSIONS).toBeUndefined();
    });

    it("does not put ENDATIX_API_URL or ENDATIX_ENABLE_EXTENSIONS in envPatch", () => {
      process.env.ENDATIX_BASE_URL = "https://api.example.com";
      process.env.ENDATIX_ENABLE_EXTENSIONS = "true";
      const r = resolveEndatixSettings({ source: "withEndatix", options: {} });
      expect(r.mergedApiConfig?.apiUrl).toBe("https://api.example.com/api");
      expect(r.mergedExperimentalConfig.extensions).toBe(true);
      expect(r.envPatch).not.toHaveProperty("ENDATIX_API_URL");
      expect(r.envPatch).not.toHaveProperty("ENDATIX_ENABLE_EXTENSIONS");
    });
  });

  describe("source runtime", () => {
    it("reads S3 from live env", () => {
      process.env.STORAGE_PROVIDER = "s3";
      process.env.STORAGE_S3_ENDPOINT = "http://localhost:9000";
      process.env.STORAGE_S3_ACCESS_KEY_ID = "k";
      process.env.STORAGE_S3_SECRET_ACCESS_KEY = "secret";
      const r = resolveEndatixSettings({ source: "runtime" });
      expect(r.storage.provider).toBe("s3");
      expect(r.storage.s3CredentialsPresent).toBe(true);
    });

    it("reads Azure from live env", () => {
      process.env.STORAGE_PROVIDER = "azure";
      process.env.STORAGE_AZURE_ACCOUNT_NAME = "z";
      process.env.STORAGE_AZURE_ACCOUNT_KEY = "k";
      process.env.STORAGE_AZURE_ENDPOINT = "z.blob.core.windows.net";
      const r = resolveEndatixSettings({ source: "runtime" });
      expect(r.storage.azureCredentialsPresent).toBe(true);
      expect(r.storage.imageRemoteHostnames).toContain(
        "z.blob.core.windows.net",
      );
    });
  });

  describe("client projection slice", () => {
    it("projects live API URL and extensions from env", () => {
      process.env.ENDATIX_BASE_URL = "https://api.live.example.com";
      process.env.ENDATIX_ENABLE_EXTENSIONS = "true";

      const config = resolveEndatixSettings({ source: "runtime" }).client;

      expect(config.apiBaseUrl).toBe("https://api.live.example.com/api");
      expect(config.extensionsEnabled).toBe(true);
    });

    it("falls back to ENDATIX_API_URL when ENDATIX_BASE_URL is unset", () => {
      process.env.ENDATIX_API_URL = "https://helm.example.com/api";

      const config = resolveEndatixSettings({ source: "runtime" }).client;

      expect(config.apiBaseUrl).toBe("https://helm.example.com/api");
      expect(config.extensionsEnabled).toBe(false);
    });

    it("returns empty apiBaseUrl when ENDATIX_API_URL is invalid", () => {
      process.env.ENDATIX_API_URL = "not-a-url";

      const config = resolveEndatixSettings({ source: "runtime" }).client;

      expect(config.apiBaseUrl).toBe("");
      expect(config.extensionsEnabled).toBe(false);
    });

    it("returns empty apiBaseUrl and extensions off when unset", () => {
      const config = resolveEndatixSettings({ source: "runtime" }).client;

      expect(config.apiBaseUrl).toBe("");
      expect(config.extensionsEnabled).toBe(false);
    });

    describe("with ENDATIX_BROWSER_API_URL", () => {
      it.each([
        ["ENDATIX_BASE_URL", "http://api.internal:8080"],
        ["ENDATIX_API_URL", "http://api.internal:8080/api"],
      ])("gives the browser its own address over %s", (name, value) => {
        // Arrange
        process.env[name] = value;
        process.env.ENDATIX_BROWSER_API_URL = "https://api.public.example/api";

        // Act
        const { client, mergedApiConfig } = resolveEndatixSettings({
          source: "runtime",
        });

        // Assert
        expect(client.apiBaseUrl).toBe("https://api.public.example/api");
        expect(mergedApiConfig?.apiUrl).toBe("http://api.internal:8080/api");
      });

      it("keeps the server address when the value is blank", () => {
        // Arrange
        process.env.ENDATIX_BASE_URL = "https://api.live.example.com";
        process.env.ENDATIX_BROWSER_API_URL = "   ";

        // Act
        const config = resolveEndatixSettings({ source: "runtime" }).client;

        // Assert
        expect(config.apiBaseUrl).toBe("https://api.live.example.com/api");
      });

      it("never hands the server address to the browser when invalid", () => {
        // Arrange
        process.env.ENDATIX_BASE_URL = "http://api.internal:8080";
        process.env.ENDATIX_BROWSER_API_URL = "api.public.example";

        // Act
        const config = resolveEndatixSettings({ source: "runtime" }).client;

        // Assert
        expect(config.apiBaseUrl).toBe("");
      });
    });

    it("never includes the SurveyJS licence key even when ENDATIX_SURVEY_LICENSE_KEY is set", () => {
      process.env.ENDATIX_SURVEY_LICENSE_KEY = "commercial-licence-key";

      const config = resolveEndatixSettings({ source: "runtime" }).client;

      expect(config).not.toHaveProperty("surveyLicenseKey");
      expect(Object.keys(config)).not.toContain("surveyLicenseKey");
    });
  });
});
