"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { Brain, FileText, LoaderCircle, MessageSquareText, Sparkles, Upload } from "lucide-react";

type PaperRecord = {
  id: string;
  title: string;
  filename: string;
  abstract: string;
  summary: string;
  keyFindings: string[];
  notableQuotes: string[];
  uploadedAt: string;
};

type PaperDetail = PaperRecord & {
  textContent: string;
};

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

type ResearchAssistantProps = {
  initialPapers: PaperRecord[];
  initialSelectedPaper: PaperDetail | null;
};

export function ResearchAssistant({
  initialPapers,
  initialSelectedPaper,
}: ResearchAssistantProps) {
  const [papers, setPapers] = useState<PaperRecord[]>(initialPapers);
  const [selectedPaperId, setSelectedPaperId] = useState<string>(initialSelectedPaper?.id ?? "");
  const [selectedPaper, setSelectedPaper] = useState<PaperDetail | null>(initialSelectedPaper);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(
    initialSelectedPaper
      ? [
          {
            role: "assistant",
            content: `You are now exploring "${initialSelectedPaper.title}". Ask about methodology, results, limitations, applications, or related study ideas.`,
          },
        ]
      : [],
  );
  const [question, setQuestion] = useState("");
  const [uploading, setUploading] = useState(false);
  const [asking, setAsking] = useState(false);
  const [loadingPaper, setLoadingPaper] = useState(false);
  const [error, setError] = useState("");
  const [hasOpenAiKey, setHasOpenAiKey] = useState<boolean | null>(null);

  useEffect(() => {
    void fetch("/api/config")
      .then((response) => response.json())
      .then((data: { hasOpenAiKey: boolean }) => setHasOpenAiKey(data.hasOpenAiKey))
      .catch(() => setHasOpenAiKey(false));
  }, []);

  const selectedPaperLabel = useMemo(
    () => papers.find((paper) => paper.id === selectedPaperId)?.title ?? "No paper selected",
    [papers, selectedPaperId],
  );

  async function handleSelectPaper(paperId: string) {
    setSelectedPaperId(paperId);
    setLoadingPaper(true);
    setError("");

    try {
      const response = await fetch(`/api/papers/${paperId}`);
      const data = (await response.json()) as { paper?: PaperDetail; error?: string };

      if (!response.ok || !data.paper) {
        throw new Error(data.error ?? "Failed to load paper.");
      }

      setSelectedPaper(data.paper);
      setChatMessages([
        {
          role: "assistant",
          content: `You are now exploring "${data.paper.title}". Ask about methodology, results, limitations, applications, or related study ideas.`,
        },
      ]);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Failed to load paper.");
    } finally {
      setLoadingPaper(false);
    }
  }

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = form.elements.namedItem("paper") as HTMLInputElement | null;
    const file = input?.files?.[0];

    if (!file) {
      setError("Choose a PDF to upload first.");
      return;
    }

    const formData = new FormData();
    formData.append("file", file);
    setUploading(true);
    setError("");

    try {
      const response = await fetch("/api/papers", {
        method: "POST",
        body: formData,
      });
      const data = (await response.json()) as { paper?: PaperDetail; error?: string };

      if (!response.ok || !data.paper) {
        throw new Error(data.error ?? "Upload failed.");
      }

      setPapers((current) => [data.paper as PaperRecord, ...current]);
      setSelectedPaperId(data.paper.id);
      setSelectedPaper(data.paper);
      setChatMessages([
        {
          role: "assistant",
          content: `You are now exploring "${data.paper.title}". Ask about methodology, results, limitations, applications, or related study ideas.`,
        },
      ]);
      form.reset();
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  }

  async function handleAsk(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!selectedPaperId || !question.trim()) {
      return;
    }

    const prompt = question.trim();
    setQuestion("");
    setAsking(true);
    setError("");
    setChatMessages((current) => [...current, { role: "user", content: prompt }]);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          paperId: selectedPaperId,
          question: prompt,
        }),
      });

      const data = (await response.json()) as { answer?: string; error?: string };

      if (!response.ok || !data.answer) {
        throw new Error(data.error ?? "Failed to get answer.");
      }

      const answer = data.answer;
      setChatMessages((current) => [...current, { role: "assistant", content: answer }]);
    } catch (askError) {
      setError(askError instanceof Error ? askError.message : "Failed to get answer.");
    } finally {
      setAsking(false);
    }
  }

  return (
    <main className="shell">
      <section className="hero">
        <div>
          <span className="badge">Full-stack AI research companion</span>
          <h1>Analyze, summarize, and talk to academic papers with RAG.</h1>
          <p>
            Upload a PDF, extract the text, generate student-friendly summaries, and ask grounded
            follow-up questions over the most relevant paper chunks.
          </p>
        </div>

        <form className="uploadCard" onSubmit={handleUpload}>
          <div className="uploadHeader">
            <Upload size={18} />
            <strong>Upload Research Paper</strong>
          </div>
          <label className="filePicker">
            <span>Choose a PDF file</span>
            <input name="paper" type="file" accept="application/pdf" />
          </label>
          <button className="primaryButton" type="submit" disabled={uploading}>
            {uploading ? <LoaderCircle className="spin" size={18} /> : <Upload size={18} />}
            {uploading ? "Processing paper..." : "Ingest paper"}
          </button>
          <p className="hint">
            {hasOpenAiKey === null
              ? "Checking AI configuration..."
              : hasOpenAiKey
                ? "OpenAI is configured. Uploads will use AI summaries, embeddings, and grounded answers."
                : "No valid OpenAI key found. Add OPENAI_API_KEY to a `.env` file in the project root, then restart the server. The app still works in local mode without it."}
          </p>
        </form>
      </section>

      {error ? <p className="errorBanner">{error}</p> : null}

      <section className="dashboard">
        <aside className="sidebar">
          <div className="sectionHeader">
            <FileText size={18} />
            <h2>Paper Library</h2>
          </div>

          {papers.length === 0 ? (
            <div className="emptyState">
              <p>No papers yet.</p>
              <span>Upload your first PDF to start building a research workspace.</span>
            </div>
          ) : (
            <div className="paperList">
              {papers.map((paper) => (
                <button
                  key={paper.id}
                  className={`paperCard ${paper.id === selectedPaperId ? "paperCardActive" : ""}`}
                  onClick={() => void handleSelectPaper(paper.id)}
                  type="button"
                >
                  <strong>{paper.title}</strong>
                  <span>{paper.filename}</span>
                </button>
              ))}
            </div>
          )}
        </aside>

        <section className="content">
          {loadingPaper ? (
            <div className="loadingPanel">
              <LoaderCircle className="spin" size={24} />
              <p>Loading paper context...</p>
            </div>
          ) : selectedPaper ? (
            <>
              <div className="paperOverview">
                <div className="sectionHeader">
                  <Brain size={18} />
                  <h2>{selectedPaper.title}</h2>
                </div>
                <p className="muted">{selectedPaper.filename}</p>
                <div className="infoGrid">
                  <article className="infoCard">
                    <h3>Abstract</h3>
                    <p>{selectedPaper.abstract}</p>
                  </article>
                  <article className="infoCard">
                    <h3>Summary</h3>
                    <p>{selectedPaper.summary}</p>
                  </article>
                  <article className="infoCard">
                    <h3>Key Findings</h3>
                    <ul>
                      {selectedPaper.keyFindings.map((finding) => (
                        <li key={finding}>{finding}</li>
                      ))}
                    </ul>
                  </article>
                  <article className="infoCard">
                    <h3>Notable Quotes</h3>
                    <ul>
                      {selectedPaper.notableQuotes.map((quote) => (
                        <li key={quote}>{quote}</li>
                      ))}
                    </ul>
                  </article>
                </div>
              </div>

              <div className="chatPanel">
                <div className="sectionHeader">
                  <MessageSquareText size={18} />
                  <h2>Paper Q&A</h2>
                </div>
                <p className="muted">Asking about: {selectedPaperLabel}</p>

                <div className="chatLog">
                  {chatMessages.map((message, index) => (
                    <article
                      key={`${message.role}-${index}`}
                      className={`chatBubble ${message.role === "user" ? "chatBubbleUser" : "chatBubbleAssistant"}`}
                    >
                      <div className="chatRole">
                        {message.role === "assistant" ? <Sparkles size={16} /> : <Brain size={16} />}
                        <span>{message.role === "assistant" ? "Assistant" : "You"}</span>
                      </div>
                      <p>{message.content}</p>
                    </article>
                  ))}
                </div>

                <form className="chatComposer" onSubmit={handleAsk}>
                  <textarea
                    value={question}
                    onChange={(event) => setQuestion(event.target.value)}
                    rows={4}
                    placeholder="Ask about methodology, results, assumptions, limitations, or real-world impact..."
                  />
                  <button className="primaryButton" type="submit" disabled={asking || !selectedPaperId}>
                    {asking ? <LoaderCircle className="spin" size={18} /> : <Sparkles size={18} />}
                    {asking ? "Thinking..." : "Ask the paper"}
                  </button>
                </form>
              </div>
            </>
          ) : (
            <div className="emptyState">
              <p>Select a paper to inspect it.</p>
              <span>Once uploaded, you will see summaries and can begin a grounded chat.</span>
            </div>
          )}
        </section>
      </section>
    </main>
  );
}
