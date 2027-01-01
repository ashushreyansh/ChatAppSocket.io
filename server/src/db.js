import "dotenv/config";
import pg from "pg";

export const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });

// Neon closes idle connections when it sleeps; without this the server would crash.
db.on("error", (err) => console.error("Database connection lost:", err.message));

export async function initDb() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password_hash TEXT,
      google_id TEXT UNIQUE
    );
    CREATE TABLE IF NOT EXISTS messages (
      id SERIAL PRIMARY KEY,
      room TEXT NOT NULL,
      user_id INTEGER NOT NULL REFERENCES users(id),
      body TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS messages_room ON messages (room, id);
  `);
}
