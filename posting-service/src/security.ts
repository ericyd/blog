import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import { ApiError } from "./errors";
import type { Env, Variables } from "./types";

export const MAX_BODY_BYTES = 256 * 1024;

export const requestId = createMiddleware<{
  Bindings: Env;
  Variables: Variables;
}>(async (c, next) => {
  c.set("requestId", crypto.randomUUID());
  await next();
});

export const securityHeaders = createMiddleware<{
  Bindings: Env;
  Variables: Variables;
}>(async (c, next) => {
  await next();

  const host = new URL(c.req.url).hostname;
  const isApi = c.req.path.startsWith("/functions/post/api/");
  const isPwa = c.req.path.startsWith("/functions/post/");
  const isLocal =
    host === "localhost" || host === "127.0.0.1" || host === "[::1]";

  // Blog assets get their headers from public/_headers. The PWA, API, and
  // local development responses are handled here.
  if (!isApi && !isPwa && !isLocal) {
    return;
  }

  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("Referrer-Policy", "no-referrer");
  c.header(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), interest-cohort=()",
  );
  c.header(
    "Strict-Transport-Security",
    "max-age=31536000; includeSubDomains",
  );
  c.header(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  );

  if (isApi) {
    c.header("Cache-Control", "no-store");
  }
});

export async function readJson(
  c: Context<{ Bindings: Env; Variables: Variables }>,
): Promise<unknown> {
  const contentType = c.req.header("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("application/json")) {
    throw new ApiError(
      415,
      "unsupported_media_type",
      "Content-Type must be application/json",
    );
  }

  const contentLength = c.req.header("content-length");
  if (contentLength) {
    const length = Number(contentLength);
    if (Number.isFinite(length) && length > MAX_BODY_BYTES) {
      throw new ApiError(413, "payload_too_large", "Request body is too large");
    }
  }

  const text = await c.req.text();
  if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) {
    throw new ApiError(413, "payload_too_large", "Request body is too large");
  }

  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError(400, "invalid_json", "Request body is not valid JSON");
  }
}
