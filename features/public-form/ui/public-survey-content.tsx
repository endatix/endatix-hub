import { getClientStorageConfig } from "@/features/asset-storage/server";
import { FormTokenCookieStore } from "@/features/public-form/infrastructure/cookie-store";
import type { PublicSurveyRuntimeProps } from "@/features/public-form/types";
import { EmbedHeightReporter } from "@/features/public-form/ui/embed-height-reporter";
import { PublicFormAccessError } from "@/features/public-form/ui/public-form-access-error";
import SurveyJsWrapper, {
  FinishedSubmission,
} from "@/features/public-form/ui/survey-js-wrapper";
import { TokenSubmissionError } from "@/features/public-form/ui/token-submission-error";
import { loadPublicSurveyPageUseCase } from "@/features/public-form/use-cases/load-public-survey-page.use-case";
import { recaptchaConfig } from "@/features/recaptcha/recaptcha-config";
import { ReCaptchaStyleFix } from "@/features/recaptcha/ui/recaptcha-style-fix";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import Script from "next/script";

export type PublicSurveyContentProps = {
  formId: string;
  urlToken?: string;
  variant: PublicSurveyRuntimeProps["variant"];
};

type LoadedPage = Extract<
  Awaited<ReturnType<typeof loadPublicSurveyPageUseCase>>,
  { kind: "success" }
>;

/** The props sent to the client, field by field: nothing new crosses to the browser by default. */
function toSurveyRuntime(
  page: LoadedPage,
  request: PublicSurveyContentProps,
): PublicSurveyRuntimeProps {
  return {
    activeDefinition: page.activeDefinition,
    submissionPhase: page.submissionPhase,
    canStartOver: page.canStartOver,
    isRespondentTestMode: page.isRespondentTestMode,
    testInspector: page.testInspector,
    submission: page.submission,
    storageConfig: getClientStorageConfig(),
    ...request,
  };
}

type TokenErrorPage = Extract<
  Awaited<ReturnType<typeof loadPublicSurveyPageUseCase>>,
  { kind: "tokenSubmissionError" | "submissionLoadError" }
>;

function tokenErrorProps(page: TokenErrorPage) {
  return {
    errorCode: page.errorCode,
    personalLink: page.kind === "tokenSubmissionError" && page.personalLink,
  };
}

function FormReCaptcha({ required }: Readonly<{ required?: boolean }>) {
  if (!required || !recaptchaConfig.isReCaptchaEnabled()) return null;
  return (
    <>
      <Script src={recaptchaConfig.JS_URL} strategy="afterInteractive" />
      <ReCaptchaStyleFix />
    </>
  );
}

async function respondentStore(variant:PublicSurveyRuntimeProps["variant"]) {
  const jar = await cookies();
  const partitioned = variant === "embed" && ((await headers()).get("sec-fetch-site") === "cross-site" || FormTokenCookieStore.hasEmbedCookie(jar));
  return {partitioned, tokenStore:new FormTokenCookieStore(jar,{partitioned})};
}

export async function PublicSurveyContent({
  formId,
  urlToken,
  variant,
}: Readonly<PublicSurveyContentProps>) {
  const {tokenStore,partitioned} = await respondentStore(variant);
  const pageResult = await loadPublicSurveyPageUseCase({
    formId,
    tokenStore,
    urlToken,
  });

  if (
    pageResult.kind === "unauthorized" ||
    pageResult.kind === "forbidden" ||
    pageResult.kind === "formUnavailable" ||
    pageResult.kind === "accessLoadError"
  ) {
    return (
      <PublicFormAccessError
        errorCode={
          pageResult.kind === "accessLoadError"
            ? pageResult.errorCode
            : undefined
        }
        formId={formId}
        kind={pageResult.kind}
        message={
          pageResult.kind === "formUnavailable" ? pageResult.message : undefined
        }
        title={
          pageResult.kind === "formUnavailable" ? pageResult.title : undefined
        }
        urlToken={urlToken}
        variant={variant}
      />
    );
  }

  if (pageResult.kind === "notFound") {
    return notFound();
  }

  if (
    pageResult.kind === "tokenSubmissionError" ||
    pageResult.kind === "submissionLoadError"
  ) {
    return (
      <TokenSubmissionError
        {...tokenErrorProps(pageResult)}
        variant={variant}
      />
    );
  }

  const request = { formId, urlToken, variant };
  return (
    <>
      {variant === "embed" && <EmbedHeightReporter />}
      {pageResult.kind === "finished" ? (
        <FinishedSubmission survey={{ ...pageResult, ...request }} />
      ) : (
        <>
          <FormReCaptcha
            required={pageResult.activeDefinition.requiresReCaptcha}
          />
          <SurveyJsWrapper survey={{...toSurveyRuntime(pageResult, request), partitionedCookie:partitioned}} />
        </>
      )}
    </>
  );
}
