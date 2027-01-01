import "dotenv/config";
import cookieParser from "cookie-parser";
import express from "express";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { Server } from "socket.io";
import { auth } from "./auth.js";
import { calls } from "./calls.js";
import { chat } from "./chat.js";
import { initDb } from "./db.js";
import { files } from "./files.js";
import { teams } from "./teams.js";

if (!process.env.JWT_SECRET || !process.env.DATABASE_URL) {
  throw new Error("Set JWT_SECRET and DATABASE_URL");
}

const app = express();
app.set("trust proxy", 1); // Render sits in front of the app.
app.use(express.json({ limit: "20kb" }));
app.use(cookieParser());

const server = createServer(app);
const origin = process.env.CLIENT_ORIGIN ?? process.env.RENDER_EXTERNAL_URL ?? "http://localhost:5173";
const io = new Server(server, {
  // Polling requests from the same site send no Origin header.
  allowRequest: (req, done) => done(null, !req.headers.origin || req.headers.origin === origin),
});
chat(io);
calls(io);

app.use("/api", auth);
app.use("/api", teams);
app.use("/api", files(io));

// The built React app (created by "npm run build").
app.use(express.static(fileURLToPath(new URL("../../client/dist", import.meta.url))));

await initDb();
const port = Number(process.env.PORT ?? 5000);
server.listen(port, () => console.log(`Server running on port ${port}`));