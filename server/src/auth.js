import bcrypt from "bcryptjs";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { OAuth2Client } from "google-auth-library";
import jwt from "jsonwebtoken";
import { db } from "./db.js";

const secret = process.env.JWT_SECRET;
const googleId = process.env.GOOGLE_CLIENT_ID ?? "";
const google = new OAuth2Client(googleId);

export function readToken(token) {
  try {
    const { id, name, email } = jwt.verify(token ?? "", secret);
    return { id, name, email };
  } catch {
    return null;
  }
}

function signIn(res, { id, name, email }) {
  const token = jwt.sign({ id, name, email }, secret, { expiresIn: "7d" });
  res.cookie("token", token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
  res.json({ user: { id, name, email } });
}

const safe = (fn) => (req, res) =>
  fn(req, res).catch((err) => {
    if (err.code === "23505") return res.status(409).json({ error: "That email is already registered." });
    console.error(err);
    res.status(500).json({ error: "Something went wrong. Try again." });
  });

export const auth = Router();
const limit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30 });

auth.get("/config", (_req, res) => {
  res.json({ googleClientId: googleId });
});

auth.get("/me", (req, res) => {
  res.json({ user: readToken(req.cookies.token) });
});

auth.post("/register", limit, safe(async (req, res) => {
  const name = String(req.body.name ?? "").trim();
  const email = String(req.body.email ?? "").trim().toLowerCase();
  const password = String(req.body.password ?? "");
  if (!name || name.length > 40 || !email.includes("@") || password.length < 8) {
    return res.status(400).json({ error: "Enter a name, a valid email and a password of 8+ characters." });
  }
  const hash = await bcrypt.hash(password, 12);
  const { rows } = await db.query(
    "INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email",
    [email, name, hash],
  );
  signIn(res, rows[0]);
}));

auth.post("/login", limit, safe(async (req, res) => {
  const email = String(req.body.email ?? "").trim().toLowerCase();
  const { rows } = await db.query("SELECT * FROM users WHERE email = $1", [email]);
  const user = rows[0];
  const ok = user?.password_hash && (await bcrypt.compare(String(req.body.password ?? ""), user.password_hash));
  if (!ok) return res.status(401).json({ error: "Wrong email or password." });
  signIn(res, user);
}));

auth.post("/google", limit, safe(async (req, res) => {
  const ticket = await google
    .verifyIdToken({ idToken: String(req.body.credential ?? ""), audience: googleId })
    .catch(() => null);
  const p = ticket?.getPayload();
  if (!p?.email || !p.email_verified) return res.status(401).json({ error: "Google sign-in failed." });

  const found = await db.query("SELECT id, name, email FROM users WHERE google_id = $1", [p.sub]);
  if (found.rows[0]) return signIn(res, found.rows[0]);

  // An existing password account is not linked automatically, to prevent account takeover.
  const { rows } = await db.query(
    "INSERT INTO users (email, name, google_id) VALUES ($1, $2, $3) RETURNING id, name, email",
    [p.email.toLowerCase(), (p.name ?? p.email).slice(0, 40), p.sub],
  );
  signIn(res, rows[0]);
}));

auth.post("/logout", (_req, res) => {
  res.clearCookie("token").json({ ok: true });
});
