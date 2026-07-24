import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { slugify, defaultKickoff, INITIAL_TASKS, INITIAL_INFO } from "@/lib/scheduleEngine";

// Required to create ANY new project — this is what stops someone who just
// finds the app link from spinning up projects with it for free. It's
// checked here, server-side, so there's no client-side bypass. Set
// MASTER_PASSCODE in your .env file; this fallback is for local dev only.
const MASTER_PASSCODE = process.env.MASTER_PASSCODE || "andalus-team-2026";

export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const name = (body.name || "").trim();
  const exactId = (body.id || "").trim();
  const passcode = (body.passcode || "").trim();
  const masterPasscode = (body.masterPasscode || "").trim();

  if (masterPasscode !== MASTER_PASSCODE) {
    return NextResponse.json({ error: "That's not the team passcode." }, { status: 401 });
  }

  let candidate;
  let displayName;

  if (exactId) {
    // Creating a project under a specific link that was opened before it
    // existed yet (e.g. someone navigated straight to /project/some-code).
    if (!/^[A-Za-z0-9_-]{2,40}$/.test(exactId)) {
      return NextResponse.json({ error: "Invalid project code." }, { status: 400 });
    }
    if (await prisma.project.findUnique({ where: { id: exactId } })) {
      return NextResponse.json({ error: "That project code is already in use." }, { status: 409 });
    }
    candidate = exactId;
    displayName = name || exactId;
  } else {
    if (!name) {
      return NextResponse.json({ error: "Enter a project name." }, { status: 400 });
    }
    // Derive the URL/link code directly from the real project name, so the
    // two never drift apart. Append -2, -3... only if that slug collides.
    const base = slugify(name);
    candidate = base;
    let n = 2;
    // eslint-disable-next-line no-await-in-loop
    while (await prisma.project.findUnique({ where: { id: candidate } })) {
      candidate = `${base}-${n}`;
      n++;
    }
    displayName = name;
  }

  const passcodeHash = passcode ? await bcrypt.hash(passcode, 10) : null;

  const project = await prisma.project.create({
    data: {
      id: candidate,
      passcodeHash,
      tasksJson: JSON.stringify(INITIAL_TASKS),
      kickoff: defaultKickoff(),
      infoJson: JSON.stringify({ ...INITIAL_INFO, projectName: displayName }),
    },
  });

  return NextResponse.json({ id: project.id, hasPasscode: !!passcodeHash });
}
