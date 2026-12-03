export interface Env {
  ASSETS: Fetcher;

  POSTING_TOKEN_SHA256: string;
  POSTING_TOKEN_SHA256_PREVIOUS?: string;

  GITHUB_TOKEN: string;
  GITHUB_REPO: string;
  GITHUB_BRANCH: string;
  BLOG_TIMEZONE: string;

  COMMIT_AUTHOR_NAME?: string;
  COMMIT_AUTHOR_EMAIL?: string;
}

export interface Variables {
  requestId: string;
}
