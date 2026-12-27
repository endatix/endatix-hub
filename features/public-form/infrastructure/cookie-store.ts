import { Result } from "@/lib/result";
import { isAccessToken } from "@/lib/utils";
import {
  stringifyCookie,
  type ResponseCookie,
} from "next/dist/compiled/@edge-runtime/cookies";
import { ReadonlyRequestCookies } from "next/dist/server/web/spec-extension/adapters/request-cookies";

const DEFAULT_COOKIE_NAME = "FPSK";
const DEFAULT_COOKIE_DURATION = 7;

type FormToken = {
  formId: string;
  token: string;
  /** The response the token belongs to; an access token names its own. */
  submissionId?: string;
};

/** Beside the tokens, under a key no form ID can have: what the page needs to tell its response from another. */
const RESPONSES_KEY = "$";
/** Finished responses to remember: enough for the tabs a person has open, and the cookie stays small. */
const FINISHED_LIMIT = 10;
/** Browsers drop a larger cookie as a whole, with its name and attributes counted in. */
const COOKIE_BYTES_LIMIT = 4096;

type Responses = {
  /**
   * The response of each form's token, with the end of that token. A Hub version from before this field
   * changes the token and leaves the response, so a different end means that the response is unknown.
   */
  ids: Record<string, [submissionId: string, tokenEnd: string]>;
  finished: string[];
};

type CookieContent = Record<string, unknown> & {
  [RESPONSES_KEY]?: Partial<Responses>;
};

type CookieConfig = {
  readonly name: string;
  readonly expirationInDays: number;
  readonly secure: boolean;
};

// Type for base cookie options without expiration/maxAge, name, or value
type BaseCookieOptions = Omit<
  Partial<ResponseCookie>,
  "expires" | "maxAge" | "name" | "value"
>;

class FormTokenCookieStore {
  private readonly COOKIE_CONFIG: CookieConfig;

  constructor(
    private readonly cookieStore: ReadonlyRequestCookies,
    config?: Partial<CookieConfig>,
  ) {
    const cookieName =
      process.env.NEXT_FORMS_COOKIE_NAME ?? DEFAULT_COOKIE_NAME;
    if (!cookieName) {
      throw new Error("Default cookie name is invalid");
    }

    const cookieDurationValue =
      process.env.NEXT_FORMS_COOKIE_DURATION_DAYS ?? DEFAULT_COOKIE_DURATION;
    const cookieDuration = Number(cookieDurationValue);

    if (isNaN(cookieDuration)) {
      throw new Error(
        `Cookie duration "${cookieDurationValue}" is not a valid number`,
      );
    }

    this.COOKIE_CONFIG = {
      name: config?.name ?? cookieName,
      expirationInDays: config?.expirationInDays ?? cookieDuration,
      secure: config?.secure ?? process.env.NODE_ENV === "production",
    };
  }

  public getCookieName(): string {
    return this.COOKIE_CONFIG.name;
  }

  public getCookieDuration(): number {
    return this.COOKIE_CONFIG.expirationInDays;
  }

  private getExpires(): Date {
    return new Date(
      Date.now() + this.COOKIE_CONFIG.expirationInDays * 24 * 60 * 60 * 1000,
    );
  }

  private getBaseCookieOptions(): BaseCookieOptions {
    return {
      httpOnly: true,
      secure: this.COOKIE_CONFIG.secure,
      sameSite: "strict",
      path: "/",
    };
  }

  public getToken(formId: string): Result<string> {
    if (!formId) {
      return Result.error("FormId is required");
    }

    const cookie = this.cookieStore.get(this.COOKIE_CONFIG.name);
    if (!cookie) {
      return Result.error("No cookie found");
    }

    try {
      const tokens = JSON.parse(cookie.value);
      const token = tokens[formId];
      return typeof token === "string" && token
        ? Result.success(token)
        : Result.error("No token found for the current form");
    } catch (error) {
      return Result.error(
        `Error parsing cookie: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      );
    }
  }

  /**
   * The form's access token (a personalized link's), expired or not: the API refuses an expired one
   * with `token_expired`, so the person is told to reopen their link instead of becoming anonymous.
   */
  public getAccessToken(formId: string): string | undefined {
    const stored = this.getToken(formId);
    return Result.isSuccess(stored) && isAccessToken(stored.value)
      ? stored.value
      : undefined;
  }

  /** The response that the form's token belongs to; undefined when the cookie does not say. */
  public getSubmissionId(formId: string): string | undefined {
    const token = this.getToken(formId);
    if (Result.isError(token)) return undefined;
    if (isAccessToken(token.value)) return token.value.split(".")[0];

    const [submissionId, tokenEnd] = this.readResponses().ids[formId] ?? [];
    return tokenEnd === endOf(token.value) ? submissionId : undefined;
  }

  /** Whether this browser finished the response, from any tab. */
  public isFinished(submissionId: string): boolean {
    return this.readResponses().finished.includes(submissionId);
  }

  /** Forgets the form's token and remembers that the response is finished. */
  public finish(formId: string, submissionId: string): Result<void> {
    try {
      const content = this.readContent();
      const { ids, finished } = responsesOf(content);
      delete content[formId];
      delete ids[formId];
      const others = finished.filter((id) => id !== submissionId);
      this.writeContent(content, {
        ids,
        finished: [...others, submissionId].slice(-FINISHED_LIMIT),
      });
      return Result.success(void 0);
    } catch (error) {
      return failure("Failed to finish response", error);
    }
  }

  private readContent(): CookieContent {
    const value = this.cookieStore.get(this.COOKIE_CONFIG.name)?.value;
    return value ? JSON.parse(value) : {};
  }

  private readResponses(): Responses {
    try {
      return responsesOf(this.readContent());
    } catch {
      return responsesOf({});
    }
  }

  /** Writes the cookie, without the forms saved the longest ago when it is too large. Never without the newest. */
  private writeContent(content: CookieContent, responses: Responses): void {
    const { [RESPONSES_KEY]: _previous, ...tokens } = content;
    const ids = { ...responses.ids };
    let cookie = this.toCookie(tokens, { ...responses, ids });
    for (const formId of Object.keys(tokens).slice(0, -1)) {
      if (stringifyCookie(cookie).length < COOKIE_BYTES_LIMIT) break;
      delete tokens[formId];
      delete ids[formId];
      cookie = this.toCookie(tokens, { ...responses, ids });
    }

    const { name, value, ...options } = cookie;
    this.cookieStore.set(name, value, options);
  }

  private toCookie(
    tokens: Record<string, unknown>,
    responses: Responses,
  ): ResponseCookie {
    const isEmpty =
      Object.keys(tokens).length === 0 && responses.finished.length === 0;
    const isRemembering =
      Object.keys(responses.ids).length > 0 || responses.finished.length > 0;
    const next = isRemembering
      ? { ...tokens, [RESPONSES_KEY]: responses }
      : tokens;

    return {
      name: this.COOKIE_CONFIG.name,
      value: isEmpty ? "" : JSON.stringify(next),
      ...this.getBaseCookieOptions(),
      ...(isEmpty ? { maxAge: 0 } : { expires: this.getExpires() }),
    };
  }

  public setToken({ formId, token, submissionId }: FormToken): Result<void> {
    if (!formId || !token) {
      return Result.error("FormId and token are required");
    }

    try {
      const content = this.readContent();
      const { ids, finished } = responsesOf(content);
      // Written again at the end: the order says which form was saved last.
      delete content[formId];
      delete ids[formId];
      if (submissionId) ids[formId] = [submissionId, endOf(token)];
      this.writeContent({ ...content, [formId]: token }, { ids, finished });

      return Result.success(void 0);
    } catch (error) {
      return failure("Failed to set token", error);
    }
  }

  public deleteToken(formId: string): Result<void> {
    if (!formId) {
      return Result.error("FormId is required");
    }

    try {
      const content = this.readContent();
      if (!(formId in content)) {
        return Result.success(void 0);
      }

      const { ids, finished } = responsesOf(content);
      delete content[formId];
      delete ids[formId];
      this.writeContent(content, { ids, finished });

      return Result.success(void 0);
    } catch (error) {
      return failure("Failed to delete token", error);
    }
  }
}

function endOf(token: string): string {
  return token.slice(-8);
}

function responsesOf(content: CookieContent): Responses {
  const responses = content[RESPONSES_KEY];
  return {
    ids: { ...responses?.ids },
    finished: [...(responses?.finished ?? [])],
  };
}

function failure(what: string, error: unknown): Result<void> {
  return Result.error(
    `${what}: ${error instanceof Error ? error.message : "Unknown error"}`,
  );
}

export { DEFAULT_COOKIE_NAME, DEFAULT_COOKIE_DURATION, FormTokenCookieStore };
