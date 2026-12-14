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

const bodies = {
  prediction: {
    title: "Will it rain?",
    category: "GENERAL",
    options: ["Yes", "No"],
    durationDays: 3,
    rewardPool: 0,
  },
  poll: {
    title: "Best colour?",
    category: "GENERAL",
    options: ["Red", "Blue"],
    durationDays: 3,
    weighted: false,
  },
  challenge: {
    title: "Quiz",
    category: "GENERAL",
    difficulty: "EASY",
    questions: [
      { text: "1+1?", options: ["1", "2"], correctAnswer: "2", timeSeconds: 10 },
    ],
    rewardPool: 0,
    durationDays: 3,
  },
};

const routes = [
  ["predictions", createPrediction, bodies.prediction],
  ["polls", createPoll, bodies.poll],
  ["challenges", createChallenge, bodies.challenge],
] as const;

function post(path: string, body: unknown) {
  return new NextRequest(`http://localhost/api/${path}`, {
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

describe.each(routes)("POST /api/%s", (path, handler, body) => {
  it("returns 401 and writes nothing without a session", async () => {
    getSessionUser.mockResolvedValue(null);
    const res = await handler(post(path, { ...body, creatorId: "victim" }));
    expect(res.status).toBe(401);
    expect(create).not.toHaveBeenCalled();
  });

  it("uses the session user as creator and ignores creatorId in the body", async () => {
    getSessionUser.mockResolvedValue({
      id: "user_me",
      piUserId: "pi_me",
      username: "me",
    });
    const res = await handler(post(path, { ...body, creatorId: "victim" }));
    expect(res.status).toBe(200);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0].data.creatorId).toBe("user_me");
  });
});
