import { Hono, type Context } from "hono";
import { createMiddleware } from "hono/factory";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { parseBearer, unauthorized, verifyToken } from "./auth";
import { getAuthConfig, getBlogConfig, getPublisherConfig } from "./config";
import {
  commitMessage,
  generateContent,
  publicUrl,
  type GeneratedContent,
} from "./content";
import { ApiError, errorBody } from "./errors";
import { GitHubPublisher } from "./github";
import { createPostSchema } from "./schemas";
import { readJson, requestId, securityHeaders } from "./security";
import type { Env, Variables } from "./types";

const app = new Hono<{ Bindings: Env; Variables: Variables }>();
const api = new Hono<{ Bindings: Env; Variables: Variables }>();

app.use("*", requestId, securityHeaders);

const requireAuth = createMiddleware<{
  Bindings: Env;
  Variables: Variables;
}>(async (c, next) => {
  if (c.req.query("token") || c.req.query("access_token")) {
    throw unauthorized();
  }

  const token = parseBearer(c.req.header("authorization"));
  if (!token || !(await verifyToken(token, getAuthConfig(c.env)))) {
    throw unauthorized();
  }
  await next();
});

function zodMessage(error: {
  issues: Array<{ path: Array<string | number>; message: string }>;
}): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.length ? issue.path.join(".") : "body";
      return `${path}: ${issue.message}`;
    })
    .join("; ");
}

function methodNotAllowed(allow: string) {
  return (c: Context<{ Bindings: Env; Variables: Variables }>): Response => {
    c.header("Allow", allow);
    return c.json(
      errorBody("method_not_allowed", "Method not allowed", c.get("requestId")),
      405,
    );
  };
}

api.get("/health", (c) => c.json({ ok: true }));

api.get("/auth/check", requireAuth, (c) => c.body(null, 204));

api.post("/posts", requireAuth, async (c) => {
  const payload = await readJson(c);
  const parsed = createPostSchema.safeParse(payload);

  if (!parsed.success) {
    const hasUnknownField = parsed.error.issues.some(
      (issue) => issue.code === "unrecognized_keys",
    );
    throw new ApiError(
      hasUnknownField ? 400 : 422,
      hasUnknownField ? "unknown_field" : "invalid_payload",
      zodMessage(parsed.error),
    );
  }

  const input = parsed.data;
  const blog = getBlogConfig(c.env);
  const generated: GeneratedContent = generateContent(
    input,
    new Date(),
    blog.timezone,
  );

  if (input.dryRun) {
    return c.json(
      {
        ok: true,
        type: generated.type,
        path: generated.path,
        markdown: generated.markdown,
      },
      200,
    );
  }

  const publisher = new GitHubPublisher(getPublisherConfig(c.env));
  const commit = await publisher.createFile(
    generated.path,
    generated.markdown,
    commitMessage(input, generated.date),
  );

  const draft = input.type === "post" ? Boolean(input.draft) : false;
  return c.json(
    {
      ok: true,
      type: generated.type,
      path: generated.path,
      commit: {
        sha: commit.sha,
        url: commit.url,
      },
      siteUrl: publicUrl(generated.type, generated.slug, draft),
      deploy: "triggered",
    },
    201,
  );
});

api.all("/health", methodNotAllowed("GET"));
api.all("/auth/check", methodNotAllowed("GET"));
api.all("/posts", methodNotAllowed("POST"));

api.all("*", (c) =>
  c.json(
    errorBody("not_found", "API route not found", c.get("requestId")),
    404,
  ),
);

app.route("/functions/post/api", api);

app.all("*", (c) => c.env.ASSETS.fetch(c.req.raw));

app.onError((error, c) => {
  const id = c.get("requestId");

  if (error instanceof ApiError) {
    if (error.headers) {
      for (const [name, value] of Object.entries(error.headers)) {
        c.header(name, value);
      }
    }
    return c.json(
      errorBody(error.code, error.message, id),
      error.status as ContentfulStatusCode,
    );
  }

  console.error(
    JSON.stringify({
      level: "error",
      requestId: id,
      path: c.req.path,
      message: error instanceof Error ? error.message : "Unknown error",
    }),
  );

  return c.json(
    errorBody("internal_error", "Internal server error", id),
    500,
  );
});

export default app;
