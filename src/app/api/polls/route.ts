import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { readBody, CreatePollSchema } from "@/lib/content-schemas";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const category = searchParams.get("category") || "ALL";
    const sort = searchParams.get("sort") || "popular";

    const polls = await prisma.content.findMany({
      where: {
        type: "poll",
        status: "ACTIVE",
        endsAt: { gt: new Date() },
        ...(category !== "ALL" && { category: category as never }),
        ...(search && {
          title: { contains: search, mode: "insensitive" as never },
        }),
      },
      include: {
        pollOptions: true,
        creator: { select: { username: true } },
        _count: { select: { pollOptions: true } },
      },
      orderBy:
        sort === "newest"
          ? { createdAt: "desc" }
          : sort === "ending"
          ? { endsAt: "asc" }
          : { participantCount: "desc" },
    });

    return NextResponse.json({ polls });
  } catch (error) {
    console.error("Polls fetch error:", error);
    return NextResponse.json(
      { error: "Failed to fetch polls" },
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
  const parsed = await readBody(req, CreatePollSchema);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error, issues: parsed.issues }, { status: 400 });
  }

  try {
    const { title, category, options, durationDays } = parsed.data;

    const endsAt = new Date();
    endsAt.setDate(endsAt.getDate() + durationDays);

    const poll = await prisma.content.create({
      data: {
        creatorId,
        title,
        category,
        type: "poll",
        status: "ACTIVE",
        endsAt,
        pollOptions: {
          create: options.map((text) => ({ text })),
        },
      },
      include: { pollOptions: true },
    });

    return NextResponse.json({ poll });
  } catch (error) {
    console.error("Poll create error:", error);
    return NextResponse.json(
      { error: "Failed to create poll" },
      { status: 500 }
    );
  }
}