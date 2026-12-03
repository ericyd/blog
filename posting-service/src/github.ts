import type { PublisherConfig } from "./config";
import { ApiError } from "./errors";

export interface PublishResult {
  sha: string;
  url: string;
}

interface GitHubResponse {
  commit?: {
    sha?: string;
    html_url?: string;
  };
  content?: {
    sha?: string;
    html_url?: string;
  };
}

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  const chunkSize = 0x2000;

  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }

  return btoa(binary);
}

function contentsUrl(repo: string, path: string): string {
  const encodedPath = path
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return `https://api.github.com/repos/${repo}/contents/${encodedPath}`;
}

export class GitHubPublisher {
  private readonly config: PublisherConfig;

  constructor(config: PublisherConfig) {
    this.config = config;
  }

  async createFile(
    path: string,
    content: string,
    message: string,
  ): Promise<PublishResult> {
    const committer =
      this.config.authorName && this.config.authorEmail
        ? {
            name: this.config.authorName,
            email: this.config.authorEmail,
          }
        : undefined;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);

    try {
      const response = await fetch(contentsUrl(this.config.repo, path), {
        method: "PUT",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${this.config.token}`,
          Accept: "application/vnd.github+json",
          "Content-Type": "application/json",
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": "blog-posting-worker",
        },
        body: JSON.stringify({
          message,
          content: toBase64(content),
          branch: this.config.branch,
          ...(committer ? { committer } : {}),
        }),
      });

      if (!response.ok) {
        if (response.status === 409 || response.status === 422) {
          throw new ApiError(
            409,
            "already_exists",
            "A file already exists at that path (likely a retry)",
          );
        }
        if (response.status === 401 || response.status === 403) {
          throw new ApiError(
            502,
            "github_auth_failed",
            "GitHub rejected the publishing credential",
          );
        }
        if (response.status === 404) {
          throw new ApiError(
            502,
            "github_repo_not_found",
            "GitHub repository or branch was not found",
          );
        }
        if (response.status === 429) {
          const retryAfter = response.headers.get("retry-after");
          throw new ApiError(
            503,
            "github_rate_limited",
            "GitHub rate limit exceeded",
            retryAfter ? { "Retry-After": retryAfter } : undefined,
          );
        }
        throw new ApiError(
          502,
          "github_error",
          `GitHub returned HTTP ${response.status}`,
        );
      }

      const data = (await response.json()) as GitHubResponse;
      const sha = data.commit?.sha ?? data.content?.sha;
      const url = data.commit?.html_url ?? data.content?.html_url;

      if (!sha || !url) {
        throw new ApiError(
          502,
          "github_malformed_response",
          "GitHub did not return commit information",
        );
      }

      return { sha, url };
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (error instanceof DOMException && error.name === "AbortError") {
        throw new ApiError(504, "github_timeout", "GitHub request timed out");
      }
      throw new ApiError(504, "github_unreachable", "GitHub request failed");
    } finally {
      clearTimeout(timeout);
    }
  }
}
