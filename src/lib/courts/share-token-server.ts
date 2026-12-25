import { createHash, randomBytes } from "node:crypto";

export function generateCourtShareToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashCourtShareToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
