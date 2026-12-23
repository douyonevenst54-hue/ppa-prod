import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { readBody, CreateChallengeSchema } from "@/lib/content-schemas";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const category = searchParams.get("category") || "ALL";

    const challenges = await prisma.content.findMany({
      where: {
        type: "challenge",
        status: "ACTIVE",
        endsAt: { gt: new Date() },
        // Demo rows from src/lib/seed.ts, all created with id "seed_chal_…".
        // Their questions are fixed and their endsAt is far enough out that
        // they never expire, so they sat at the top of the Play tab showing
        // the same five questions for months while the daily rotation — the
        // thing the tab is for — changed behind a card.
        //
        // Hidden rather than deleted: they are still a usable demo, and
        // deleting content a player might have answered would orphan results.
        // scripts/retire-seed-challenges.ts can close them properly.
        id: { not: { startsWith: "seed_chal_" } },
        ...(category !== "ALL" && { category: category as never }),
      },
      include: {
        questions: true,
        creator: { select: { username: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ challenges });
  } catch (error) {
    console.error("Challenges fetch error:", error);
    return NextResponse.json(
      { error: "Failed to fetch challenges" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  // The creator is whoever is signed in. creatorId used to come from the
  // body, so anyone could publish as any user; a body creatorId is now ignored.
  const session = await getSessionUser(req);
  if (!session) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }
  const creatorId = session.id;

  // A bad body is a 400 with a readable message, not a 500 from Prisma.
  const parsed = await readBody(req, CreateChallengeSchema);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error, issues: parsed.issues }, { status: 400 });
  }

  try {
    const { title, category, difficulty, questions, rewardPool, durationDays } =
      parsed.data;

    const endsAt = new Date();
    endsAt.setDate(endsAt.getDate() + durationDays);

    const challenge = await prisma.content.create({
      data: {
        creatorId,
        title,
        category,
        type: "challenge",
        status: "ACTIVE",
        rewardPool,
        endsAt,
        questions: {
          create: questions.map((q) => ({
            text: q.text,
            options: q.options,
            correctAnswer: q.correctAnswer,
            category,
            difficulty,
            qualityScore: 7,
          })),
        },
      },
      include: { questions: true },
    });

    return NextResponse.json({ challenge });
  } catch (error) {
    console.error("Challenge create error:", error);
    return NextResponse.json(
      { error: "Failed to create challenge" },
      { status: 500 }
    );
  }
}