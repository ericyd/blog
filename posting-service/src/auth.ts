import type { AuthConfig } from "./config";
import { ApiError } from "./errors";

const BEARER = /^Bearer\s+(.+)$/i;

export function parseBearer(header: string | undefined): string | null {
  if (!header) return null;
  const match = BEARER.exec(header.trim());
  const token = match?.[1]?.trim();
  return token || null;
}

export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  const left = a.toLowerCase();
  const right = b.toLowerCase();
  if (left.length !== right.length) return false;

  let diff = 0;
  for (let i = 0; i < left.length; i += 1) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyToken(
  token: string,
  config: AuthConfig,
): Promise<boolean> {
  const presented = await hashToken(token);
  if (timingSafeEqualHex(presented, config.currentHash)) return true;
  return config.previousHash
    ? timingSafeEqualHex(presented, config.previousHash)
    : false;
}

export function unauthorized(): ApiError {
  return new ApiError(401, "invalid_token", "Missing or invalid bearer token", {
    "WWW-Authenticate": "Bearer",
  });
}
