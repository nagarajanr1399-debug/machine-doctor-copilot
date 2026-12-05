import path from "path";
import { CONFIG, getGenAI } from "./config.ts";

export const MAX_DOCUMENT_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_MANUAL_PAGES = 30;

export interface DocumentVitalsHint {
  spindleTempC?: number;
  driveLoadPct?: number;
  fanRpm?: number;
  clampPressureBar?: number;
  oilTempC?: number;
  status?: string;
}

export interface DocumentAnalysisResult {
  summary: string;
  machine_id?: string;
  alarm_codes: string[];
  readings: string[];
  part_numbers: string[];
  relevant_lines: string[];
  pages: number;
  vitals?: DocumentVitalsHint;
}

export interface ParsedManualPayload {
  docId: string;
  title: string;
  machineIds: string[];
  pages: Array<{ page: number; text: string }>;
}

export type DocumentValidationResult =
  | {
      ok: true;
      kind: "pdf" | "text";
      ext: string;
      fileName: string;
      mimeType: string;
      buffer: Buffer;
      textContent?: string;
    }
  | {
      ok: false;
      status: 400 | 413;
      error: string;
    };

export function validateDocumentInput(input: {
  fileName?: string;
  mimeType?: string;
  dataBase64?: string;
  textContent?: string;
}): DocumentValidationResult {
  const fileName = path.basename(String(input.fileName || "").trim()) || "document";
  const ext = path.extname(fileName).toLowerCase();
  const mimeType = String(input.mimeType || "").trim().toLowerCase();

  const isPdf = mimeType === "application/pdf" || ext === ".pdf";
  const isText =
    mimeType === "text/plain" ||
    mimeType === "text/markdown" ||
    mimeType === "text/x-markdown" ||
    ext === ".txt" ||
    ext === ".md";

  if (!isPdf && !isText) {
    return {
      ok: false,
      status: 400,
      error: "Unsupported file type. Only PDF (.pdf), text (.txt), and Markdown (.md) files are accepted.",
    };
  }

  let buffer: Buffer;
  if (typeof input.dataBase64 === "string" && input.dataBase64.length > 0) {
    const cleanB64 = input.dataBase64.replace(/^data:[^;]+;base64,/, "").trim();
    // Estimate decoded byte length first to avoid huge allocation before failing
    const approxBytes = Math.floor((cleanB64.length * 3) / 4);
    if (approxBytes > MAX_DOCUMENT_BYTES) {
      return {
        ok: false,
        status: 413,
        error: "File exceeds the 15 MB maximum upload limit.",
      };
    }
    buffer = Buffer.from(cleanB64, "base64");
  } else if (typeof input.textContent === "string" && input.textContent.length > 0 && isText) {
    buffer = Buffer.from(input.textContent, "utf-8");
  } else {
    return {
      ok: false,
      status: 400,
      error: "Missing document content (dataBase64 or textContent).",
    };
  }

  if (buffer.length === 0) {
    return {
      ok: false,
      status: 400,
      error: "Uploaded file is empty.",
    };
  }

  if (buffer.length > MAX_DOCUMENT_BYTES) {
    return {
      ok: false,
      status: 413,
      error: `File size ${(buffer.length / (1024 * 1024)).toFixed(1)} MB exceeds 15 MB limit.`,
    };
  }

  if (isPdf) {
    return {
      ok: true,
      kind: "pdf",
      ext: ".pdf",
      fileName,
      mimeType: "application/pdf",
      buffer,
    };
  }

  return {
    ok: true,
    kind: "text",
    ext: ext === ".md" ? ".md" : ".txt",
    fileName,
    mimeType: ext === ".md" ? "text/markdown" : "text/plain",
    buffer,
    textContent: buffer.toString("utf-8"),
  };
}

export function splitMarkdownOrTextIntoPages(
  rawText: string,
  fileName: string,
  maxPages = MAX_MANUAL_PAGES
): ParsedManualPayload {
  const baseName = fileName.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-|-$/g, "") || "UPLOADED-DOC";
  let docId = baseName.toUpperCase();
  let title = baseName;
  let machineIds = ["ALL"];

  const lines = rawText.split(/\r?\n/);
  let bodyStartIdx = 0;

  for (let i = 0; i < Math.min(lines.length, 10); i++) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith("[[PAGE")) {
      bodyStartIdx = i;
      break;
    }
    if (trimmed.toLowerCase().startsWith("doc_id:")) {
      docId = trimmed.slice(7).trim().toUpperCase() || docId;
      bodyStartIdx = i + 1;
    } else if (trimmed.toLowerCase().startsWith("title:")) {
      title = trimmed.slice(6).trim() || title;
      bodyStartIdx = i + 1;
    } else if (trimmed.toLowerCase().startsWith("machine_id:")) {
      const parsed = trimmed
        .slice(11)
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      if (parsed.length > 0) machineIds = parsed;
      bodyStartIdx = i + 1;
    } else if (trimmed === "") {
      bodyStartIdx = i + 1;
    } else {
      break;
    }
  }

  const body = lines.slice(bodyStartIdx).join("\n").trim();
  const pageRegex = /\[\[PAGE\s+(\d+)\]\]/gi;
  const matches: Array<{ page: number; start: number; end: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = pageRegex.exec(body)) !== null) {
    matches.push({ page: parseInt(m[1], 10), start: m.index, end: m.index + m[0].length });
  }

  const pages: Array<{ page: number; text: string }> = [];
  if (matches.length > 0) {
    for (let i = 0; i < matches.length && pages.length < maxPages; i++) {
      const cur = matches[i];
      const nextStart = i + 1 < matches.length ? matches[i + 1].start : body.length;
      const text = body.slice(cur.end, nextStart).trim();
      if (text) {
        pages.push({ page: cur.page, text });
      }
    }
  } else {
    // Split by form feed first, otherwise ~1600 character slices along line boundaries
    const formFeedParts = body.split(/\f+/).map((p) => p.trim()).filter(Boolean);
    if (formFeedParts.length > 1) {
      for (let i = 0; i < formFeedParts.length && pages.length < maxPages; i++) {
        pages.push({ page: i + 1, text: formFeedParts[i] });
      }
    } else {
      let current = "";
      let pageNum = 1;
      for (const line of body.split(/\r?\n/)) {
        if (current.length + line.length + 1 > 1600 && current.trim()) {
          pages.push({ page: pageNum++, text: current.trim() });
          current = "";
          if (pages.length >= maxPages) break;
        }
        current += (current ? "\n" : "") + line;
      }
      if (current.trim() && pages.length < maxPages) {
        pages.push({ page: pageNum, text: current.trim() });
      }
    }
  }

  if (pages.length === 0 && rawText.trim()) {
    pages.push({ page: 1, text: rawText.trim().slice(0, 4000) });
  }

  // Infer machine IDs from content if metadata kept ALL
  if (machineIds.length === 1 && machineIds[0] === "ALL") {
    const foundMachines = new Set<string>();
    const machineMatches = rawText.match(/\b(VMC[\s-]*2|VMC[\s-]*3|IM[\s-]*1)\b/gi) || [];
    for (const mm of machineMatches) {
      foundMachines.add(mm.toUpperCase().replace(/\s+/g, "").replace(/^([A-Z]+)(\d+)$/, "$1-$2"));
    }
    if (foundMachines.size > 0) {
      machineIds = Array.from(foundMachines);
    }
  }

  return { docId, title, machineIds, pages };
}

function parseJsonResponse<T>(rawText: string): T {
  const cleaned = rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  return JSON.parse(cleaned) as T;
}

export async function analyzeDocumentWithGemini(
  doc: Extract<DocumentValidationResult, { ok: true }>
): Promise<DocumentAnalysisResult> {
  const ai = getGenAI();
  const prompt = [
    "You are an industrial maintenance engineering analyst.",
    "Analyze the attached factory document (work slip, maintenance report, HMI dump, or machine manual excerpt).",
    "Return ONLY valid JSON with these exact keys:",
    "{",
    '  "summary": "2-3 concise English sentences summarizing the document, fault, machine IDs, alarm codes, key readings, and part numbers.",',
    '  "machine_id": "VMC-2 or VMC-3 or IM-1 or null if not mentioned",',
    '  "alarm_codes": ["2001"],',
    '  "readings": ["Spindle temp: 78 C", "Drive load: 142 %"],',
    '  "part_numbers": ["SP-FAN-24V"],',
    '  "relevant_lines": ["Page 1: exact most relevant line 1", "Page 1: exact line 2", "...up to 5 lines with page numbers"],',
    '  "pages": 1,',
    '  "vitals": { "spindleTempC": null, "driveLoadPct": null, "fanRpm": null, "clampPressureBar": null, "oilTempC": null, "status": null }',
    "}",
    "Never invent values or machine IDs that are not present in the document.",
  ].join("\n");

  const contents =
    doc.kind === "pdf"
      ? [
          {
            inlineData: {
              mimeType: "application/pdf",
              data: doc.buffer.toString("base64"),
            },
          },
          prompt,
        ]
      : [
          `${prompt}\n\n--- FILE: ${doc.fileName} ---\n${(doc.textContent || "").slice(0, 60000)}`,
        ];

  const response = await ai.models.generateContent({
    model: CONFIG.textModel,
    contents,
    config: {
      responseMimeType: "application/json",
    },
  });

  const text = response.text || "";
  const parsed = parseJsonResponse<Partial<DocumentAnalysisResult>>(text);

  const summary =
    typeof parsed.summary === "string" && parsed.summary.trim()
      ? parsed.summary.trim()
      : `${doc.fileName} analysed.`;
  const alarmCodes = Array.isArray(parsed.alarm_codes)
    ? parsed.alarm_codes.map(String).filter(Boolean)
    : [];
  const readings = Array.isArray(parsed.readings)
    ? parsed.readings.map(String).filter(Boolean)
    : [];
  const partNumbers = Array.isArray(parsed.part_numbers)
    ? parsed.part_numbers.map(String).filter(Boolean)
    : [];
  const relevantLines = Array.isArray(parsed.relevant_lines)
    ? parsed.relevant_lines.map(String).filter(Boolean).slice(0, 5)
    : [];
  const pages =
    typeof parsed.pages === "number" && Number.isFinite(parsed.pages) && parsed.pages > 0
      ? Math.round(parsed.pages)
      : 1;

  const fullSummaryParts = [summary];
  if (relevantLines.length > 0) {
    fullSummaryParts.push(`Key lines: ${relevantLines.join(" | ")}`);
  }

  return {
    summary: fullSummaryParts.join(" "),
    machine_id:
      typeof parsed.machine_id === "string" && parsed.machine_id.trim() && parsed.machine_id !== "null"
        ? parsed.machine_id.trim().toUpperCase()
        : undefined,
    alarm_codes: alarmCodes,
    readings,
    part_numbers: partNumbers,
    relevant_lines: relevantLines,
    pages,
    vitals: parsed.vitals,
  };
}

export async function extractManualPagesWithGemini(
  doc: Extract<DocumentValidationResult, { ok: true }>
): Promise<ParsedManualPayload> {
  if (doc.kind === "text") {
    return splitMarkdownOrTextIntoPages(doc.textContent || "", doc.fileName, MAX_MANUAL_PAGES);
  }

  const ai = getGenAI();
  const prompt = [
    `Extract the text of this factory machine manual page by page (up to ${MAX_MANUAL_PAGES} pages max).`,
    "Prefix every page strictly with `[[PAGE N]]` on its own line (e.g. `[[PAGE 1]]`, `[[PAGE 2]]`).",
    "Preserve alarm codes, part numbers, torque values, and step-by-step repair/inspection instructions accurately.",
    "Output plain text/markdown only.",
  ].join("\n");

  const response = await ai.models.generateContent({
    model: CONFIG.textModel,
    contents: [
      {
        inlineData: {
          mimeType: "application/pdf",
          data: doc.buffer.toString("base64"),
        },
      },
      prompt,
    ],
  });

  const extractedText = (response.text || "").trim();
  if (!extractedText) {
    throw new Error("No extractable text returned from PDF manual.");
  }
  return splitMarkdownOrTextIntoPages(extractedText, doc.fileName, MAX_MANUAL_PAGES);
}
