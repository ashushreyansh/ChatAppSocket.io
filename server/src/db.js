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
    CREATE TABLE IF NOT EXISTS teams (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      invite_code TEXT UNIQUE NOT NULL
    );
    CREATE TABLE IF NOT EXISTS members (
      team_id INTEGER NOT NULL REFERENCES teams(id),
      user_id INTEGER NOT NULL REFERENCES users(id),
      PRIMARY KEY (team_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS channels (
      id SERIAL PRIMARY KEY,
      team_id INTEGER NOT NULL REFERENCES teams(id),
      name TEXT NOT NULL,
      UNIQUE (team_id, name)
    );
    CREATE TABLE IF NOT EXISTS files (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      data BYTEA NOT NULL
    );
    ALTER TABLE messages ADD COLUMN IF NOT EXISTS file_id INTEGER REFERENCES files(id);
  `);
}