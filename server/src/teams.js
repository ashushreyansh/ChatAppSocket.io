import { randomBytes } from "node:crypto";
import { Router } from "express";
import { readToken } from "./auth.js";
import { db } from "./db.js";

export const teams = Router();

const route = (fn) => async (req, res) => {
  const user = readToken(req.cookies.token);
  if (!user) return res.status(401).json({ error: "Please sign in." });
  try {
    await fn(req, res, user);
  } catch (err) {
    if (err.code === "23505") return res.status(409).json({ error: "That name is taken." });
    console.error(err);
    res.status(500).json({ error: "Something went wrong. Try again." });
  }
};

const clean = (value) => String(value ?? "").trim().slice(0, 40);

teams.get("/teams", route(async (req, res, user) => {
  const { rows } = await db.query(
    `SELECT t.id, t.name, t.invite_code AS "inviteCode",
            json_agg(json_build_object('id', c.id, 'name', c.name) ORDER BY c.id) AS channels
     FROM teams t
     JOIN members m ON m.team_id = t.id AND m.user_id = $1
     JOIN channels c ON c.team_id = t.id
     GROUP BY t.id ORDER BY t.id`,
    [user.id],
  );
  res.json({ teams: rows });
}));

teams.get("/people", route(async (req, res, user) => {
  const { rows } = await db.query(
    `SELECT DISTINCT u.id, u.name
     FROM members mine
     JOIN members other ON other.team_id = mine.team_id
     JOIN users u ON u.id = other.user_id
     WHERE mine.user_id = $1 AND u.id <> $1
     ORDER BY u.name`,
    [user.id],
  );
  res.json({ people: rows });
}));

teams.post("/teams", route(async (req, res, user) => {
  const name = clean(req.body.name);
  if (!name) return res.status(400).json({ error: "Enter a team name." });
  await db.query(
    `WITH t AS (INSERT INTO teams (name, invite_code) VALUES ($1, $2) RETURNING id),
          m AS (INSERT INTO members (team_id, user_id) SELECT id, $3 FROM t)
     INSERT INTO channels (team_id, name) SELECT id, 'general' FROM t`,
    [name, randomBytes(6).toString("hex"), user.id],
  );
  res.json({ ok: true });
}));

teams.post("/teams/join", route(async (req, res, user) => {
  const found = await db.query("SELECT id FROM teams WHERE invite_code = $1", [clean(req.body.name).toLowerCase()]);
  if (!found.rows[0]) return res.status(404).json({ error: "Invite code not found." });
  await db.query(
    "INSERT INTO members (team_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
    [found.rows[0].id, user.id],
  );
  res.json({ ok: true });
}));

teams.post("/teams/:id/channels", route(async (req, res, user) => {
  const name = clean(req.body.name).toLowerCase();
  if (!name) return res.status(400).json({ error: "Enter a channel name." });
  const { rowCount } = await db.query(
    `INSERT INTO channels (team_id, name)
     SELECT team_id, $1 FROM members WHERE team_id = $2 AND user_id = $3`,
    [name, Number(req.params.id) || 0, user.id],
  );
  if (!rowCount) return res.status(403).json({ error: "You are not in this team." });
  res.json({ ok: true });
}));
