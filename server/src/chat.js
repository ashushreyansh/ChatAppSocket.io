import { parse } from "cookie";
import { readToken } from "./auth.js";
import { db } from "./db.js";

// Returns the room for a channel ("12") or a direct message ("dm:7"), or null if not allowed.
export async function findRoom(target, userId) {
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

// Everyone who can read this room.
export async function recipients(room) {
  if (room.startsWith("dm:")) return room.slice(3).split("-").map(Number);
  const { rows } = await db.query(
    `SELECT m.user_id FROM channels c JOIN members m ON m.team_id = c.team_id
     WHERE c.id = $1`,
    [room],
  );
  return rows.map((r) => r.user_id);
}

// Saves a message and sends it to everyone in the room.
export async function post(io, room, user, body, fileId = null) {
  const { rows } = await db.query(
    `INSERT INTO messages (room, user_id, body, file_id) VALUES ($1, $2, $3, $4)
     RETURNING id, room, body, user_id AS "userId", file_id AS "fileId", created_at AS "createdAt"`,
    [room, user.id, body, fileId],
  );
  const ids = await recipients(room);
  io.to(ids.map((id) => `user:${id}`)).emit("message", { ...rows[0], name: user.name });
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
    const map = new Map(sockets.map((s) => [s.data.user.id, s.data.user.name]));
    io.to(room).emit("online", { room, people: [...map].map(([id, name]) => ({ id, name })) });
  }

  io.on("connection", (socket) => {
    const { user } = socket.data;
    socket.join(`user:${user.id}`);
    let latest = 0;

    socket.on("join", async (target, done) => {
      if (typeof done !== "function") return;
      const request = ++latest;
      const previous = socket.data.room;
      socket.data.room = null;
      try {
        if (previous) {
          await socket.leave(previous);
          await sendOnline(previous);
        }
        const room = await findRoom(target, user.id);
        if (!room || request !== latest) return;
        socket.data.room = room;
        await socket.join(room);
        const { rows } = await db.query(
          `SELECT * FROM (
             SELECT m.id, m.room, m.body, m.user_id AS "userId", m.file_id AS "fileId",
                    u.name, m.created_at AS "createdAt"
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
        await post(io, room, user, text.trim().slice(0, 2000));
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