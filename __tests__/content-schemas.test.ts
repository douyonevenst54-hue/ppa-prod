import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import {
  CreatePredictionSchema,
  CreatePollSchema,
  CreateChallengeSchema,
  parseBody,
} from "@/lib/content-schemas";

const { getSessionUser, create } = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  create: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getSessionUser }));
vi.mock("@/lib/prisma", () => ({ prisma: { content: { create } } }));

import { POST as createPrediction } from "@/app/api/predictions/route";
import { POST as createPoll } from "@/app/api/polls/route";
import { POST as createChallenge } from "@/app/api/challenges/route";

const prediction = {
  title: "Will it rain?",
  category: "GENERAL",
  options: ["Yes", "No"],
  durationDays: 3,
  rewardPool: 25,
};

const poll = {
  title: "Best fruit?",
  category: "SPORTS",
  options: ["Apple", "Pear", "Mango"],
  durationDays: 14,
};

const question = { text: "1+1?", options: ["2", "3", "4"], correctAnswer: "2", timeSeconds: 15 };

// Exactly what src/app/creator/new/challenge/page.tsx sends.
const challenge = {
  title: "Quiz",
  category: "TECH",
  difficulty: "HARD",
  questions: [question],
  durationDays: 365,
  rewardPool: 0,
};

function without<T extends object>(obj: T, key: keyof T) {
  const copy: Partial<T> = { ...obj };
  delete copy[key];
  return copy;
}

const ok = (schema: Parameters<typeof parseBody>[0], body: unknown) => parseBody(schema, body).ok;

describe("CreatePredictionSchema", () => {
  it("accepts what the creator page sends", () => {
    expect(ok(CreatePredictionSchema, prediction)).toBe(true);
    for (const d of [1, 3, 7, 14]) expect(ok(CreatePredictionSchema, { ...prediction, durationDays: d })).toBe(true);
  });

  it("trims the title and defaults rewardPool to 0", () => {
    const noReward = without(prediction, "rewardPool");
    const r = CreatePredictionSchema.parse({ ...noReward, title: "  Rain?  " });
    expect(r.title).toBe("Rain?");
    expect(r.rewardPool).toBe(0);
  });

  it("strips a creatorId from the body", () => {
    const r = CreatePredictionSchema.parse({ ...prediction, creatorId: "someone_else" });
    expect(r).not.toHaveProperty("creatorId");
  });

  it.each([
    ["missing title", { title: undefined }],
    ["blank title", { title: "   " }],
    ["title over 120 chars", { title: "x".repeat(121) }],
    ["unknown category", { category: "CRYPTO" }],
    ["lower-case category", { category: "general" }],
    ["one option", { options: ["Yes"] }],
    ["empty options", { options: [] }],
    ["blank option", { options: ["Yes", " "] }],
    ["duplicate options", { options: ["Yes", "Yes"] }],
    ["seven options", { options: ["a", "b", "c", "d", "e", "f", "g"] }],
    ["durationDays 0", { durationDays: 0 }],
    ["durationDays 31", { durationDays: 31 }],
    ["fractional durationDays", { durationDays: 1.5 }],
    ["string durationDays", { durationDays: "3" }],
    ["missing durationDays", { durationDays: undefined }],
    ["negative rewardPool", { rewardPool: -1 }],
    ["fractional rewardPool", { rewardPool: 0.5 }],
    ["rewardPool past INT max", { rewardPool: 2_147_483_648 }],
    ["string rewardPool", { rewardPool: "10" }],
  ])("rejects %s", (_name, patch) => {
    expect(ok(CreatePredictionSchema, { ...prediction, ...patch })).toBe(false);
  });

  it("rejects a non-object body", () => {
    expect(ok(CreatePredictionSchema, null)).toBe(false);
    expect(ok(CreatePredictionSchema, [prediction])).toBe(false);
  });

  it("gives one readable error line naming the field", () => {
    const r = parseBody(CreatePredictionSchema, { ...prediction, durationDays: 31 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("durationDays: durationDays must be at most 30");
  });
});

describe("CreatePollSchema", () => {
  it("accepts what the creator page sends", () => {
    expect(ok(CreatePollSchema, poll)).toBe(true);
    expect(ok(CreatePollSchema, { ...poll, weighted: true })).toBe(true);
  });

  it.each([
    ["empty options", { options: [] }],
    ["missing options", { options: undefined }],
    ["non-string option", { options: ["a", 2] }],
    ["option over 60 chars", { options: ["a", "x".repeat(61)] }],
    ["durationDays 31", { durationDays: 31 }],
    ["durationDays 365", { durationDays: 365 }],
    ["non-boolean weighted", { weighted: "yes" }],
  ])("rejects %s", (_name, patch) => {
    expect(ok(CreatePollSchema, { ...poll, ...patch })).toBe(false);
  });
});

describe("CreateChallengeSchema", () => {
  it("accepts what the creator page sends, including durationDays 365", () => {
    expect(ok(CreateChallengeSchema, challenge)).toBe(true);
    expect(ok(CreateChallengeSchema, { ...challenge, durationDays: 1 })).toBe(true);
  });

  it("defaults difficulty to MEDIUM", () => {
    const rest = without(challenge, "difficulty");
    expect(CreateChallengeSchema.parse(rest).difficulty).toBe("MEDIUM");
  });

  it.each([
    ["unknown difficulty", { difficulty: "INSANE" }],
    ["empty questions", { questions: [] }],
    ["missing questions", { questions: undefined }],
    ["eleven questions", { questions: Array(11).fill(question) }],
    ["question with blank text", { questions: [{ ...question, text: "" }] }],
    ["question with one option", { questions: [{ ...question, options: ["2"], correctAnswer: "2" }] }],
    ["question with five options", { questions: [{ ...question, options: ["1", "2", "3", "4", "5"] }] }],
    ["correctAnswer not among options", { questions: [{ ...question, correctAnswer: "5" }] }],
    ["timeSeconds 0", { questions: [{ ...question, timeSeconds: 0 }] }],
    ["missing timeSeconds", { questions: [{ ...question, timeSeconds: undefined }] }],
    ["durationDays 366", { durationDays: 366 }],
    ["durationDays 0", { durationDays: 0 }],
    ["negative rewardPool", { rewardPool: -5 }],
  ])("rejects %s", (_name, patch) => {
    expect(ok(CreateChallengeSchema, { ...challenge, ...patch })).toBe(false);
  });

  it("points the error at the bad question field", () => {
    const r = parseBody(CreateChallengeSchema, { ...challenge, questions: [question, { ...question, correctAnswer: "9" }] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("questions.1.correctAnswer: correctAnswer must be one of the options");
  });
});

// ---------------------------------------------------------------------------
// Routes: a bad body is a 400 and nothing is written
// ---------------------------------------------------------------------------

function post(url: string, body: string) {
  return new NextRequest(url, { method: "POST", headers: { "Content-Type": "application/json" }, body });
}

const routes = [
  { name: "POST /api/predictions", handler: createPrediction, url: "http://localhost/api/predictions", good: prediction },
  { name: "POST /api/polls", handler: createPoll, url: "http://localhost/api/polls", good: poll },
  { name: "POST /api/challenges", handler: createChallenge, url: "http://localhost/api/challenges", good: challenge },
];

beforeEach(() => {
  getSessionUser.mockReset();
  getSessionUser.mockResolvedValue({ id: "user_me", piUserId: "pi_me", username: "me" });
  create.mockReset();
  create.mockResolvedValue({ id: "content_1" });
});

describe.each(routes)("$name validation", ({ handler, url, good }) => {
  it("returns 400 with a readable error for an invalid body", async () => {
    const res = await handler(post(url, JSON.stringify({ ...good, category: "NOPE" })));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("category: Unknown category");
    expect(Array.isArray(body.issues)).toBe(true);
    expect(create).not.toHaveBeenCalled();
  });

  it("returns 400 for a body that is not JSON", async () => {
    const res = await handler(post(url, "{not json"));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Body must be valid JSON");
    expect(create).not.toHaveBeenCalled();
  });

  it("returns 400 for durationDays out of range", async () => {
    const res = await handler(post(url, JSON.stringify({ ...good, durationDays: 1000 })));
    expect(res.status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it("creates with a valid body", async () => {
    const res = await handler(post(url, JSON.stringify(good)));
    expect(res.status).toBe(200);
    expect(create).toHaveBeenCalledTimes(1);
  });
});

describe("route data passed to Prisma", () => {
  it("prediction: trimmed title, rewardPool defaulted to 0, endsAt durationDays ahead", async () => {
    const noReward = without(prediction, "rewardPool");
    const before = Date.now();
    await createPrediction(post("http://localhost/api/predictions", JSON.stringify({ ...noReward, title: "  Rain?  ", durationDays: 7 })));
    const data = create.mock.calls[0][0].data;
    expect(data.title).toBe("Rain?");
    expect(data.rewardPool).toBe(0);
    const days = (data.endsAt.getTime() - before) / 86_400_000;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThan(7.1);
  });

  it("challenge: difficulty defaults to MEDIUM on every question", async () => {
    const rest = without(challenge, "difficulty");
    await createChallenge(post("http://localhost/api/challenges", JSON.stringify(rest)));
    const data = create.mock.calls[0][0].data;
    expect(data.questions.create[0].difficulty).toBe("MEDIUM");
    expect(data.rewardPool).toBe(0);
  });
});
