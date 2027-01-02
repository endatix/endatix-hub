import { ApiResult } from "../shared/api-result";
import {
  normalizePagedResponse,
  type NormalizedPagedResponse,
} from "../shared/paged-response";
import { ifMatch } from "../shared/precondition";
import {
  appendPagingQueryParams,
  buildEndpointWithQuery,
} from "../shared/query-params";
import type { IPagedRequest, PagedResponse } from "../shared/types";
import type { EndatixApi } from "../endatix-api";
import type {
  LegalDocumentDetail,
  LegalDocumentKind,
  LegalPublication,
  LegalVersionEntry,
  LegalVersionText,
  PublishedLegalDocument,
  TermsStanding,
} from "./types";

export type LegalVersionsPage = NormalizedPagedResponse<LegalVersionEntry>;

const DEFAULT_PAGE_SIZE = 20;

export function buildListLegalVersionsEndpoint(
  kind: LegalDocumentKind,
  request: IPagedRequest = {},
): string {
  const searchParams = new URLSearchParams();
  appendPagingQueryParams(searchParams, request, {
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
  });
  return buildEndpointWithQuery(
    `/admin/legal/documents/${kind}/versions`,
    searchParams,
  );
}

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

  /**
   * Publishes the draft as the next version. 412 when `version` is no longer the document's, so a publish
   * that already landed is never repeated.
   */
  async publish(
    kind: LegalDocumentKind,
    { change, effectiveAt, version }: LegalPublication,
  ): Promise<ApiResult<LegalDocumentDetail>> {
    const header = ifMatch(version);
    if (!header.success) return header;
    return this.endatix.post<LegalDocumentDetail>(
      `/admin/legal/documents/${kind}/versions`,
      { change, effectiveAt },
      header.data,
    );
  }

  async setRequired(
    kind: LegalDocumentKind,
    required: boolean,
    version: string,
  ): Promise<ApiResult<LegalDocumentDetail>> {
    const header = ifMatch(version);
    if (!header.success) return header;
    return this.endatix.put<LegalDocumentDetail>(
      `/admin/legal/documents/${kind}/required`,
      { required },
      header.data,
    );
  }

  /** Published versions, newest first. */
  async listVersions(
    kind: LegalDocumentKind,
    request: IPagedRequest = {},
  ): Promise<ApiResult<LegalVersionsPage>> {
    const response = await this.endatix.get<PagedResponse<LegalVersionEntry>>(
      buildListLegalVersionsEndpoint(kind, request),
    );
    if (!ApiResult.isSuccess(response)) return response;
    return ApiResult.success(normalizePagedResponse(response.data));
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
