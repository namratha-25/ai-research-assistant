import { ResearchAssistant } from "@/components/research-assistant";
import { getAllPapers, getPaperById } from "@/lib/papers";

export default async function HomePage() {
  const papers = await getAllPapers();
  const selectedPaper = papers[0] ? await getPaperById(papers[0].id) : null;

  return <ResearchAssistant initialPapers={papers} initialSelectedPaper={selectedPaper} />;
}
