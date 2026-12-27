import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { readBody, CreatePredictionSchema } from "@/lib/content-schemas";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const category = searchParams.get("category") || "ALL";
    const sort = searchParams.get("sort") || "newest";

    const predictions = await prisma.content.findMany({
      where: {
        type: "prediction",
        status: "ACTIVE",
        endsAt: { gt: new Date() },
        ...(category !== "ALL" && { category: category as never }),
        ...(search && {
          title: { contains: search, mode: "insensitive" as never },
        }),
      },
      include: {
        creator: { select: { username: true } },
        _count: { select: { predictions: true } },
      },
      orderBy:
        sort === "popular"
          ? { participantCount: "desc" }
          : sort === "ending"
          ? { endsAt: "asc" }
          : { createdAt: "desc" },
    });

    return NextResponse.json({ predictions });
  } catch (error) {
    console.error("Predictions fetch error:", error);
    return NextResponse.json(
      { error: "Failed to fetch predictions" },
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
  const parsed = await readBody(req, CreatePredictionSchema);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error, issues: parsed.issues }, { status: 400 });
  }

  try {
    // options is validated (two to six distinct answers) but not stored:
    // predictions are Yes/No and Content has no options column.
    const { title, category, durationDays, rewardPool } = parsed.data;

    const endsAt = new Date();
    endsAt.setDate(endsAt.getDate() + durationDays);

    const prediction = await prisma.content.create({
      data: {
        creatorId,
        title,
        category,
        type: "prediction",
        status: "ACTIVE",
        rewardPool,
        endsAt,
      },
    });

    return NextResponse.json({ prediction });
  } catch (error) {
    console.error("Prediction create error:", error);
    return NextResponse.json(
      { error: "Failed to create prediction" },
      { status: 500 }
    );
  }
}