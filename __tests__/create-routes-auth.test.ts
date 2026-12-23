import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { getSessionUser, create } = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  create: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getSessionUser }));
vi.mock("@/lib/prisma", () => ({ prisma: { content: { create } } }));

import { POST as createPrediction } from "@/app/api/predictions/route";
import { POST as createPoll } from "@/app/api/polls/route";
import { POST as createChallenge } from "@/app/api/challenges/route";

const SESSION = { id: "user_me", piUserId: "pi_me", username: "me" };

const routes = [
  {
    name: "POST /api/predictions",
    handler: createPrediction,
    url: "http://localhost/api/predictions",
    body: { title: "Will it rain?", category: "GENERAL", options: ["Yes", "No"], durationDays: 3, rewardPool: 0 },
  },
  {
    name: "POST /api/polls",
    handler: createPoll,
    url: "http://localhost/api/polls",
    body: { title: "Best fruit?", category: "GENERAL", options: ["Apple", "Pear"], durationDays: 3 },
  },
  {
    name: "POST /api/challenges",
    handler: createChallenge,
    url: "http://localhost/api/challenges",
    body: {
      title: "Quiz",
      category: "GENERAL",
      difficulty: "EASY",
      durationDays: 7,
      rewardPool: 0,
      questions: [{ text: "1+1?", options: ["2", "3"], correctAnswer: "2", timeSeconds: 15 }],
    },
  },
];

function post(url: string, body: unknown) {
  return new NextRequest(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  getSessionUser.mockReset();
  create.mockReset();
  create.mockResolvedValue({ id: "content_1" });
});

describe.each(routes)("$name", ({ handler, url, body }) => {
  it("returns 401 and writes nothing without a session", async () => {
    getSessionUser.mockResolvedValue(null);
    const res = await handler(post(url, { ...body, creatorId: "someone_else" }));
    expect(res.status).toBe(401);
    expect(create).not.toHaveBeenCalled();
  });

  it("creates as the session user, ignoring a creatorId in the body", async () => {
    getSessionUser.mockResolvedValue(SESSION);
    const res = await handler(post(url, { ...body, creatorId: "someone_else" }));
    expect(res.status).toBe(200);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0].data.creatorId).toBe("user_me");
  });

  it("creates as the session user when the body has no creatorId", async () => {
    getSessionUser.mockResolvedValue(SESSION);
    const res = await handler(post(url, body));
    expect(res.status).toBe(200);
    expect(create.mock.calls[0][0].data.creatorId).toBe("user_me");
  });
});
