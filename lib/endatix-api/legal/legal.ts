import type { ApiResult } from "../shared/api-result";
import { ifMatch } from "../shared/precondition";
import type { EndatixApi } from "../endatix-api";
import type {
  LegalDocumentDetail,
  LegalDocumentKind,
  LegalVersionText,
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

  /** Platform admins only, as is every `admin/legal` route. */
  async getDocument(
    kind: LegalDocumentKind,
  ): Promise<ApiResult<LegalDocumentDetail>> {
    return this.endatix.get<LegalDocumentDetail>(
      `/admin/legal/documents/${kind}`,
    );
  }

  async getVersion(
    kind: LegalDocumentKind,
    number: number,
  ): Promise<ApiResult<LegalVersionText>> {
    return this.endatix.get<LegalVersionText>(
      `/admin/legal/documents/${kind}/versions/${number}`,
    );
  }

  /** 412 when `version` is no longer the document's. */
  async saveDraft(
    kind: LegalDocumentKind,
    markdown: string,
    version: string,
  ): Promise<ApiResult<LegalDocumentDetail>> {
    const header = ifMatch(version);
    if (!header.success) return header;
    return this.endatix.put<LegalDocumentDetail>(
      `/admin/legal/documents/${kind}/draft`,
      { markdown },
      header.data,
    );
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
