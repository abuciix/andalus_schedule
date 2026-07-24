import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { signEditSession } from "@/lib/session";

export async function POST(request, { params }) {
  const { id } = params;
  const body = await request.json().catch(() => ({}));
  const passcode = (body.passcode || "").trim();

  const project = await prisma.project.findUnique({ where: { id } });
  if (!project) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  if (!project.passcodeHash) {
    return NextResponse.json({ ok: true }); // no lock on this project at all
  }

  const matches = await bcrypt.compare(passcode, project.passcodeHash);
  if (!matches) {
    return NextResponse.json({ error: "wrong_passcode" }, { status: 401 });
  }

  const token = signEditSession(id);
  cookies().set(`edit_${id}`, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 30, // 30 days
    path: "/",
  });

  return NextResponse.json({ ok: true });
}
