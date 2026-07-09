import { NextResponse } from "next/server";
import { getAllPapers, ingestPaper } from "@/lib/papers";

export async function GET() {
  const papers = await getAllPapers();
  return NextResponse.json({ papers });
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Please upload a PDF file." }, { status: 400 });
    }

    if (!file.name.toLowerCase().endsWith(".pdf")) {
      return NextResponse.json({ error: "Only PDF uploads are supported." }, { status: 400 });
    }

    const paper = await ingestPaper(file);
    return NextResponse.json({ paper });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to ingest paper.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
