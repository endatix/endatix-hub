export type SlackSettings = {
  active: boolean;
  webhookUrl?: string;
  channelName?: string;
};

export type WebHookSettings = {
  events: {
    [eventName: string]: {
      isEnabled: boolean;
      webHookEndpoints: Array<{ url: string }>;
    };
  };
};

export type CustomExportSettings = {
  id: string;
  name: string;
  sqlFunctionName: string;
};

export type TenantSettings = {
  tenantId: string;
  /** The organization's name. Missing from an API that does not return it yet. */
  name?: string | null;
  submissionTokenExpiryHours?: number | null;
  isSubmissionTokenValidAfterCompletion: boolean;
  requireFolderAssignment?: boolean;
  slackSettings?: SlackSettings;
  webHookSettings?: WebHookSettings;
  customExports?: CustomExportSettings[];
  modifiedAt?: string | null;
};

export type PatchTenantSettingsRequest = {
  name?: string;
  requireFolderAssignment?: boolean;
  submissionTokenExpiryHours?: number;
  clearSubmissionTokenExpiryHours?: boolean;
};
