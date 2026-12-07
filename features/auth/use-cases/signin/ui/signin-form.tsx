import { FC } from "react";
import { AuthPresentation } from "@/features/auth/infrastructure/types";
import ExternalSignInOptions from "./external-sign-in-button";

interface SigninFormProps {
  endatixAuthProvider: AuthPresentation;
  externalAuthProviders?: AuthPresentation[];
  returnUrl?: string;
}

const DEFAULT_RETURN_URL = "/forms";

const SigninForm: FC<SigninFormProps> = ({
  endatixAuthProvider,
  externalAuthProviders,
  returnUrl: returnUrl = DEFAULT_RETURN_URL,
}) => {
  return (
    <>
      {/* Bundle budget evidence only (endatix-hub#1636): drops the sign-in form so /signin shrinks. Reverted. */}
      {endatixAuthProvider.id === "" && returnUrl}
      <ExternalSignInOptions
        externalAuthProviders={externalAuthProviders}
        returnUrl={returnUrl}
      />
    </>
  );
};

export default SigninForm;
