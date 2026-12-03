import { ApiError } from "./errors";
import type { Env } from "./types";

export interface AuthConfig {
  currentHash: string;
  previousHash?: string;
}

export interface PublisherConfig {
  token: string;
  repo: string;
  branch: string;
  authorName?: string;
  authorEmail?: string;
}

export interface BlogConfig {
  timezone: string;
}

const SHA256_HEX = /^[a-f0-9]{64}$/;
const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

function sha256Hex(value: string | undefined): string | undefined {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) return undefined;
  if (!SHA256_HEX.test(normalized)) {
    throw new ApiError(
      500,
      "server_misconfigured",
      "POSTING_TOKEN_SHA256 must be a 64-character SHA-256 hex string",
    );
  }
  return normalized;
}

export function getAuthConfig(env: Env): AuthConfig {
  const currentHash = sha256Hex(env.POSTING_TOKEN_SHA256);
  if (!currentHash) {
    throw new ApiError(
      500,
      "server_misconfigured",
      "POSTING_TOKEN_SHA256 is not configured",
    );
  }

  const previousHash = sha256Hex(env.POSTING_TOKEN_SHA256_PREVIOUS);
  return previousHash ? { currentHash, previousHash } : { currentHash };
}

export function getPublisherConfig(env: Env): PublisherConfig {
  const token = env.GITHUB_TOKEN?.trim();
  if (!token) {
    throw new ApiError(500, "server_misconfigured", "GITHUB_TOKEN is not configured");
  }

  const repo = env.GITHUB_REPO?.trim();
  if (!repo || !REPO.test(repo)) {
    throw new ApiError(
      500,
      "server_misconfigured",
      "GITHUB_REPO must be configured as owner/repo",
    );
  }

  const branch = env.GITHUB_BRANCH?.trim();
  if (!branch) {
    throw new ApiError(500, "server_misconfigured", "GITHUB_BRANCH is not configured");
  }

  const authorName = env.COMMIT_AUTHOR_NAME?.trim() || undefined;
  const authorEmail = env.COMMIT_AUTHOR_EMAIL?.trim() || undefined;

  return { token, repo, branch, authorName, authorEmail };
}

export function getBlogConfig(env: Env): BlogConfig {
  const timezone = env.BLOG_TIMEZONE?.trim() || "America/Chicago";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format(new Date());
  } catch {
    throw new ApiError(
      500,
      "server_misconfigured",
      `BLOG_TIMEZONE is not a valid IANA time zone: ${timezone}`,
    );
  }
  return { timezone };
}
