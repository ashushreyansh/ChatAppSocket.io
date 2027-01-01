import express, { Router } from "express";
import { readToken } from "./auth.js";
import { findRoom, post, recipients } from "./chat.js";
import { db } from "./db.js";

function signedIn(req, res, next) {
  req.user = readToken(req.cookies.token);
  if (!req.user) return res.status(401).json({ error: "Please sign in." });
  next();
}

export function files(io) {
  const router = Router();
  const body = express.raw({ type: "application/octet-stream", limit: "5mb" });

  router.post("/files", signedIn, body, async (req, res) => {
    try {
      const room = await findRoom(req.query.target, req.user.id);
      const name = String(req.query.name ?? "").slice(0, 200);
      if (!room) return res.status(403).json({ error: "You can't post here." });
      if (!name || !Buffer.isBuffer(req.body) || !req.body.length) {
        return res.status(400).json({ error: "Choose a file that isn't empty." });
      }
      const { rows } = await db.query("INSERT INTO files (name, data) VALUES ($1, $2) RETURNING id", [name, req.body]);
      await post(io, room, req.user, name, rows[0].id);
      res.json({ ok: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Upload failed. Try again." });
    }
  });

  router.get("/files/:id", signedIn, async (req, res) => {
    try {
      const { rows } = await db.query(
        `SELECT f.name, f.data, m.room FROM files f JOIN messages m ON m.file_id = f.id
         WHERE f.id = $1`,
        [Number(req.params.id) || 0],
      );
      const file = rows[0];
      if (!file || !(await recipients(file.room)).includes(req.user.id)) {
        return res.status(404).json({ error: "File not found." });
      }
      res.attachment(file.name);
      res.set({ "Content-Type": "application/octet-stream", "X-Content-Type-Options": "nosniff" });
      res.send(file.data);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Download failed. Try again." });
    }
  });

  return router;
}
