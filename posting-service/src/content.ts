import { ApiError } from "./errors";
import type { CreatePostInput, PostInput } from "./schemas";
import { escapeShortcodes } from "./shortcodes";

const MAX_FUTURE_MS = 5 * 60 * 1000;

export interface GeneratedContent {
  type: "post" | "micro";
  path: string;
  markdown: string;
  slug: string;
  date: string;
}

function localParts(date: Date, timeZone: string): Record<string, number> {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const values: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      values[part.type] = Number(part.value);
    }
  }
  return values;
}

function pad(value: number, length = 2): string {
  return String(value).padStart(length, "0");
}

export function formatDateInTimeZone(date: Date, timeZone: string): string {
  const parts = localParts(date, timeZone);
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  const offsetMinutes = Math.round((asUtc - date.getTime()) / 60_000);
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const absolute = Math.abs(offsetMinutes);
  const offset = `${sign}${pad(Math.floor(absolute / 60))}:${pad(absolute % 60)}`;

  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}:${pad(parts.second)}${offset}`;
}

export function localDatePrefix(date: Date, timeZone: string): string {
  const parts = localParts(date, timeZone);
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
}

export function slugify(input: string): string {
  const slug = input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");

  return slug || `untitled-${Date.now()}`;
}

export function normalizeBody(body: string): string {
  const normalized = body.replace(/\r\n?/g, "\n");
  return normalized.endsWith("\n") ? normalized : `${normalized}\n`;
}

function parseDate(value: string | undefined, now: Date): Date {
  if (!value) return now;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new ApiError(400, "invalid_date", "date must be a valid ISO 8601 date");
  }
  if (date.getTime() > now.getTime() + MAX_FUTURE_MS) {
    throw new ApiError(
      400,
      "future_date",
      "date must not be more than a few minutes in the future",
    );
  }
  return date;
}

function frontmatterForPost(
  input: PostInput,
  slug: string,
  date: string,
): string {
  const lines = [
    "---",
    `title: ${JSON.stringify(input.title)}`,
    `date: ${date}`,
    `draft: ${input.draft ? "true" : "false"}`,
    `slug: ${JSON.stringify(slug)}`,
  ];

  if (input.description) {
    lines.push(`description: ${JSON.stringify(input.description)}`);
  }
  if (input.tags?.length) {
    lines.push(`tags: ${JSON.stringify(input.tags)}`);
  }

  lines.push("---", "");
  return lines.join("\n");
}

function frontmatterForMicro(slug: string, date: string): string {
  return ["---", `date: ${date}`, `slug: ${JSON.stringify(slug)}`, "---", ""].join(
    "\n",
  );
}

export function generateContent(
  input: CreatePostInput,
  now: Date,
  timeZone: string,
): GeneratedContent {
  const parsedDate = parseDate(input.date, now);
  const date = formatDateInTimeZone(parsedDate, timeZone);

  const body = normalizeBody(escapeShortcodes(input.body));

  if (input.type === "post") {
    const slug = input.slug ?? slugify(input.title);
    const path = `content/${localDatePrefix(parsedDate, timeZone)}-${slug}.md`;
    const markdown = `${frontmatterForPost(input, slug, date)}${body}`;
    return { type: "post", path, markdown, slug, date };
  }

  const slug = input.slug ?? String(parsedDate.getTime());
  const path = `content/micro/${slug}.md`;
  const markdown = `${frontmatterForMicro(slug, date)}${body}`;
  return { type: "micro", path, markdown, slug, date };
}

export function publicUrl(
  type: "post" | "micro",
  slug: string,
  draft: boolean,
): string | null {
  if (draft) return null;
  return type === "post"
    ? `https://blog.ericyd.com/${slug}/`
    : `https://blog.ericyd.com/micro/${slug}/`;
}

export function commitMessage(input: CreatePostInput, date: string): string {
  if (input.type === "post") {
    return `post: ${input.title} [posting-service]`;
  }
  return `micro: ${date} [posting-service]`;
}
