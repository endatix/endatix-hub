import { EndatixApi } from "../endatix-api";
import { ApiResult } from "../shared/api-result";
import { Result } from "@/lib/result";
import { validateEndatixId } from "@/lib/utils/type-validators";
import { ExportFormats } from "./export-formats";
import { ExportMappings } from "./export-mappings";
import { ExportCapabilities } from "./export-capabilities";
import { ExportNamingConventions } from "./export-naming-conventions";
import { SubmissionGrid } from "./submission-grid";
import { SubmissionViews } from "./submission-view";
import type {
  BackfillSubmissionsRequest,
  BackfillSubmissionsResponse,
  CompileFormSchemaResponse,
  FormSchemaLocalesResponse,
  ReportingRebuildView,
  StartRebuildRequest,
} from "./types";

export class Reporting {
  private _exportFormats?: ExportFormats;
  private _exportMappings?: ExportMappings;
  private _exportCapabilities?: ExportCapabilities;
  private _exportNamingConventions?: ExportNamingConventions;
  private _submissionGrid?: SubmissionGrid;
  private _submissionViews?: SubmissionViews;

  constructor(private readonly endatix: EndatixApi) {}

  get exportFormats(): ExportFormats {
    this._exportFormats ??= new ExportFormats(this.endatix);
    return this._exportFormats;
  }

  get exportMappings(): ExportMappings {
    this._exportMappings ??= new ExportMappings(this.endatix);
    return this._exportMappings;
  }

  get exportCapabilities(): ExportCapabilities {
    this._exportCapabilities ??= new ExportCapabilities(this.endatix);
    return this._exportCapabilities;
  }

  get exportNamingConventions(): ExportNamingConventions {
    this._exportNamingConventions ??= new ExportNamingConventions(this.endatix);
    return this._exportNamingConventions;
  }

  get submissionGrid(): SubmissionGrid {
    this._submissionGrid ??= new SubmissionGrid(this.endatix);
    return this._submissionGrid;
  }

  get submissionViews(): SubmissionViews {
    this._submissionViews ??= new SubmissionViews(this.endatix);
    return this._submissionViews;
  }

  async compileSchema(
    formId: string,
    options: { replace?: boolean } = {},
  ): Promise<ApiResult<CompileFormSchemaResponse>> {
    const validateFormIdResult = validateEndatixId(formId, "formId");
    if (Result.isError(validateFormIdResult)) {
      return ApiResult.validationError(validateFormIdResult.message);
    }

    return this.endatix.post<CompileFormSchemaResponse>(
      `/forms/${validateFormIdResult.value}/reporting/compile-schema`,
      options.replace === true ? { replace: true } : {},
    );
  }

  async startRebuild(
    formId: string,
    request: StartRebuildRequest = {},
  ): Promise<ApiResult<ReportingRebuildView>> {
    const validateFormIdResult = validateEndatixId(formId, "formId");
    if (Result.isError(validateFormIdResult)) {
      return ApiResult.validationError(validateFormIdResult.message);
    }

    return this.endatix.post<ReportingRebuildView>(
      `/forms/${validateFormIdResult.value}/reporting/rebuilds`,
      request.replace === true ? { replace: true } : {},
    );
  }

  async getCurrentRebuild(
    formId: string,
  ): Promise<ApiResult<ReportingRebuildView>> {
    const validateFormIdResult = validateEndatixId(formId, "formId");
    if (Result.isError(validateFormIdResult)) {
      return ApiResult.validationError(validateFormIdResult.message);
    }

    return this.endatix.get<ReportingRebuildView>(
      `/forms/${validateFormIdResult.value}/reporting/rebuilds/current`,
    );
  }

  async getFormSchemaLocales(
    formId: string,
  ): Promise<ApiResult<FormSchemaLocalesResponse>> {
    const validateFormIdResult = validateEndatixId(formId, "formId");
    if (Result.isError(validateFormIdResult)) {
      return ApiResult.validationError(validateFormIdResult.message);
    }

    return this.endatix.get<FormSchemaLocalesResponse>(
      `/forms/${validateFormIdResult.value}/reporting/locales`,
    );
  }

  async backfillSubmissions(
    formId: string,
    request: BackfillSubmissionsRequest = {},
  ): Promise<ApiResult<BackfillSubmissionsResponse>> {
    const validateFormIdResult = validateEndatixId(formId, "formId");
    if (Result.isError(validateFormIdResult)) {
      return ApiResult.validationError(validateFormIdResult.message);
    }

    const body: BackfillSubmissionsRequest = {
      batchSize: request.batchSize,
      afterSubmissionId: request.afterSubmissionId,
      force: request.force,
    };
    if (request.completionScope) {
      body.completionScope = request.completionScope;
    }

    return this.endatix.post<BackfillSubmissionsResponse>(
      `/forms/${validateFormIdResult.value}/submissions/backfill`,
      body,
    );
  }
}

export type {
  ColumnAliasNamingConventionDto,
  ExportCapabilityDto,
  ExportDeliveryFormat,
  ExportFormatListItem,
  ExportFormatSettingsInput,
  ExportMappingListItem,
  ExportProfile,
  ExportTarget,
  CreateExportFormatRequestBody,
  UpdateExportFormatRequestBody,
  UpsertExportMappingRequestBody,
} from "./export-format-types";
