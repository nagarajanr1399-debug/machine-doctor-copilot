export type LanguageCode =
  | "ta"
  | "ta-en"
  | "en"
  | "hi"
  | "hi-en"
  | "te"
  | "bn"
  | "ml"
  | "kn"
  | "or";

export type LanguagePreference = LanguageCode | "auto";

export type LanguageTier = "core" | "supported" | "beta";

export interface LanguageMeta {
  code: LanguageCode;
  nativeLabel: string;
  englishName: string;
  script: string;
  mode: "native" | "code-mixed";
  tier: LanguageTier;
  tierLabel: string;
  betaWarning?: string;
  bcp47: string;
  htmlLang: string;
  googleFontFamily?: string;
}

export const SUPPORTED_LANGUAGES: LanguageMeta[] = [
  {
    code: "ta",
    nativeLabel: "தமிழ்",
    englishName: "Tamil",
    script: "Tamil",
    mode: "native",
    tier: "core",
    tierLabel: "Core (demo-tested)",
    bcp47: "ta-IN",
    htmlLang: "ta",
    googleFontFamily: "Noto+Sans+Tamil:wght@400;600;700",
  },
  {
    code: "ta-en",
    nativeLabel: "Tanglish",
    englishName: "Tanglish",
    script: "Latin",
    mode: "code-mixed",
    tier: "core",
    tierLabel: "Core",
    bcp47: "ta-IN",
    htmlLang: "ta-Latn",
  },
  {
    code: "en",
    nativeLabel: "English",
    englishName: "English",
    script: "Latin",
    mode: "native",
    tier: "core",
    tierLabel: "Core",
    bcp47: "en-IN",
    htmlLang: "en",
  },
  {
    code: "hi",
    nativeLabel: "हिन्दी",
    englishName: "Hindi",
    script: "Devanagari",
    mode: "native",
    tier: "core",
    tierLabel: "Core",
    bcp47: "hi-IN",
    htmlLang: "hi",
    googleFontFamily: "Noto+Sans+Devanagari:wght@400;600;700",
  },
  {
    code: "hi-en",
    nativeLabel: "Hinglish",
    englishName: "Hinglish",
    script: "Latin",
    mode: "code-mixed",
    tier: "core",
    tierLabel: "Core",
    bcp47: "hi-IN",
    htmlLang: "hi-Latn",
  },
  {
    code: "te",
    nativeLabel: "తెలుగు",
    englishName: "Telugu",
    script: "Telugu",
    mode: "native",
    tier: "supported",
    tierLabel: "Supported",
    bcp47: "te-IN",
    htmlLang: "te",
    googleFontFamily: "Noto+Sans+Telugu:wght@400;600;700",
  },
  {
    code: "bn",
    nativeLabel: "বাংলা",
    englishName: "Bengali",
    script: "Bengali",
    mode: "native",
    tier: "supported",
    tierLabel: "Supported",
    bcp47: "bn-BD",
    htmlLang: "bn",
    googleFontFamily: "Noto+Sans+Bengali:wght@400;600;700",
  },
  {
    code: "ml",
    nativeLabel: "മലയാളം",
    englishName: "Malayalam",
    script: "Malayalam",
    mode: "native",
    tier: "beta",
    tierLabel: "Beta",
    betaWarning: "Beta — verify before field use",
    bcp47: "ml-IN",
    htmlLang: "ml",
    googleFontFamily: "Noto+Sans+Malayalam:wght@400;600;700",
  },
  {
    code: "kn",
    nativeLabel: "ಕನ್ನಡ",
    englishName: "Kannada",
    script: "Kannada",
    mode: "native",
    tier: "beta",
    tierLabel: "Beta",
    betaWarning: "Beta — verify before field use",
    bcp47: "kn-IN",
    htmlLang: "kn",
    googleFontFamily: "Noto+Sans+Kannada:wght@400;600;700",
  },
  {
    code: "or",
    nativeLabel: "ଓଡ଼ିଆ",
    englishName: "Odia",
    script: "Odia",
    mode: "native",
    tier: "beta",
    tierLabel: "Beta",
    betaWarning: "Beta — verify before field use",
    bcp47: "or-IN",
    htmlLang: "or",
    googleFontFamily: "Noto+Sans+Oriya:wght@400;600;700",
  },
];

export const LANGUAGE_MAP: Record<LanguageCode, LanguageMeta> = SUPPORTED_LANGUAGES.reduce(
  (acc, item) => {
    acc[item.code] = item;
    return acc;
  },
  {} as Record<LanguageCode, LanguageMeta>
);

export function isSupportedLanguageCode(val: string): val is LanguageCode {
  return val in LANGUAGE_MAP;
}

export function normalizeLanguagePreference(raw?: string | null): LanguagePreference {
  const clean = (raw || "").trim().toLowerCase();
  if (clean === "auto") return "auto";
  if (isSupportedLanguageCode(clean)) return clean;
  return "ta-en";
}

export function getLanguageMeta(code?: string | null): LanguageMeta {
  if (code && isSupportedLanguageCode(code)) {
    return LANGUAGE_MAP[code];
  }
  return LANGUAGE_MAP["ta-en"];
}

// Unicode block detection per B3 specification
export function detectUnicodeLanguage(text: string): LanguageCode | null {
  if (/[\u0B80-\u0BFF]/.test(text)) return "ta";
  if (/[\u0900-\u097F]/.test(text)) return "hi";
  if (/[\u0C00-\u0C7F]/.test(text)) return "te";
  if (/[\u0980-\u09FF]/.test(text)) return "bn";
  if (/[\u0D00-\u0D7F]/.test(text)) return "ml";
  if (/[\u0C80-\u0CFF]/.test(text)) return "kn";
  if (/[\u0B00-\u0B7F]/.test(text)) return "or";
  return null;
}

export function detectAllLanguagesInText(text: string): LanguageCode[] {
  const found = new Set<LanguageCode>();
  if (/[\u0B80-\u0BFF]/.test(text)) found.add("ta");
  if (/[\u0900-\u097F]/.test(text)) found.add("hi");
  if (/[\u0C00-\u0C7F]/.test(text)) found.add("te");
  if (/[\u0980-\u09FF]/.test(text)) found.add("bn");
  if (/[\u0D00-\u0D7F]/.test(text)) found.add("ml");
  if (/[\u0C80-\u0CFF]/.test(text)) found.add("kn");
  if (/[\u0B00-\u0B7F]/.test(text)) found.add("or");

  const hasTanglish =
    /\b(aama|aamam|illa|irukku|irukka|aagala|vandhurukku|paarunga|sollunga|pannunga|podunga|mudinjidhu|appuram|adhu|idhu|enna|pottachu|sari)\b/i.test(
      text
    );
  const hasHinglish =
    /\b(haan|nahi|nahin|karo|kijiye|boliye|hogaya|ho\s+gaya|kholiye|kholo|dabaiye|lagaiye|theek\s+hai|thik\s+hai|bhai|chalu|band)\b/i.test(
      text
    );
  if (hasTanglish) found.add("ta-en");
  if (hasHinglish) found.add("hi-en");
  if (/[a-zA-Z]{4,}/.test(text) && !hasTanglish && !hasHinglish && found.size === 0) {
    found.add("en");
  }
  return Array.from(found);
}
