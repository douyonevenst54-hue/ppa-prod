/**
 * Zod schemas for the creator "create content" routes:
 *   POST /api/predictions, POST /api/polls, POST /api/challenges.
 *
 * Before these existed the routes destructured req.json() and handed the
 * values straight to Prisma, so a missing title, an unknown category or a
 * string durationDays came back as a 500 from Prisma (or, for durationDays,
 * as an "Invalid Date" endsAt). Now a bad body is a 400 with a readable error.
 *
 * Limits mirror the creator pages in src/app/creator/new/* so nothing those
 * pages can send is rejected:
 *   - titles: 120 characters (the prediction/poll inputs' maxLength).
 *   - options: up to 6, 60 characters each (poll page).
 *   - questions: up to 10, text 120 characters, 2–4 options (challenge page).
 *   - durationDays: whole days, 1–30 for predictions and polls (the pages
 *     offer 1/3/7/14). Challenges allow 1–365 because the challenge page
 *     publishes with durationDays: 365, and creator challenges are meant to
 *     stay playable for a long time.
 *   - rewardPool: a non-negative whole number (Content.rewardPool is an Int).
 *     Whether it should be debited from the creator is an open owner
 *     question (PROGRESS.md 2026-12-07), so it is only bounded here.
 *
 * Unknown keys (including a legacy creatorId) are stripped, not rejected:
 * the creator always comes from the session.
 */

import { z } from "zod";

export const CATEGORIES = ["SPORTS", "FINANCE", "TECH", "POLITICS", "SOCIAL", "GENERAL"] as const;
export const DIFFICULTIES = ["EASY", "MEDIUM", "HARD"] as const;

/** Postgres INTEGER max — larger values would fail in Prisma with a 500. */
const INT32_MAX = 2_147_483_647;

const title = z.string().trim().min(1, "Title is required").max(120, "Title must be at most 120 characters");
const category = z.enum(CATEGORIES, { error: "Unknown category" });
const optionText = z.string().trim().min(1, "Options cannot be empty").max(60, "Options must be at most 60 characters");
const rewardPool = z
  .number({ error: "rewardPool must be a number" })
  .int("rewardPool must be a whole number")
  .min(0, "rewardPool cannot be negative")
  .max(INT32_MAX, "rewardPool is too large")
  .default(0);

const durationDays = (max: number) =>
  z
    .number({ error: "durationDays must be a number" })
    .int("durationDays must be a whole number of days")
    .min(1, "durationDays must be at least 1")
    .max(max, `durationDays must be at most ${max}`);

const uniqueOptions = (options: string[]) => new Set(options).size === options.length;

export const CreatePredictionSchema = z.object({
  title,
  category,
  options: z
    .array(optionText)
    .min(2, "At least 2 options are required")
    .max(6, "At most 6 options are allowed")
    .refine(uniqueOptions, "Options must be different"),
  durationDays: durationDays(30),
  rewardPool,
});

export const CreatePollSchema = z.object({
  title,
  category,
  options: z
    .array(optionText)
    .min(2, "At least 2 options are required")
    .max(6, "At most 6 options are allowed")
    .refine(uniqueOptions, "Options must be different"),
  durationDays: durationDays(30),
  weighted: z.boolean().optional(),
});

export const ChallengeQuestionSchema = z
  .object({
    text: z.string().trim().min(1, "Question text is required").max(120, "Question text must be at most 120 characters"),
    options: z
      .array(optionText)
      .min(2, "Each question needs at least 2 options")
      .max(4, "Each question has at most 4 options")
      .refine(uniqueOptions, "Options must be different"),
    correctAnswer: z.string().trim().min(1, "correctAnswer is required"),
    timeSeconds: z
      .number({ error: "timeSeconds must be a number" })
      .int("timeSeconds must be a whole number")
      .min(5, "timeSeconds must be at least 5")
      .max(120, "timeSeconds must be at most 120"),
  })
  .refine((q) => q.options.includes(q.correctAnswer), {
    message: "correctAnswer must be one of the options",
    path: ["correctAnswer"],
  });

export const CreateChallengeSchema = z.object({
  title,
  category,
  difficulty: z.enum(DIFFICULTIES, { error: "Unknown difficulty" }).default("MEDIUM"),
  questions: z
    .array(ChallengeQuestionSchema)
    .min(1, "At least 1 question is required")
    .max(10, "At most 10 questions are allowed"),
  durationDays: durationDays(365),
  rewardPool,
});

export type CreatePredictionInput = z.infer<typeof CreatePredictionSchema>;
export type CreatePollInput = z.infer<typeof CreatePollSchema>;
export type CreateChallengeInput = z.infer<typeof CreateChallengeSchema>;

export type ParsedBody<T> = { ok: true; data: T } | { ok: false; error: string; issues: z.core.$ZodIssue[] };

/**
 * Parse a JSON body with a schema. On failure, `error` is one readable line
 * (the creator pages show `data.error` as-is) and `issues` has the detail.
 */
export function parseBody<T>(schema: z.ZodType<T>, body: unknown): ParsedBody<T> {
  const result = schema.safeParse(body);
  if (result.success) return { ok: true, data: result.data };
  const first = result.error.issues[0];
  const where = first.path.length ? `${first.path.join(".")}: ` : "";
  return { ok: false, error: `${where}${first.message}`, issues: result.error.issues };
}

/** Read and validate a request's JSON body; a non-JSON body is a 400 too. */
export async function readBody<T>(req: Request, schema: z.ZodType<T>): Promise<ParsedBody<T>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return { ok: false, error: "Body must be valid JSON", issues: [] };
  }
  return parseBody(schema, body);
}
