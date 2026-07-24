import crypto from "crypto";

// Set SESSION_SECRET in your .env file for real deployments — this fallback
// is fine for local development only.
const SECRET = process.env.SESSION_SECRET || "dev-insecure-secret-change-me";
const THIRTY_DAYS_MS = 1000 * 60 * 60 * 24 * 30;

function base64url(input) {
  return Buffer.from(input).toString("base64url");
}

// Creates a signed token proving "this browser correctly entered the
// passcode for projectId". The token is opaque to the client and verified
// server-side on every write — unlike the old client-only check, this
// cannot be bypassed by editing the page in dev tools.
export function signEditSession(projectId) {
  const payload = JSON.stringify({ projectId, exp: Date.now() + THIRTY_DAYS_MS });
  const payloadB64 = base64url(payload);
  const signature = crypto.createHmac("sha256", SECRET).update(payloadB64).digest("base64url");
  return `${payloadB64}.${signature}`;
}

export function verifyEditSession(token, projectId) {
  if (!token || typeof token !== "string") return false;
  const [payloadB64, signature] = token.split(".");
  if (!payloadB64 || !signature) return false;

  const expectedSignature = crypto.createHmac("sha256", SECRET).update(payloadB64).digest("base64url");
  // Constant-time comparison to avoid timing attacks on the signature check.
  const a = Buffer.from(signature);
  const b = Buffer.from(expectedSignature);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

  try {
    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString());
    if (payload.projectId !== projectId) return false;
    if (typeof payload.exp !== "number" || payload.exp < Date.now()) return false;
    return true;
  } catch {
    return false;
  }
}
