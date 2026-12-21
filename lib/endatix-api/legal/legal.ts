import type { ApiResult } from "../shared/api-result";
import type { EndatixApi } from "../endatix-api";
import type {
  LegalDocumentKind,
  PublishedLegalDocument,
  TermsStanding,
} from "./types";

/** Soft Terms: these routes read, notify and record; nothing is ever blocked on them. */
export default class Legal {
  constructor(private readonly endatix: EndatixApi) {}

  async getPublished(
    kind: LegalDocumentKind,
  ): Promise<ApiResult<PublishedLegalDocument>> {
    return this.endatix.get<PublishedLegalDocument>(`/public/legal/${kind}`, {
      requireAuth: false,
    });
  }

  async getStanding(): Promise<ApiResult<TermsStanding>> {
    return this.endatix.get<TermsStanding>("/legal/standing");
  }

  /** 409 when `number` is no longer the current Terms version. */
  async recordBannerNotice(number: number): Promise<ApiResult<void>> {
    return this.endatix.post<void>("/legal/notices/banner", { number });
  }

  /** Records the organization's receipt; 409 when `number` is no longer current. */
  async accept(number: number, userAgent?: string): Promise<ApiResult<void>> {
    return this.endatix.post<void>(
      "/legal/acceptances",
      { number },
      userAgent ? { headers: { "User-Agent": userAgent } } : {},
    );
  }
}
