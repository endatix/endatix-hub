"use client";

import React, { useMemo } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  AlertTriangle,
  CheckCircle2,
  EyeOff,
  Globe,
  Info,
  Layers,
  FileJson,
  Image as ImageIcon,
  Lock,
  Zap,
  ListTodo,
  FileUp,
  ShieldCheck,
  ShieldX,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ReactElementFactory } from "survey-react-ui";
import { FormDiagnosticsPlugin } from "../form-diagnostics-plugin";
import { AudienceFindings, useAudienceFindings } from "./audience-findings";
import { ConvertLargeChoiceLists } from "./convert-large-choice-lists";
import { clientCheck, DraftDiagnostics } from "./diagnostic-checks";

import { diagnosticIssues, formatNumber, formatSize } from "../diagnostic-issues";

interface FormDiagnosticsViewProps {
  model?: FormDiagnosticsPlugin;
}

interface FormDiagnosticsTabProps {
  data?: FormDiagnosticsPlugin | { model?: FormDiagnosticsPlugin };
}

function getFormAccessLabel(isPublic: boolean | undefined): string {
  if (isPublic === undefined) {
    return "-";
  }

  return isPublic ? "Public" : "Private";
}

function DiagnosticsHeader({draft}: Readonly<{draft:boolean}>) {
  return <CardHeader className="pb-4">
    <CardTitle className="flex items-center gap-2 text-xl"><Layers className="h-6 w-6" />Diagnostics</CardTitle>
    <CardDescription className="text-sm">{draft
      ? "Checks form size, questions, choices, logic, access, and the checks the server runs before publishing."
      : "Checks form size, questions, choices, logic, assets, and security signals."}</CardDescription>
  </CardHeader>;
}

function getSeverityIcon(severity: string) {
  if (severity === "info") return <Info className="h-4 w-4" />;
  if (severity === "critical" || severity === "warning") return <AlertTriangle className="h-4 w-4" />;
  return <CheckCircle2 className="h-4 w-4" />;
}

function getSeverityColor(severity: string, info: string) {
  if (severity === "critical") return "text-destructive border-destructive/50 bg-destructive/10";
  if (severity === "warning") return "text-orange-600 border-orange-200 bg-orange-50 dark:bg-orange-950/20 dark:text-orange-400 dark:border-orange-800";
  return severity === "info" ? info : "";
}

export const FormDiagnosticsView = ({
  model,
}: Readonly<FormDiagnosticsViewProps>) => {
  const stats = model?.stats;
  const audienceFindings = useAudienceFindings(model);
  const PublishChecks = React.useContext(DraftDiagnostics);

  const issues = useMemo(() => {
    return diagnosticIssues(stats);
  }, [stats]);

  if (!model || !stats) {
    return (
      <div className="p-6 text-center text-muted-foreground">
        No diagnostics data available.
      </div>
    );
  }

  const requiresReCaptcha = model.requiresReCaptcha;
  const isPublic = model.isPublic;
  const infoAlertClassName =
    "text-blue-600 border-blue-200 bg-blue-50 dark:bg-blue-950/20 dark:text-blue-400 dark:border-blue-800";
  const warningCardClassName =
    "border-orange-200 bg-orange-50 text-orange-700 dark:bg-orange-950/20 dark:border-orange-800 dark:text-orange-300";
  const choicesJsonThreshold = 100 * 1024;
  const maxSingleChoicesThreshold = 50 * 1024;
  const jsonSizeThreshold = 1024 * 1024;
  const questionCountThreshold = 100;
  const embeddedImagesThreshold = 5;
  const logicConditionsThreshold = 50;
  const largestChoicesThreshold = 200;
  const hasLargeJson = stats.uncompressedSize > jsonSizeThreshold;
  const hasHighQuestionCount = stats.totalQuestions > questionCountThreshold;
  const hasManyEmbeddedImages =
    stats.embeddedImagesCount > embeddedImagesThreshold;
  const hasComplexLogic = stats.logicConditionsCount > logicConditionsThreshold;
  const hasLargeChoiceList =
    stats.maxDropdownChoicesCount > largestChoicesThreshold;
  const hasLargeChoicesJsonTotal =
    stats.totalChoicesJsonSize > choicesJsonThreshold;
  const hasLargeSingleChoicesJson =
    stats.maxChoicesJsonSize > maxSingleChoicesThreshold;
  const shouldHighlightConverter =
    [hasLargeChoiceList, hasLargeChoicesJsonTotal, hasLargeSingleChoicesJson].includes(true);
  const converterAttentionMessage = shouldHighlightConverter
    ? `Large choices detected (max dropdown: ${formatNumber(stats.maxDropdownChoicesCount)}, choices JSON total: ${formatSize(stats.totalChoicesJsonSize)}, max single: ${formatSize(stats.maxChoicesJsonSize)}). Use bulk conversion below to move inline choices into data lists.`
    : undefined;
  const formAccessLabel = getFormAccessLabel(isPublic);
  const metricCardClass = (isWarning: boolean) =>
    `flex flex-col gap-1.5 rounded-lg border bg-card p-4 ${
      isWarning ? warningCardClassName : ""
    }`;


  return (
    <div className="h-full overflow-y-auto bg-background p-6">
      <Card className="mx-auto max-w-6xl">
        <DiagnosticsHeader draft={!!PublishChecks}/>
        <CardContent className="space-y-6">
          {PublishChecks && <PublishChecks rows={[
            clientCheck("Questions", formatNumber(stats.totalQuestions), false),
            clientCheck("Logic conditions", formatNumber(stats.logicConditionsCount), hasComplexLogic),
            clientCheck("Choice lists", `${stats.dropdownCount} dropdowns`, shouldHighlightConverter),
            clientCheck("Form definition size", formatSize(stats.uncompressedSize), hasLargeJson),
            clientCheck("Embedded images", formatNumber(stats.embeddedImagesCount), hasManyEmbeddedImages),
            clientCheck("File uploads", formatNumber(stats.fileUploadCount), stats.fileUploadWithoutBlobCount > 0),
            clientCheck("Personalization", `${audienceFindings.length} findings`, audienceFindings.length > 0),
            {label:"Form access", kind:"Setting", status:formAccessLabel, variant:"outline"},
          ]}/>}
          <div>
            <h4 className="mb-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              FORM ELEMENTS AND COMPLEXITY
            </h4>
            <div className="grid grid-cols-2 gap-5 md:grid-cols-3 xl:grid-cols-6">
              <div className={metricCardClass(hasLargeJson)}>
                <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <FileJson className="h-4 w-4" /> JSON Size (UTF-8)
                </span>
                <span className="text-xl font-semibold">
                  {formatSize(stats.uncompressedSize)}
                </span>
              </div>
              <div className={metricCardClass(hasHighQuestionCount)}>
                <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <ListTodo className="h-4 w-4" /> Questions
                </span>
                <span className="text-xl font-semibold">
                  {formatNumber(stats.totalQuestions)}
                </span>
              </div>
              <div className={metricCardClass(hasManyEmbeddedImages)}>
                <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <ImageIcon className="h-4 w-4" /> Embedded Images
                </span>
                <span className="text-xl font-semibold">
                  {formatNumber(stats.embeddedImagesCount)}
                  {stats.embeddedImagesSizeBytes > 0 && (
                    <span className="ml-1 text-sm font-normal text-muted-foreground">
                      ({formatSize(stats.embeddedImagesSizeBytes)})
                    </span>
                  )}
                </span>
              </div>
              <div className={metricCardClass(hasComplexLogic)}>
                <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Zap className="h-4 w-4" /> Logic conditions
                </span>
                <span className="text-xl font-semibold">
                  {formatNumber(stats.logicConditionsCount)}
                </span>
              </div>
              <div className="flex flex-col gap-1.5 rounded-lg border bg-card p-4">
                <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <EyeOff className="h-4 w-4" /> Hidden (invisible)
                </span>
                <span className="text-xl font-semibold">
                  {formatNumber(stats.invisibleLogicItemsCount)}
                </span>
              </div>
              <div className={metricCardClass(false)}>
                <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  Dropdowns
                </span>
                <span className="text-xl font-semibold">
                  {formatNumber(stats.dropdownCount)}
                </span>
              </div>
              <div className={metricCardClass(hasLargeChoiceList)}>
                <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  Largest list (choices)
                </span>
                <span className="text-xl font-semibold">
                  {formatNumber(stats.maxDropdownChoicesCount)}
                </span>
              </div>
              <div className={metricCardClass(hasLargeChoicesJsonTotal)}>
                <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  Choices JSON (total)
                </span>
                <span className="text-xl font-semibold">
                  {formatSize(stats.totalChoicesJsonSize)}
                </span>
              </div>
              <div className={metricCardClass(hasLargeSingleChoicesJson)}>
                <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  Choices JSON (max)
                </span>
                <span className="text-xl font-semibold">
                  {formatSize(stats.maxChoicesJsonSize)}
                </span>
              </div>
              <div className={metricCardClass(false)}>
                <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <FileUp className="h-4 w-4" /> File Uploads
                </span>
                <span className="text-xl font-semibold">
                  {formatNumber(stats.fileUploadCount)}
                </span>
              </div>
              <div className={metricCardClass(false)}>
                <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  {requiresReCaptcha ? (
                    <ShieldCheck className="h-4 w-4 text-green-500" />
                  ) : (
                    <ShieldX className="h-4 w-4 text-muted-foreground" />
                  )}{" "}
                  reCAPTCHA
                </span>
                <span className="text-xl font-semibold">
                  {requiresReCaptcha ? "Enabled" : "Disabled"}
                </span>
              </div>
              <div className={metricCardClass(false)}>
                <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  {isPublic === true ? (
                    <Globe className="h-4 w-4" />
                  ) : (
                    <Lock className="h-4 w-4" />
                  )}{" "}
                  Form access
                </span>
                <span className="text-xl font-semibold">{formAccessLabel}</span>
              </div>
            </div>
          </div>

          <ConvertLargeChoiceLists
            model={model}
            attentionMessage={converterAttentionMessage}
            attentionClassName={infoAlertClassName}
          />

          <AudienceFindings findings={audienceFindings} actions={model} />

          {issues.length > 0 ? (
            <div className="space-y-3 pt-2">
              <h4 className="flex items-center gap-2 text-sm font-medium">
                Potential Issues{" "}
                <Badge variant="secondary">{formatNumber(issues.length)}</Badge>
              </h4>
              {issues.map((issue) => (
                <Alert
                  key={issue.title}
                  className={getSeverityColor(issue.severity, infoAlertClassName)}
                >
                  {getSeverityIcon(issue.severity)}
                  <AlertTitle className="text-sm font-semibold">
                    {issue.title}
                  </AlertTitle>
                  <AlertDescription className="text-xs opacity-90">
                    {issue.description}
                    {issue.url && (
                      <span className="mt-2 block">
                        <a
                          href={issue.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-primary underline underline-offset-2 hover:no-underline"
                        >
                          RESTful choices (ChoicesRestful) -&gt;
                        </a>
                      </span>
                    )}
                  </AlertDescription>
                </Alert>
              ))}
            </div>
          ) : (
            !PublishChecks && audienceFindings.length === 0 && (
              <Alert className="border-green-200 bg-green-50 text-green-600 dark:border-green-800 dark:bg-green-950/20 dark:text-green-400">
                <CheckCircle2 className="h-4 w-4" />
                <AlertTitle>All Good!</AlertTitle>
                <AlertDescription>
                  No issues detected in the form structure.
                </AlertDescription>
              </Alert>
            )
          )}
        </CardContent>
      </Card>
    </div>
  );
};

function getDiagnosticsModel(
  data: FormDiagnosticsTabProps["data"],
): FormDiagnosticsPlugin | undefined {
  if (data instanceof FormDiagnosticsPlugin) {
    return data;
  }

  return data?.model;
}

export function FormDiagnosticsTab({
  data,
}: Readonly<FormDiagnosticsTabProps>) {
  const model = getDiagnosticsModel(data);

  return <FormDiagnosticsView model={model} />;
}

function renderFormDiagnosticsTab(props: unknown) {
  return <FormDiagnosticsTab {...(props as FormDiagnosticsTabProps)} />;
}

let isRegistered = false;
export function registerFormDiagnosticsTab() {
  if (isRegistered) return;

  ReactElementFactory.Instance.registerElement(
    "svc-tab-form-diagnostics",
    renderFormDiagnosticsTab,
  );
  isRegistered = true;
}
