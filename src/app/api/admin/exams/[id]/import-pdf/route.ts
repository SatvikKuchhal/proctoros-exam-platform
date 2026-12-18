import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/api-guard";
import { prisma } from "@/lib/prisma";
import { extractText } from "unpdf";

interface ParsedQuestion {
  type: "MCQ" | "MULTI_SELECT" | "NUMERICAL" | "DESCRIPTIVE";
  prompt: string;
  marks: number;
  correctNumerical?: number;
  options?: { label: string; isCorrect: boolean }[];
}

async function parseWithGemini(pdfBytes: Uint8Array, apiKey: string): Promise<ParsedQuestion[] | null> {
  try {
    const base64Pdf = Buffer.from(pdfBytes).toString("base64");
    const systemPrompt = `You are an expert exam paper parser. Extract ALL questions from the attached PDF accurately, handling multi-column layouts, math/science symbols (use clean Unicode or plain readable math notation), and scanned pages.
Return ONLY a JSON array of question objects with this exact shape:
[
  {
    "type": "MCQ" | "MULTI_SELECT" | "NUMERICAL" | "DESCRIPTIVE",
    "prompt": "full question text",
    "marks": 2,
    "correctNumerical": null,
    "options": [
      { "label": "option text", "isCorrect": true }
    ]
  }
]
Rules:
- For MCQ, exactly 1 option has isCorrect: true (if no answer key is in the PDF, default the first option to isCorrect: true).
- For MULTI_SELECT, 2+ options have isCorrect: true.
- For NUMERICAL, omit options and set correctNumerical to a number.
- For DESCRIPTIVE, omit options and correctNumerical.`;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: systemPrompt },
                { inline_data: { mime_type: "application/pdf", data: base64Pdf } },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.1,
          },
        }),
      }
    );

    if (!res.ok) return null;
    const data = await res.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return null;

    const parsed = JSON.parse(rawText);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;

    return parsed
      .filter((q) => q && typeof q.prompt === "string" && q.prompt.trim().length > 0)
      .map((q) => ({
        type: ["MCQ", "MULTI_SELECT", "NUMERICAL", "DESCRIPTIVE"].includes(q.type) ? q.type : "MCQ",
        prompt: q.prompt.trim(),
        marks: Number(q.marks) || 2,
        correctNumerical:
          q.type === "NUMERICAL" && q.correctNumerical !== null && q.correctNumerical !== undefined
            ? Number(q.correctNumerical)
            : undefined,
        options: Array.isArray(q.options)
          ? q.options
              .filter((o: { label?: string }) => o && typeof o.label === "string")
              .map((o: { label: string; isCorrect?: boolean }) => ({
                label: o.label.trim(),
                isCorrect: Boolean(o.isCorrect),
              }))
          : undefined,
      }));
  } catch (err) {
    console.warn("[Gemini PDF Parse Fallback]", err);
    return null;
  }
}

function normalizePdfLines(rawText: string): string[] {
  const expanded = rawText
    .replace(/\s+(\(?[A-D]\s*[.)\]])\s+/g, "\n$1 ")
    .replace(/\s+((?:Answer|Ans|Correct|Key)\s*[:.\-])\s*/gi, "\n$1 ");

  return expanded
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

function extractAnswerKeyMap(lines: string[]): { bodyLines: string[]; keyMap: Map<number, string> } {
  const keyMap = new Map<number, string>();
  const keyHeaderIdx = lines.findIndex((l) => /^(?:answer\s*key|solutions?|answers)\s*:?$/i.test(l));
  if (keyHeaderIdx === -1) {
    return { bodyLines: lines, keyMap };
  }

  const bodyLines = lines.slice(0, keyHeaderIdx);
  const keyLines = lines.slice(keyHeaderIdx + 1);
  for (const kl of keyLines) {
    const matches = kl.matchAll(/(?:Q\s*)?(\d+)\s*[.):\-]\s*\(?([A-D](?:\s*,\s*[A-D])*|-?\d+(?:\.\d+)?)\)?/gi);
    for (const m of matches) {
      keyMap.set(Number(m[1]), m[2].toUpperCase().replace(/\s+/g, ""));
    }
  }
  return { bodyLines, keyMap };
}

function parseQuestionsFromPdfText(rawText: string): ParsedQuestion[] {
  const allLines = normalizePdfLines(rawText);
  const { bodyLines, keyMap } = extractAnswerKeyMap(allLines);

  const qHeaderRegex = /^(?:(?:Question|Problem|Q)\s*\.?\s*(\d+)\s*[.):\-]?|(\d+)\s*[.)\-])\s+(.+)$/i;

  const blocks: { num: number; lines: string[] }[] = [];
  let current: { num: number; lines: string[] } | null = null;

  for (const line of bodyLines) {
    const m = line.match(qHeaderRegex);
    if (m) {
      if (current) blocks.push(current);
      const qNum = Number(m[1] || m[2]) || blocks.length + 1;
      current = { num: qNum, lines: [m[3].trim()] };
    } else if (current) {
      current.lines.push(line);
    }
  }
  if (current) blocks.push(current);

  if (blocks.length === 0) {
    const paragraphs = rawText
      .split(/\r?\n\s*\r?\n/)
      .map((p) => p.replace(/\s+/g, " ").trim())
      .filter((p) => p.length > 12);
    paragraphs.forEach((p, idx) => {
      blocks.push({ num: idx + 1, lines: [p] });
    });
  }

  const parsed: ParsedQuestion[] = [];

  for (const block of blocks) {
    const promptLines: string[] = [];
    const options: { key: string; label: string; markedCorrect: boolean }[] = [];
    let answerStr = keyMap.get(block.num) || "";
    let marks = 2;

    for (const line of block.lines) {
      const marksMatch = line.match(/[\[(]\s*(\d+(?:\.\d+)?)\s*(?:marks?|pts?|points?)\s*[\])]/i);
      if (marksMatch) {
        marks = Number(marksMatch[1]) || 2;
      }

      const ansMatch = line.match(
        /^(?:Answer|Ans|Correct(?:\s+Option|\s+Answer)?|Key)\s*[:.\-]\s*\(?([A-D](?:\s*,\s*[A-D])*|-?\d+(?:\.\d+)?)\)?/i
      );
      if (ansMatch) {
        answerStr = ansMatch[1].toUpperCase().replace(/\s+/g, "");
        continue;
      }

      const optMatch = line.match(/^\(?([A-D])\s*[.)\]]\s+(.+)$/i);
      if (optMatch) {
        let label = optMatch[2].trim();
        const markedCorrect = /(\*|✓|✔|\[correct\])/i.test(label);
        label = label.replace(/(\*|✓|✔|\[correct\])/gi, "").trim();
        options.push({ key: optMatch[1].toUpperCase(), label, markedCorrect });
        continue;
      }

      if (options.length === 0) {
        promptLines.push(line);
      } else {
        options[options.length - 1].label += ` ${line}`;
      }
    }

    const prompt = promptLines.join(" ").trim();
    if (!prompt) continue;

    if (options.length >= 2) {
      const answerKeys = answerStr
        ? answerStr.split(",").map((k) => k.trim())
        : options.filter((o) => o.markedCorrect).map((o) => o.key);

      const finalKeys = answerKeys.length > 0 ? answerKeys : ["A"];
      const isMulti = finalKeys.length > 1;

      parsed.push({
        type: isMulti ? "MULTI_SELECT" : "MCQ",
        prompt,
        marks,
        options: options.map((o) => ({
          label: o.label,
          isCorrect: finalKeys.includes(o.key),
        })),
      });
    } else if (answerStr && /^-?\d+(?:\.\d+)?$/.test(answerStr)) {
      parsed.push({
        type: "NUMERICAL",
        prompt,
        marks,
        correctNumerical: Number(answerStr),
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
    let parsedQuestions: ParsedQuestion[] | null = null;
    let method = "local-parser";

    const geminiKey = process.env.GEMINI_API_KEY?.trim();
    if (geminiKey) {
      parsedQuestions = await parseWithGemini(buffer, geminiKey);
      if (parsedQuestions && parsedQuestions.length > 0) {
        method = "gemini-ai";
      }
    }

    if (!parsedQuestions || parsedQuestions.length === 0) {
      const { text } = await extractText(buffer, { mergePages: true });
      parsedQuestions = parseQuestionsFromPdfText(text || "");
      method = "local-parser";
    }

    if (parsedQuestions.length === 0) {
      return NextResponse.json(
        {
          error: geminiKey
            ? "Could not extract questions from this PDF."
            : "Could not extract readable text from this PDF (it may be scanned/multi-column; add GEMINI_API_KEY in .env for AI vision parsing).",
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
          correctNumerical: q.correctNumerical ?? null,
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

    return NextResponse.json(
      { importedCount: created.length, method, questions: created },
      { status: 201 }
    );
  } catch (err) {
    console.error("[Import PDF Error]", err);
    return NextResponse.json({ error: "Failed to parse PDF file." }, { status: 500 });
  }
}
