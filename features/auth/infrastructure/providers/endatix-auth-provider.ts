import { JWT } from "next-auth/jwt";
import { ENDATIX_AUTH_PROVIDER_ID } from "../auth-constants";
import { AuthError, CredentialsSignin, Session, User } from "next-auth";
import {
  IAuthProvider,
  JWTParams,
  IAuthPresentation,
  SessionParams,
} from "../types";
import Credentials from "next-auth/providers/credentials";
import { Provider } from "next-auth/providers";
import {
  ApiResult,
  isNetworkError,
  isServerError,
  isValidationError,
  SignInRequestSchema,
} from "@/lib/endatix-api/types";
import { EndatixApi } from "@/lib/endatix-api";
import { z, ZodError } from "zod";
import { decodeJwt } from "jose";
import type { EndatixJwtPayload } from "../jwt.types";
import { JWTInvalid } from "jose/errors";

export class InvalidCredentialsError extends CredentialsSignin {
  static readonly type = "InvalidCredentials";
  code = "Invalid identifier or password";
  cause = {
    message: "The supplied credentials are invalid",
  };
}

export class InvalidInputError extends ZodError {
  static readonly type = "InvalidInput";
  code = "Invalid input data";
}

export class TokenExpiredError extends AuthError {
  static readonly type = "TokenExpired";
  code = "Token expired";
  cause = {
    message: "The token has expired",
  };
}

export class NetworkError extends AuthError {
  static readonly type = "Network";
  code = "Network error";
  cause = {
    message: "Network error. Failed to connect to the Endatix API.",
  };
}

export class ServerError extends AuthError {
  static readonly type = "Server";
  code = "Server error";
  cause = {
    message: "An error occurred while processing the request",
  };
}

export class UnknownError extends AuthError {
  static readonly type = "Unknown";
  code = "Unknown error";
  cause = {
    message: "An unknown error occurred",
  };
}

const loginClaims = z.object({
  iss: z.string().min(1),
  sub: z.string().min(1),
  sid: z.uuid(),
});

function loginUser(data: { email: string; accessToken: string; refreshToken: string }) {
  // This token came directly from /auth/login, not from a client session update.
  const payload = decodeJwt<EndatixJwtPayload>(data.accessToken);
  const origin = loginClaims.safeParse(payload);
  return {
    id: payload.sub, email: data.email, name: data.email,
    accessToken: data.accessToken, refreshToken: data.refreshToken,
    expiresAt: payload.exp || Date.now() / 1000,
    nativeLogin: origin.data,
  };
}

export class EndatixAuthProvider implements IAuthProvider {
  readonly id = ENDATIX_AUTH_PROVIDER_ID;
  readonly name = "Endatix";
  readonly type = "credentials" as const;

  getProviderConfig(): Provider {
    return Credentials({
      id: this.id,
      name: this.name,
      type: this.type,
      credentials: {
        email: {
          label: "Email",
          type: "email",
          placeholder: "john.doe@example.com",
        },
        password: { label: "Password", type: "password" },
      },
      authorize: async (credentials) => {
        const validatedData = await SignInRequestSchema.safeParse({
          email: credentials?.email,
          password: credentials?.password,
        });

        if (!validatedData.success) {
          throw new InvalidInputError(validatedData.error.issues);
        }

        const endatix = new EndatixApi();
        const signInResult = await endatix.auth.signIn(validatedData.data);

        if (ApiResult.isSuccess(signInResult)) {
          try {
            return loginUser(signInResult.data);
          } catch (error: unknown) {
            if (error instanceof JWTInvalid) {
              throw new ServerError("Invalid access token");
            }

            throw new ServerError("Failed to decode access token");
          }
        }

        if (isValidationError(signInResult)) {
          throw new InvalidCredentialsError();
        }

        if (isServerError(signInResult)) {
          throw new ServerError();
        }

        if (isNetworkError(signInResult)) {
          throw new NetworkError();
        }

        throw new UnknownError();
      },
    });
  }

  validateConfig(): boolean {
    return true;
  }

  async handleJWT(params: JWTParams): Promise<JWT> {
    const { token, user, account, session, trigger } = params;

    if (trigger === "update") {
      return {
        ...token,
        access_token: session?.accessToken,
        refresh_token: session?.refreshToken,
        expires_at: session?.expiresAt,
      };
    }

    if (!user || account?.provider !== this.id) return token;
    const login = user as User & ReturnType<typeof loginUser>;
    return {
      ...token, id: user.id, email: user.email, name: user.name || user.email,
      provider: this.id, access_token: login.accessToken, refresh_token: login.refreshToken,
      expires_at: login.expiresAt, nativeLogin: login.nativeLogin,
    };
  }

  async handleSession(params: SessionParams): Promise<Session> {
    const { session, token } = params;

    session.user = {
      ...session.user,
      id: token.id as string,
    };

    session.provider = token.provider as string;
    session.accessToken = token.access_token as string;
    session.refreshToken = token.refresh_token as string;
    session.expiresAt = token.expires_at as number;

    if (token.error) {
      session.error = token.error;
    }

    return session;
  }

  getPresentationOptions(): IAuthPresentation {
    return {
      displayName: this.name,
      signInLabel: "Sign in with email",
    };
  }
}
