import { NextResponse } from "next/server";
import { cookies } from "next/headers";

export async function POST(request, { params }) {
  const { id } = params;
  cookies().set(`edit_${id}`, "", { maxAge: 0, path: "/" });
  return NextResponse.json({ ok: true });
}
