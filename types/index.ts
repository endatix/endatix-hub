export type Form = {
  id: string;
  name: string;
  description?: string;
  isEnabled: boolean;
  isPublic: boolean;
  limitOnePerUser?: boolean;
  submissionTokenExpiryHours?: number | null;
  metadata?: string;
  createdAt: Date;
  modifiedAt?: Date;
  submissionsCount?: number;
  themeId?: string;
  webHookSettingsJson?: string;
  activeDefinitionId?: string;
  folderId: string | null;
  /** Null while the form has never been published. An API that does not send it means that someone has. */
  publishedAt?: string | null;
  /** The live version's number. Null until the first publish. */
  activeNumber?: number | null;
  /** Null while nobody has published, or for a publish from before publishers were recorded. */
  publishedBy?: string | null;
  /** Only a read of one form sends it, and not for someone who has left the organization. */
  publishedByName?: string;
  /** When the draft was last edited or discarded. Null without a draft; absent from an older API. */
  draftModifiedAt?: string | null;
  /** Whether saved edits wait for a publish. Absent from an older API, which has no drafts. */
  hasUnpublishedChanges?: boolean;
};

export type FormDefinition = {
  id: string;
  isDraft: boolean;
  jsonData: string;
  formId: string;
  isActive: boolean;
  createdAt: Date;
  modifiedAt: Date;
  themeModel?: string;
  customQuestions?: string[];
  requiresReCaptcha?: boolean;
  limitOnePerUser?: boolean;
  metadata?: string;
};

export type ActiveDefinition = FormDefinition;

export type FormTemplate = {
  id: string;
  name: string;
  description?: string;
  createdAt: Date;
  modifiedAt?: Date;
  jsonData?: string;
  folderId: string | null;
};

export type SlackAuthResponse = {
  ok: boolean;
  error: string;
  access_token: string;
};

export type WebHookEndpointConfig = {
  Url: string;
};

export type WebHookEventConfig = {
  IsEnabled: boolean;
  WebHookEndpoints: WebHookEndpointConfig[];
};

export type WebHookConfiguration = {
  Events: Record<string, WebHookEventConfig>;
};

export type SlackSettings = {
  token?: string;
  endatixHubBaseUrl?: string;
  channelId?: string;
  active: boolean;
};

export type WebHookSettings = {
  events: {
    [eventName: string]: {
      isEnabled: boolean;
      webHookEndpoints: Array<{ url: string }>;
    };
  };
};

export type TenantSettings = {
  tenantId: string;
  submissionTokenExpiryHours?: number | null;
  isSubmissionTokenValidAfterCompletion: boolean;
  requireFolderAssignment: boolean;
  slackSettings?: SlackSettings;
  webHookSettings?: WebHookSettings;
  modifiedAt?: string | null;
};

export * from "./submission-status";
