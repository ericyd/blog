import { z } from "zod";
import { containsRawShortcode, containsShortcode } from "./shortcodes";

const slugSchema = z
  .string()
  .min(1)
  .max(80)
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "slug must contain lowercase letters, numbers, and single hyphens",
  );

const dateSchema = z
  .string()
  .min(1)
  .refine((value) => !Number.isNaN(Date.parse(value)), {
    message: "date must be a valid ISO 8601 date",
  })
  .refine((value) => /(?:[zZ]|[+-]\d{2}:\d{2})$/.test(value), {
    message: "date must include a UTC offset (for example -06:00 or Z)",
  });

const shortcodeFree = (value: string) => !containsShortcode(value);

const titleSchema = z
  .string()
  .min(1)
  .max(200)
  .refine((value) => !/[\r\n]/.test(value), {
    message: "title must not contain newlines",
  })
  .refine(shortcodeFree, {
    message: "title must not contain Hugo shortcodes",
  });

const bodySchema = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((value) => !containsRawShortcode(value), {
      message: "raw shortcodes are not allowed",
    });

const postSchema = z
  .object({
    type: z.literal("post"),
    title: titleSchema,
    body: bodySchema(200_000),
    slug: slugSchema.optional(),
    date: dateSchema.optional(),
    description: z
      .string()
      .max(300)
      .refine(shortcodeFree, {
        message: "description must not contain Hugo shortcodes",
      })
      .optional(),
    tags: z
      .array(
        z
          .string()
          .min(1)
          .max(40)
          .refine(shortcodeFree, {
            message: "tags must not contain Hugo shortcodes",
          }),
      )
      .max(10)
      .optional(),
    draft: z.boolean().optional(),
    dryRun: z.boolean().optional(),
  })
  .strict();

const microSchema = z
  .object({
    type: z.literal("micro"),
    body: bodySchema(10_000),
    slug: slugSchema.optional(),
    date: dateSchema.optional(),
    dryRun: z.boolean().optional(),
  })
  .strict();

export const createPostSchema = z.discriminatedUnion("type", [
  postSchema,
  microSchema,
]);

export type PostInput = z.infer<typeof postSchema>;
export type MicroInput = z.infer<typeof microSchema>;
export type CreatePostInput = z.infer<typeof createPostSchema>;
