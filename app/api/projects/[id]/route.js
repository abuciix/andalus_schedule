import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { verifyEditSession } from "@/lib/session";

function cookieName(id) {
  return `edit_${id}`;
}

export async function GET(request, { params }) {
  const { id } = params;
  const project = await prisma.project.findUnique({ where: { id } });

  if (!project) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const hasPasscode = !!project.passcodeHash;
  const token = cookies().get(cookieName(id))?.value;
  const isEditor = !hasPasscode || verifyEditSession(token, id);

  return NextResponse.json({
    id: project.id,
    tasks: JSON.parse(project.tasksJson),
    kickoff: project.kickoff,
    info: JSON.parse(project.infoJson),
    hasPasscode,
    isEditor,
    updatedAt: project.updatedAt,
  });
}

export async function PUT(request, { params }) {
  const { id } = params;
  const project = await prisma.project.findUnique({ where: { id } });
  if (!project) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  // Server-side enforcement — this is the check that actually matters.
  // A guest cannot write even if they tamper with the client-side UI,
  // because this cookie is httpOnly and signed with a server-only secret.
  const hasPasscode = !!project.passcodeHash;
  const token = cookies().get(cookieName(id))?.value;
  const isEditor = !hasPasscode || verifyEditSession(token, id);
  if (!isEditor) {
    return NextResponse.json({ error: "locked" }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  if (!body || !Array.isArray(body.tasks) || typeof body.kickoff !== "string" || typeof body.info !== "object") {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  const updated = await prisma.project.update({
    where: { id },
    data: {
      tasksJson: JSON.stringify(body.tasks),
      kickoff: body.kickoff,
      infoJson: JSON.stringify(body.info),
    },
  });

  return NextResponse.json({ ok: true, updatedAt: updated.updatedAt });
}
