import { openai } from "@ai-sdk/openai";
import { embed, generateText } from "ai";
import { PDFParse } from "pdf-parse";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/db";

export type PaperRecord = {
  id: string;
  title: string;
  filename: string;
  abstract: string;
  summary: string;
  keyFindings: string[];
  notableQuotes: string[];
  uploadedAt: string;
};

export type PaperDetail = PaperRecord & {
  textContent: string;
};

type StoredChunk = {
  id: string;
  content: string;
  embedding: string | null;
  keywords: string;
  chunk_index: number;
};

const uploadDir = path.join(process.cwd(), "uploads");
const EMBEDDING_MODEL = "text-embedding-3-small";
const CHAT_MODEL = "gpt-4o-mini";

export async function getAllPapers(): Promise<PaperRecord[]> {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, title, filename, abstract, summary, key_findings, notable_quotes, uploaded_at
       FROM papers
       ORDER BY uploaded_at DESC`,
    )
    .all() as Array<{
      id: string;
      title: string;
      filename: string;
      abstract: string;
      summary: string;
      key_findings: string;
      notable_quotes: string;
      uploaded_at: string;
    }>;

  return rows.map(mapPaperRow);
}

export async function getPaperById(id: string): Promise<PaperDetail | null> {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, title, filename, abstract, summary, key_findings, notable_quotes, text_content, uploaded_at
       FROM papers
       WHERE id = ?`,
    )
    .get(id) as
    | {
        id: string;
        title: string;
        filename: string;
        abstract: string;
        summary: string;
        key_findings: string;
        notable_quotes: string;
        text_content: string;
        uploaded_at: string;
      }
    | undefined;

  if (!row) {
    return null;
  }

  return {
    ...mapPaperRow(row),
    textContent: row.text_content,
  };
}

export async function ingestPaper(file: File) {
  const buffer = Buffer.from(await file.arrayBuffer());

  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }

  const safeName = `${Date.now()}-${file.name.replace(/\s+/g, "-")}`;
  fs.writeFileSync(path.join(uploadDir, safeName), buffer);

  const parser = new PDFParse({ data: buffer });
  const textResult = await parser.getText();
  const infoResult = await parser.getInfo();
  await parser.destroy();

  const normalizedText = normalizeWhitespace(textResult.text);

  if (!normalizedText) {
    throw new Error("No readable text found in the uploaded PDF.");
  }

  const title = deriveTitle(infoResult.info?.Title, file.name, normalizedText);
  const chunks = chunkText(normalizedText, 1100, 180);
  const enrichedChunks = await Promise.all(
    chunks.map(async (content, index) => ({
      id: randomUUID(),
      content,
      chunkIndex: index,
      keywords: extractKeywords(content),
      embedding: await createEmbedding(content),
    })),
  );

  const summary = await createPaperSummary(title, normalizedText);
  const paperId = randomUUID();
  const db = getDb();

  db.prepare(
    `INSERT INTO papers (
      id, title, filename, abstract, summary, key_findings, notable_quotes, text_content, uploaded_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    paperId,
    title,
    file.name,
    summary.abstract,
    summary.summary,
    JSON.stringify(summary.keyFindings),
    JSON.stringify(summary.notableQuotes),
    normalizedText,
    new Date().toISOString(),
  );

  const insertChunk = db.prepare(
    `INSERT INTO chunks (id, paper_id, content, embedding, keywords, chunk_index)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );

  const insertMany = db.transaction(() => {
    for (const chunk of enrichedChunks) {
      insertChunk.run(
        chunk.id,
        paperId,
        chunk.content,
        chunk.embedding ? JSON.stringify(chunk.embedding) : null,
        JSON.stringify(chunk.keywords),
        chunk.chunkIndex,
      );
    }
  });

  insertMany();

  return getPaperById(paperId);
}

export async function answerQuestion(paperId: string, question: string) {
  const paper = await getPaperById(paperId);

  if (!paper) {
    throw new Error("Paper not found.");
  }

  const relevantChunks = await retrieveRelevantChunks(paperId, question);
  const context = relevantChunks.map((chunk, index) => `Source ${index + 1}: ${chunk.content}`).join("\n\n");

  if (process.env.OPENAI_API_KEY) {
    try {
      const { text } = await generateText({
        model: openai(CHAT_MODEL),
        system: `You are an AI research assistant helping a student understand an academic paper.
Use only the supplied paper context. If the answer is not fully supported, say what is uncertain.
Always respond with:
1. A direct answer
2. Why it matters
3. Evidence from the paper`,
        prompt: `Paper title: ${paper.title}

Paper abstract:
${paper.abstract}

Paper summary:
${paper.summary}

Retrieved context:
${context}

Student question:
${question}`,
      });

      return {
        answer: text,
        citations: relevantChunks.map((chunk) => chunk.content.slice(0, 220)),
      };
    } catch {
      // Fall back to local answers when the API key is missing, invalid, or rate-limited.
    }
  }

  return {
    answer: buildFallbackAnswer(paper, question, relevantChunks),
    citations: relevantChunks.map((chunk) => chunk.content.slice(0, 220)),
  };
}

async function retrieveRelevantChunks(paperId: string, question: string) {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, content, embedding, keywords, chunk_index
       FROM chunks
       WHERE paper_id = ?
       ORDER BY chunk_index ASC`,
    )
    .all(paperId) as StoredChunk[];

  const queryEmbedding = await createEmbedding(question);
  const queryTerms = tokenize(question);

  return rows
    .map((row) => {
      const embedding = row.embedding ? (JSON.parse(row.embedding) as number[]) : null;
      const keywords = JSON.parse(row.keywords) as string[];
      const lexicalScore = keywordOverlap(queryTerms, keywords, row.content);
      const semanticScore = queryEmbedding && embedding ? cosineSimilarity(queryEmbedding, embedding) : 0;

      return {
        ...row,
        score: semanticScore * 0.75 + lexicalScore * 0.25,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);
}

async function createEmbedding(text: string) {
  if (!process.env.OPENAI_API_KEY) {
    return null;
  }

  try {
    const { embedding } = await embed({
      model: openai.embedding(EMBEDDING_MODEL),
      value: text.slice(0, 6000),
    });

    return embedding;
  } catch {
    return null;
  }
}

async function createPaperSummary(title: string, text: string) {
  if (process.env.OPENAI_API_KEY) {
    try {
      const { text: raw } = await generateText({
        model: openai(CHAT_MODEL),
        system: `You summarize academic papers for students.
Return JSON with keys: abstract, summary, keyFindings, notableQuotes.
The summary should be concise and readable.
keyFindings and notableQuotes must be arrays of 3 short strings each.`,
        prompt: `Title: ${title}

Paper text:
${text.slice(0, 15000)}`,
      });

      const parsed = JSON.parse(extractJson(raw)) as {
        abstract: string;
        summary: string;
        keyFindings: string[];
        notableQuotes: string[];
      };

      return {
        abstract: parsed.abstract,
        summary: parsed.summary,
        keyFindings: parsed.keyFindings.slice(0, 3),
        notableQuotes: parsed.notableQuotes.slice(0, 3),
      };
    } catch {
      // Fall back to local heuristics if the API fails or returns malformed JSON.
    }
  }

  const paragraphs = text.split(/\n{2,}/).filter(Boolean);
  const firstParagraph = paragraphs[0] ?? text.slice(0, 400);
  const sentencePool = text
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 50);

  return {
    abstract: truncate(firstParagraph, 420),
    summary: truncate(sentencePool.slice(0, 4).join(" "), 900),
    keyFindings: sentencePool.slice(0, 3).map((sentence) => truncate(sentence, 180)),
    notableQuotes: sentencePool.slice(3, 6).map((sentence) => truncate(sentence, 180)),
  };
}

function buildFallbackAnswer(paper: PaperDetail, question: string, chunks: Array<{ content: string }>) {
  const evidence = chunks.map((chunk) => `- ${truncate(chunk.content, 220)}`).join("\n");

  return `Question: ${question}

Best answer:
Based on the most relevant sections of "${paper.title}", the paper appears to address this through the ideas summarized below. Add an OpenAI API key to get a stronger synthesized answer from the RAG pipeline.

Why it matters:
${paper.summary}

Evidence from the paper:
${evidence}`;
}

function mapPaperRow(row: {
  id: string;
  title: string;
  filename: string;
  abstract: string;
  summary: string;
  key_findings: string;
  notable_quotes: string;
  uploaded_at: string;
}) {
  return {
    id: row.id,
    title: row.title,
    filename: row.filename,
    abstract: row.abstract,
    summary: row.summary,
    keyFindings: JSON.parse(row.key_findings) as string[],
    notableQuotes: JSON.parse(row.notable_quotes) as string[],
    uploadedAt: row.uploaded_at,
  };
}

function deriveTitle(pdfTitle: string | undefined, filename: string, text: string) {
  if (pdfTitle && pdfTitle.trim()) {
    return pdfTitle.trim();
  }

  const firstLine = text
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.length > 20);

  if (firstLine) {
    return truncate(firstLine, 120);
  }

  return filename.replace(/\.pdf$/i, "");
}

function normalizeWhitespace(text: string) {
  return text
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function chunkText(text: string, size: number, overlap: number) {
  const chunks: string[] = [];
  let start = 0;

  while (start < text.length) {
    const end = Math.min(start + size, text.length);
    const chunk = text.slice(start, end).trim();
    if (chunk) {
      chunks.push(chunk);
    }
    if (end === text.length) {
      break;
    }
    start = Math.max(end - overlap, start + 1);
  }

  return chunks;
}

function extractKeywords(text: string) {
  const words = tokenize(text);
  const counts = new Map<string, number>();

  for (const word of words) {
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([word]) => word);
}

function tokenize(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 3);
}

function keywordOverlap(queryTerms: string[], keywords: string[], content: string) {
  const keywordSet = new Set(keywords);
  const contentLower = content.toLowerCase();
  let score = 0;

  for (const term of queryTerms) {
    if (keywordSet.has(term)) {
      score += 1.5;
    }
    if (contentLower.includes(term)) {
      score += 0.5;
    }
  }

  return score;
}

function cosineSimilarity(a: number[], b: number[]) {
  const length = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let index = 0; index < length; index += 1) {
    dot += a[index] * b[index];
    normA += a[index] ** 2;
    normB += b[index] ** 2;
  }

  if (!normA || !normB) {
    return 0;
  }

  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function extractJson(raw: string) {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return (fenced?.[1] ?? raw).trim();
}

function truncate(value: string, maxLength: number) {
  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, maxLength - 3).trim()}...`;
}
