import { parse } from "cookie";
import { readToken } from "./auth.js";
import { db } from "./db.js";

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

    socket.on("join", async (room, done) => {
      if (typeof room !== "string" || !room.trim() || typeof done !== "function") return;
      try {
        const name = room.trim().toLowerCase().slice(0, 40);
        socket.data.room = name;
        await socket.join(name);
        const { rows } = await db.query(
          `SELECT * FROM (
             SELECT m.id, m.body, m.user_id AS "userId", u.name, m.created_at AS "createdAt"
             FROM messages m JOIN users u ON u.id = m.user_id
             WHERE m.room = $1 ORDER BY m.id DESC LIMIT 50
           ) recent ORDER BY id`,
          [name],
        );
        done(rows);
        await sendOnline(name);
      } catch (err) {
        console.error(err);
      }
    });

    socket.on("message", async (text, done) => {
      const room = socket.data.room;
      if (!room || typeof text !== "string" || !text.trim() || typeof done !== "function") return;
      try {
        const body = text.trim().slice(0, 2000);
        const { rows } = await db.query(
          `INSERT INTO messages (room, user_id, body) VALUES ($1, $2, $3)
           RETURNING id, body, user_id AS "userId", created_at AS "createdAt"`,
          [room, user.id, body],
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
