import { JWTPayload } from "jose";

export type NativeLogin = Readonly<{ iss: string; sub: string; sid: string }>;

export interface EndatixJwtPayload extends JWTPayload {
  permission?: string[];
  role?: string[];
  tid?: string;
  act?: string;
}
