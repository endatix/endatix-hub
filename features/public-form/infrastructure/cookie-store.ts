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
/** After the owner of a response: that person signed out. The cookie sends it as one byte. */
const SIGNED_OUT = "!";
const RESPONSE_ID = /^\d{1,20}$/;
/** Browsers drop a larger cookie as a whole, with its name and attributes counted in. */
const COOKIE_BYTES_LIMIT = 4096;

/** Who reads the cookie. Without one, every token can be used. */
export type CookieReader = {
  /** The signed-in person; undefined when nobody is signed in. */
  person?: string;
  /** The response that the page already shows: it can go on when the sign-in ran out meanwhile. */
  shownId?: string;
};

/** A response, and the signed-in person it was saved by, marked once they signed out. Nobody signed in: no owner. */
type OpenResponse = { id: string; owner?: string };

type Responses = {
  /**
   * The response of each token, by the end of the token. A Hub version from before this field changes a
   * form's token and leaves this as it is, so a token that is not in here has an unknown response.
   */
  byTokenEnd: Map<string, OpenResponse>;
  finished: string[];
};

type CookieContent = Record<string, string>;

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
    private readonly reader?: CookieReader,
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

  /** The form's token. The one of a response that another person saved is as good as none. */
  public getToken(formId: string): Result<string> {
    if (!isFormId(formId)) {
      return Result.error("FormId is required");
    }

    const cookie = this.cookieStore.get(this.COOKIE_CONFIG.name);
    if (!cookie) {
      return Result.error("No cookie found");
    }

    try {
      const tokens = JSON.parse(cookie.value);
      const token = tokens[formId];
      return typeof token === "string" && token && this.isUsable(token)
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

    return this.readResponses().byTokenEnd.get(endOf(token.value))?.id;
  }

  /** Whether the response is still here, for the person who saved it once they sign in again. */
  public needsSignIn(formId: string, submissionId: string): boolean {
    try {
      const token = this.readContent()[formId];
      if (!token || this.isUsable(token)) return false;
      return (
        this.readResponses().byTokenEnd.get(endOf(token))?.id === submissionId
      );
    } catch {
      return false;
    }
  }

  private isUsable(token: string): boolean {
    const response = this.readResponses().byTokenEnd.get(endOf(token));
    if (!this.reader || !response?.owner) return true;

    const { person, shownId } = this.reader;
    if (person) return response.owner.replace(SIGNED_OUT, "") === person;
    return response.id === shownId && !response.owner.endsWith(SIGNED_OUT);
  }

  /** From now on a page that is still open needs the person's sign-in again to go on with their response. */
  public signOut(): Result<void> {
    try {
      const content = this.readContent();
      const responses = responsesOf(content);
      const owned = [...responses.byTokenEnd.values()].filter(
        ({ owner }) => owner && !owner.endsWith(SIGNED_OUT),
      );
      if (owned.length === 0) return Result.success(void 0);

      for (const response of owned) response.owner += SIGNED_OUT;
      this.writeContent(content, responses);
      return Result.success(void 0);
    } catch (error) {
      return failure("Failed to sign out", error);
    }
  }

  /** The person signed in now, else the one who saved the response before the sign-in ran out. */
  private ownerFor(submissionId: string, previous?: OpenResponse) {
    const isSame = previous?.id === submissionId;
    return this.reader?.person ?? (isSame ? previous.owner : undefined);
  }

  /** Whether this browser finished the response, from any tab. */
  public isFinished(submissionId: string): boolean {
    return this.readResponses().finished.includes(submissionId);
  }

  /** Forgets the form's token and remembers that the response is finished. */
  public finish(formId: string, submissionId: string): Result<void> {
    if (!isFormId(formId)) {
      return Result.error("FormId is required");
    }

    try {
      const content = this.readContent();
      const responses = responsesOf(content);
      delete content[formId];
      const others = responses.finished.filter((id) => id !== submissionId);
      responses.finished = [...others, submissionId].slice(-FINISHED_LIMIT);
      this.writeContent(content, responses);
      return Result.success(void 0);
    } catch (error) {
      return failure("Failed to finish response", error);
    }
  }

  private readContent(): CookieContent {
    const value = this.cookieStore.get(this.COOKIE_CONFIG.name)?.value;
    const content: Record<string, unknown> = value ? JSON.parse(value) : {};
    return Object.fromEntries(
      Object.entries(content ?? {}).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    );
  }

  private readResponses(): Responses {
    try {
      return responsesOf(this.readContent());
    } catch {
      return responsesOf({});
    }
  }

  /**
   * Writes the cookie, without the forms saved the longest ago when it is too large. Never without `saved`,
   * the form just written, or else the newest.
   */
  private writeContent(
    content: CookieContent,
    responses: Responses,
    saved?: string,
  ): void {
    const { [RESPONSES_KEY]: _previous, ...tokens } = content;
    const kept = this.newestThatFit(tokens, responses, saved);
    const { name, value, ...options } = this.toCookie(
      contentText(kept, responses),
    );
    this.cookieStore.set(name, value, options);
  }

  /** Trims the cookie in one pass, from the newest form to the oldest. */
  private newestThatFit(
    tokens: CookieContent,
    responses: Responses,
    saved?: string,
  ): CookieContent {
    const entries = Object.entries(tokens);
    // A short ID comes first in an object, also when it was written last.
    const newest = entries.findLast(([id]) => id === saved) ?? entries.at(-1);
    const older = entries.filter((entry) => entry !== newest);
    let size = this.sizeWithoutForms(responses);
    if (newest) size += sizeOf(newest, responses);

    let dropped = older.length;
    while (dropped > 0) {
      size += sizeOf(older[dropped - 1], responses);
      if (size >= COOKIE_BYTES_LIMIT) break;
      dropped--;
    }
    return Object.fromEntries(newest ? [...older.slice(dropped), newest] : []);
  }

  /** The cookie's name, attributes and finished responses. */
  private sizeWithoutForms(responses: Responses): number {
    const finished = responsesText({}, responses);
    const value = JSON.stringify({ [RESPONSES_KEY]: finished });
    return stringifyCookie(this.toCookie(value)).length;
  }

  private toCookie(value: string): ResponseCookie {
    return {
      name: this.COOKIE_CONFIG.name,
      value,
      ...this.getBaseCookieOptions(),
      ...(value ? { expires: this.getExpires() } : { maxAge: 0 }),
    };
  }

  public setToken({ formId, token, submissionId }: FormToken): Result<void> {
    if (!isFormId(formId) || !token) {
      return Result.error("FormId and token are required");
    }

    try {
      const content = this.readContent();
      const responses = responsesOf(content);
      const previous = responses.byTokenEnd.get(endOf(content[formId] ?? ""));
      // Written again at the end: the order says which form was saved last.
      delete content[formId];
      if (submissionId) {
        // A personalized link names its person itself, signed in or not.
        const owner = isAccessToken(token)
          ? undefined
          : this.ownerFor(submissionId, previous);
        responses.byTokenEnd.set(endOf(token), { id: submissionId, owner });
      }
      this.writeContent({ ...content, [formId]: token }, responses, formId);

      return Result.success(void 0);
    } catch (error) {
      return failure("Failed to set token", error);
    }
  }

  public deleteToken(formId: string): Result<void> {
    if (!isFormId(formId)) {
      return Result.error("FormId is required");
    }

    try {
      const content = this.readContent();
      if (!(formId in content)) {
        return Result.success(void 0);
      }

      delete content[formId];
      this.writeContent(content, responsesOf(content));

      return Result.success(void 0);
    } catch (error) {
      return failure("Failed to delete token", error);
    }
  }
}

/** A server action can be called with any value. */
const isFormId = (id: unknown) =>
  typeof id === "string" && id !== "" && id !== RESPONSES_KEY;

function endOf(token: string): string {
  return token.slice(-8);
}

/** The cookie's value; empty when there is nothing to remember. */
function contentText(tokens: CookieContent, responses: Responses): string {
  const kept = responsesText(tokens, responses);
  const content = kept ? { ...tokens, [RESPONSES_KEY]: kept } : tokens;
  return Object.keys(content).length > 0 ? JSON.stringify(content) : "";
}

/** Bytes of a value in the cookie, without its braces or quotes. */
const encodedLength = (value: unknown) =>
  encodeURIComponent(JSON.stringify(value).slice(1, -1)).length;

/** The bytes that one form takes in the cookie: its token, its response, and the comma. */
function sizeOf([formId, token]: [string, string], responses: Responses) {
  const entry = { [formId]: token };
  const response = responsesText(entry, { ...responses, finished: [] });
  return encodedLength(entry) + encodedLength(response) + "%2C".length;
}

/**
 * The responses as one text, "id.tokenEnd*id.tokenEnd.owner~finished*finished": the cookie is sent URL-encoded,
 * where a quote or a comma takes three bytes and these separators one. Only for the tokens still there.
 */
function responsesText(
  tokens: CookieContent,
  { byTokenEnd, finished }: Responses,
): string {
  const ends = Object.values(tokens).map((token) => endOf(token));
  const open = ends.flatMap((end) => {
    const response = byTokenEnd.get(end);
    if (!response) return [];
    const { id, owner } = response;
    return [[id, end, ...(owner ? [owner] : [])].join(".")];
  });
  return open.length + finished.length > 0
    ? `${open.join("*")}~${finished.join("*")}`
    : "";
}

function responsesOf(content: CookieContent): Responses {
  const [open = "", finished = ""] = (content[RESPONSES_KEY] ?? "").split("~");
  const byTokenEnd = new Map(
    listOf(open).map((entry): [string, OpenResponse] => {
      const [id, end = "", owner] = entry.split(".");
      return [end, { id, owner }];
    }),
  );
  return {
    byTokenEnd,
    finished: listOf(finished)
      .filter((id) => RESPONSE_ID.test(id))
      .slice(-FINISHED_LIMIT),
  };
}

function listOf(text: string): string[] {
  return text ? text.split("*") : [];
}

function failure(what: string, error: unknown): Result<void> {
  return Result.error(
    `${what}: ${error instanceof Error ? error.message : "Unknown error"}`,
  );
}

export { DEFAULT_COOKIE_NAME, DEFAULT_COOKIE_DURATION, FormTokenCookieStore };
