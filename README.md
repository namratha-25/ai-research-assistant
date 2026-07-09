# AI Research Assistant

A full-stack AI research companion that helps students **analyze, summarize, and interact with academic papers** using NLP and Retrieval-Augmented Generation (RAG).

Upload a PDF, get student-friendly summaries, and ask grounded questions about the paper — all in one place.

## Features

- **PDF upload** — ingest academic papers directly from the browser
- **Text extraction** — parse and normalize paper content from PDFs
- **Smart summaries** — abstract, summary, key findings, and notable quotes
- **RAG-powered Q&A** — ask questions and get answers grounded in the paper
- **Semantic search** — retrieve the most relevant chunks using embeddings + keyword overlap
- **Local fallback** — works without an API key using extractive summaries and keyword retrieval

## Tech Stack

| Layer | Technology |
|-------|------------|
| Frontend | Next.js 16, React 19, TypeScript |
| Backend | Next.js API Routes (App Router) |
| Database | SQLite (`better-sqlite3`) |
| PDF parsing | `pdf-parse` |
| AI / RAG | OpenAI (`gpt-4o-mini`, `text-embedding-3-small`) via Vercel AI SDK |
| Validation | Zod |

## Getting Started

### Prerequisites

- Node.js 20+
- npm
- (Optional) OpenAI API key for full AI features

### 1. Clone and install

```bash
git clone https://github.com/YOUR_USERNAME/ai-research-assistant.git
cd ai-research-assistant
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Open `.env` and add your OpenAI key:

```env
OPENAI_API_KEY=sk-your-real-key-here
```

> **Important:** Put your key in `.env`, not `.env.example`. The `.env` file is gitignored and never committed.

### 3. Run the app

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000), upload a PDF, and start exploring.

### 4. Production build

```bash
npm run build
npm start
```

## How It Works

```
Upload PDF → Extract text → Chunk content → Store in SQLite
                                    ↓
              Generate summary (OpenAI or local fallback)
                                    ↓
              Create embeddings for each chunk (if API key is set)
                                    ↓
              Student asks a question → Retrieve top chunks → Generate grounded answer
```

1. A student uploads a research paper as a PDF.
2. The server extracts text and splits it into overlapping chunks.
3. Paper metadata and chunks are stored in a local SQLite database.
4. With OpenAI configured, the app generates summaries and vector embeddings.
5. When a question is asked, the most relevant chunks are retrieved and passed to the model for a grounded answer.
6. Without OpenAI, the app falls back to extractive summaries and keyword-based retrieval.

## Project Structure

```
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── chat/          # RAG Q&A endpoint
│   │   │   ├── config/        # API key status check
│   │   │   └── papers/        # Upload & list papers
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── components/
│   │   └── research-assistant.tsx
│   └── lib/
│       ├── db.ts              # SQLite setup
│       └── papers.ts          # Ingestion, RAG, summaries
├── data/                      # SQLite database (gitignored)
├── uploads/                   # Uploaded PDFs (gitignored)
├── .env.example
└── package.json
```

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `OPENAI_API_KEY` | No | OpenAI API key for AI summaries, embeddings, and chat. App works in local mode without it. |

## Pushing to GitHub

If this is your first time putting the project on GitHub, follow these steps:

### Step 1 — Create a GitHub repository

1. Go to [github.com/new](https://github.com/new)
2. Repository name: `ai-research-assistant`
3. Description: `Full-stack AI research companion for students — analyze, summarize, and chat with academic papers using NLP and RAG.`
4. Choose **Public** or **Private**
5. Do **not** initialize with a README (you already have one)
6. Click **Create repository**

### Step 2 — Initialize git locally

```bash
cd ai-research-assistant
git init
git add .
git commit -m "Initial commit: AI research assistant with PDF upload, RAG, and Q&A"
```

### Step 3 — Connect and push

Replace `YOUR_USERNAME` with your GitHub username:

```bash
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/ai-research-assistant.git
git push -u origin main
```

### Step 4 — Verify

Visit `https://github.com/YOUR_USERNAME/ai-research-assistant` and confirm your files are there.

> **Security reminder:** Never commit `.env`, API keys, `data/`, or `uploads/`. These are already listed in `.gitignore`.

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start development server |
| `npm run build` | Create production build |
| `npm start` | Run production server |
| `npm run lint` | Run ESLint |

## Roadmap

- [ ] arXiv and DOI import
- [ ] Citation graph exploration
- [ ] Notes, highlights, and exportable study sheets
- [ ] Multi-paper comparison and synthesis
- [ ] User authentication and saved workspaces

## License

MIT
