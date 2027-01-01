import "dotenv/config";
import cookieParser from "cookie-parser";
import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { auth } from "./auth.js";
import { calls } from "./calls.js";
import { chat } from "./chat.js";
import { initDb } from "./db.js";
import { files } from "./files.js";
import { teams } from "./teams.js";

if (!process.env.JWT_SECRET || !process.env.DATABASE_URL) {
  throw new Error("Set JWT_SECRET and DATABASE_URL in server/.env");
}

const app = express();
app.use(express.json({ limit: "20kb" }));
app.use(cookieParser());

const server = createServer(app);
const origin = process.env.CLIENT_ORIGIN ?? "http://localhost:5173";
const io = new Server(server, {
  allowRequest: (req, done) => done(null, req.headers.origin === origin),
});
chat(io);
calls(io);

app.use("/api", auth);
app.use("/api", teams);
app.use("/api", files(io));

await initDb();
const port = Number(process.env.PORT ?? 5000);
server.listen(port, () => console.log(`Server on http://localhost:${port}`));