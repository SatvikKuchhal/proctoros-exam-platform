import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";
import { extractText } from "unpdf";

interface ParsedQuestion {
  type: "MCQ" | "DESCRIPTIVE";
  prompt: string;
  marks: number;
  options?: { label: string; isCorrect: boolean }[];
}

function parseQuestionsFromPdfText(rawText: string): ParsedQuestion[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const blocks: string[][] = [];
  let current: string[] = [];

  for (const line of lines) {
    // Detect start of a new question: "Q1.", "Q1)", "1.", "1)"
    if (/^(?:Q\s*\d+|\d+)\s*[.)]\s+/i.test(line)) {
      if (current.length > 0) blocks.push(current);
      current = [line.replace(/^(?:Q\s*\d+|\d+)\s*[.)]\s+/i, "")];
    } else if (current.length > 0) {
      current.push(line);
    }
  }
  if (current.length > 0) blocks.push(current);

  const parsed: ParsedQuestion[] = [];

  for (const block of blocks) {
    const promptLines: string[] = [];
    const options: { key: string; label: string }[] = [];
    let correctKey = "A";
    let marks = 2;

    for (const line of block) {
      const marksMatch = line.match(/\[(\d+)\s*marks?\]|\((\d+)\s*marks?\)/i);
      if (marksMatch) {
        marks = Number(marksMatch[1] || marksMatch[2]) || 2;
      }

      const ansMatch = line.match(/^(?:Answer|Ans|Correct)\s*[:\-]\s*\(?([A-D])\)?/i);
      if (ansMatch) {
        correctKey = ansMatch[1].toUpperCase();
        continue;
      }

      const optMatch = line.match(/^\(?([A-D])\s*[.)\]]\s+(.+)$/i);
      if (optMatch) {
        options.push({ key: optMatch[1].toUpperCase(), label: optMatch[2].trim() });
        continue;
      }

      if (options.length === 0) {
        promptLines.push(line);
      }
    }

    const prompt = promptLines.join(" ").trim();
    if (!prompt) continue;

    if (options.length >= 2) {
      parsed.push({
        type: "MCQ",
        prompt,
        marks,
        options: options.map((o) => ({
          label: o.label,
          isCorrect: o.key === correctKey,
        })),
      });
    } else {
      parsed.push({
        type: "DESCRIPTIVE",
        prompt,
        marks,
      });
    }
  }

  return parsed;
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireAdmin(req, "exams:write");
  if ("error" in guard) return guard.error;

  try {
    const { id } = await params;
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return NextResponse.json({ error: "PDF file is required" }, { status: 400 });
    }

    const buffer = new Uint8Array(await file.arrayBuffer());
    const { text } = await extractText(buffer, { mergePages: true });
    const parsedQuestions = parseQuestionsFromPdfText(text || "");

    if (parsedQuestions.length === 0) {
      return NextResponse.json(
        {
          error:
            "No numbered questions found in PDF. Format questions as '1. Question text' with 'A) ... B) ...' and 'Answer: A'.",
        },
        { status: 400 }
      );
    }

    const existingCount = await prisma.question.count({ where: { examinationId: id } });
    const created = [];

    for (let i = 0; i < parsedQuestions.length; i++) {
      const q = parsedQuestions[i];
      const question = await prisma.question.create({
        data: {
          examinationId: id,
          type: q.type,
          prompt: q.prompt,
          marks: q.marks,
          negativeMarks: 0,
          orderIndex: existingCount + i,
          options: q.options
            ? {
                create: q.options.map((opt, idx) => ({
                  label: opt.label,
                  isCorrect: opt.isCorrect,
                  orderIndex: idx,
                })),
              }
            : undefined,
        },
        include: { options: true },
      });
      created.push(question);
    }

    const agg = await prisma.question.aggregate({
      where: { examinationId: id },
      _sum: { marks: true },
    });
    await prisma.examination.update({
      where: { id },
      data: { totalMarks: agg._sum.marks ?? 0 },
    });

    return NextResponse.json({ importedCount: created.length, questions: created }, { status: 201 });
  } catch (err) {
    console.error("[Import PDF Error]", err);
    return NextResponse.json({ error: "Failed to parse PDF file." }, { status: 500 });
  }
}
