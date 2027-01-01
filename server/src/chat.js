import { parse } from "cookie";
import { readToken } from "./auth.js";
import { db } from "./db.js";

// Returns the room for a channel ("12") or a direct message ("dm:7"), or null if not allowed.
async function findRoom(target, userId) {
  const match = /^(dm:)?(\d{1,9})$/.exec(String(target));
  if (!match) return null;
  const id = Number(match[2]);

  if (!match[1]) {
    const { rowCount } = await db.query(
      `SELECT 1 FROM channels c JOIN members m ON m.team_id = c.team_id
       WHERE c.id = $1 AND m.user_id = $2`,
      [id, userId],
    );
    return rowCount ? String(id) : null;
  }

  const { rowCount } = await db.query(
    `SELECT 1 FROM members a JOIN members b ON a.team_id = b.team_id
     WHERE a.user_id = $1 AND b.user_id = $2`,
    [userId, id],
  );
  if (!rowCount || id === userId) return null;
  return `dm:${Math.min(id, userId)}-${Math.max(id, userId)}`;
}

export function chat(io) {
  io.use((socket, next) => {
    const user = readToken(parse(socket.handshake.headers.cookie ?? "").token);
    if (!user) return next(new Error("Please sign in."));
    socket.data.user = user;
    next();
  });

  async function sendOnline(room) {
    const sockets = await io.in(room).fetchSockets();
    const people = new Map(sockets.map((s) => [s.data.user.id, s.data.user.name]));
    io.to(room).emit("online", [...people].map(([id, name]) => ({ id, name })));
  }

  io.on("connection", (socket) => {
    const { user } = socket.data;

    socket.on("join", async (target, done) => {
      if (typeof done !== "function") return;
      try {
        const room = await findRoom(target, user.id);
        if (!room) return;
        socket.data.room = room;
        await socket.join(room);
        const { rows } = await db.query(
          `SELECT * FROM (
             SELECT m.id, m.body, m.user_id AS "userId", u.name, m.created_at AS "createdAt"
             FROM messages m JOIN users u ON u.id = m.user_id
             WHERE m.room = $1 ORDER BY m.id DESC LIMIT 50
           ) recent ORDER BY id`,
          [room],
        );
        done(rows);
        await sendOnline(room);
      } catch (err) {
        console.error(err);
      }
    });

    socket.on("message", async (text, done) => {
      const room = socket.data.room;
      if (!room || typeof text !== "string" || !text.trim() || typeof done !== "function") return;
      try {
        const { rows } = await db.query(
          `INSERT INTO messages (room, user_id, body) VALUES ($1, $2, $3)
           RETURNING id, body, user_id AS "userId", created_at AS "createdAt"`,
          [room, user.id, text.trim().slice(0, 2000)],
        );
        io.to(room).emit("message", { ...rows[0], name: user.name });
        done();
      } catch (err) {
        console.error(err);
      }
    });

    socket.on("disconnect", () => {
      if (socket.data.room) sendOnline(socket.data.room).catch(console.error);
    });
  });
}
