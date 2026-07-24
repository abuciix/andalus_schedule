# Andalus Architecture — Project Schedule Tracker (Next.js)

This is the real, database-backed version of the schedule tracker prototype
built earlier in Claude. It fixes the three things the browser-only version
couldn't do:

1. **Real persistence** — a Postgres/SQLite database, not browser storage.
2. **Real locking** — the edit passcode is checked *on the server*, not in
   the browser, so it can't be bypassed with dev tools.
3. **Real separate project links** — `/project/BOLE-2026`,
   `/project/ANOTHER-CLIENT`, etc. are genuinely different pages backed by
   genuinely different database rows.

## What's here vs. what still needs porting

This scaffold has the hard, risky part done — the schema, the API routes,
the server-side auth, and the scheduling engine (identical logic to the
browser prototype). The visual design here is intentionally plain.

The Claude artifact (`schedule-tracker.jsx` from our earlier conversation)
has the fuller visual design: the blueprint color theme, your real logo, the
drafting-style icons, the A4/A3 print dialog, and more letterhead fields. All
of that is portable — it's the same React + inline-style approach used here,
just more filled out. **The recommended next step is opening this project in
Claude Code and asking it to port the visual layer from that artifact file
into this real app**, now that the underlying plumbing is solid and tested.

## Setup (run these in order)

```bash
# 1. Install dependencies
npm install

# 2. Copy the environment template and fill it in
cp .env.example .env
# (on Windows PowerShell: copy .env.example .env)

# 3. Create the local database and tables
npx prisma migrate dev --name init

# 4. Start the dev server
npm run dev
```

Then open http://localhost:3000 — you'll land on the "enter a project code"
screen, same as the prototype.

## How the locking actually works now

- Creating a project with a passcode stores a **bcrypt hash** of it in the
  database — never the plain passcode.
- Unlocking calls `POST /api/projects/[id]/unlock`, which checks the
  passcode server-side and, if correct, sets an **httpOnly, signed cookie**.
  JavaScript in the browser can't read or forge this cookie.
- Every save (`PUT /api/projects/[id]`) re-verifies that cookie **on the
  server** before writing anything. A guest tampering with the page's state
  in dev tools cannot get a write to succeed — the server rejects it with a
  403 regardless of what the client claims.

This is meaningfully more secure than the artifact version, where the
passcode check happened entirely in the browser.

## Deploying for real

This is already wired up for production:

- `prisma/schema.prisma` uses `provider = "postgresql"`.
- The `build` script runs `prisma migrate deploy` before `next build`, so
  pushing a new migration file applies it automatically on the next deploy.

To deploy: import this repo into Vercel and set three environment
variables in the project settings:
- `DATABASE_URL` — a Postgres connection string (e.g. from
  [neon.tech](https://neon.tech) or [supabase.com](https://supabase.com))
- `SESSION_SECRET` — a long random string (`openssl rand -hex 32`)
- `MASTER_PASSCODE` — the passcode your team uses to create new projects

## Project structure

```
app/
  page.jsx                        landing screen (enter/create a project)
  project/[id]/page.jsx           the actual schedule tracker UI
  api/projects/route.js           POST — create a new project
  api/projects/[id]/route.js      GET (load) / PUT (save, requires edit session)
  api/projects/[id]/unlock/route.js   POST passcode → sets edit session cookie
  api/projects/[id]/lock/route.js     POST → clears edit session cookie
lib/
  scheduleEngine.js               pure scheduling logic (same as the prototype)
  prisma.js                       database client
  session.js                      signed-cookie helpers (no extra dependency)
prisma/
  schema.prisma                   the Project table definition
```
