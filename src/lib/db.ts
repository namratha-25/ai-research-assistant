import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

const dataDir = path.join(process.cwd(), "data");
const dbPath = path.join(dataDir, "research-assistant.db");

declare global {
  var __researchDb: Database.Database | undefined;
}

function initializeDb(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS papers (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      filename TEXT NOT NULL,
      abstract TEXT NOT NULL,
      summary TEXT NOT NULL,
      key_findings TEXT NOT NULL,
      notable_quotes TEXT NOT NULL,
      text_content TEXT NOT NULL,
      uploaded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chunks (
      id TEXT PRIMARY KEY,
      paper_id TEXT NOT NULL,
      content TEXT NOT NULL,
      embedding TEXT,
      keywords TEXT NOT NULL,
      chunk_index INTEGER NOT NULL,
      FOREIGN KEY (paper_id) REFERENCES papers(id) ON DELETE CASCADE
    );
  `);
}

export function getDb() {
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  if (!global.__researchDb) {
    const db = new Database(dbPath);
    db.pragma("journal_mode = WAL");
    initializeDb(db);
    global.__researchDb = db;
  }

  return global.__researchDb;
}
