import { NextResponse } from "next/server";
import { z } from "zod";
import { answerQuestion } from "@/lib/papers";

const chatSchema = z.object({
  paperId: z.string().min(1),
  question: z.string().min(5),
});

export async function POST(request: Request) {
  try {
    const payload = chatSchema.parse(await request.json());
    const result = await answerQuestion(payload.paperId, payload.question);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Please provide a valid paper and question." }, { status: 400 });
    }

    const message = error instanceof Error ? error.message : "Failed to answer question.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
