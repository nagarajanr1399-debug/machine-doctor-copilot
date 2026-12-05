import { LanguageCode } from "../src/i18n/languages.ts";

export interface IntentLexicon {
  writeConfirmYes: string[];
  noOrCorrection: string[];
  lotoDone: string[];
}

export const INTENT_LEXICONS: Record<
  Exclude<LanguageCode, "ta-en" | "hi-en">,
  IntentLexicon
> = {
  ta: {
    writeConfirmYes: [
      "ஆமா",
      "ஆமாம்",
      "சரி",
      "aama",
      "aamam",
      "sari",
      "ok pannunga",
      "ok podunga",
      "sari podunga",
      "podunga",
    ],
    noOrCorrection: [
      "இல்ல",
      "இல்லை",
      "வேண்டாம்",
      "ஆனால்",
      "illa",
      "illai",
      "vendam",
      "maathu",
      "maatthu",
      "aana",
      "aanaal",
    ],
    lotoDone: [
      "முடிஞ்சுது",
      "முடிந்தது",
      "mudinjidhu",
      "mudinjiduchu",
      "mudichiten",
      "pottachu",
      "lock pottachu",
      "tag pottachu",
      "lock and tag pottachu",
    ],
  },
  hi: {
    writeConfirmYes: [
      "हाँ",
      "हां",
      "जी हाँ",
      "जी हां",
      "ठीक है",
      "haan",
      "han",
      "ji haan",
      "theek hai",
      "thik hai",
    ],
    noOrCorrection: [
      "नहीं",
      "नही",
      "रुको",
      "गलत",
      "बदलो",
      "लेकिन",
      "मत",
      "nahi",
      "nahin",
      "ruko",
      "galat",
      "badlo",
      "lekin",
      "magar",
    ],
    lotoDone: [
      "हो गया",
      "कर दिया",
      "लॉक लगा दिया",
      "ho gaya",
      "hogaya",
      "kar diya",
      "kardiya",
      "lock laga diya",
    ],
  },
  te: {
    writeConfirmYes: ["అవును", "సరే", "avunu", "sare"],
    noOrCorrection: [
      "కాదు",
      "వద్దు",
      "ఆపు",
      "తప్పు",
      "కానీ",
      "kaadu",
      "kadu",
      "vaddu",
      "kaani",
    ],
    lotoDone: ["అయిపోయింది", "aipoyindi", "ayipoyindi"],
  },
  bn: {
    writeConfirmYes: ["হ্যাঁ", "ঠিক আছে", "thik ache", "thhik achhe"],
    noOrCorrection: [
      "না",
      "থামো",
      "ভুল",
      "কিন্তু",
      "thamo",
      "bhul",
      "kintu",
    ],
    lotoDone: ["হয়ে গেছে", "হয়ে গেছে", "hoye geche", "hoyeche"],
  },
  ml: {
    writeConfirmYes: ["അതെ", "ശരി", "athe", "shari"],
    noOrCorrection: [
      "അല്ല",
      "വേണ്ട",
      "പക്ഷേ",
      "alla",
      "venda",
      "pakshe",
    ],
    lotoDone: ["കഴിഞ്ഞു", "ചെയ്തു", "kazhinju", "kayinju"],
  },
  kn: {
    writeConfirmYes: ["ಹೌದು", "ಸರಿ", "houdu", "haudu"],
    noOrCorrection: [
      "ಇಲ್ಲ",
      "ಬೇಡ",
      "ಆದರೆ",
      "beda",
      "aadre",
    ],
    lotoDone: ["ಆಯ್ತು", "ಆಯಿತು", "aaytu", "aytu"],
  },
  or: {
    writeConfirmYes: ["ହଁ", "ଠିକ ଅଛି", "ଠିକ୍ ଅଛି", "thik achhi"],
    noOrCorrection: ["ନା", "ରହ", "ଭୁଲ", "କିନ୍ତୁ", "ruha", "bhul", "kintu"],
    lotoDone: ["ହୋଇଗଲା", "ସରିଗଲା", "hoigala", "sarigala"],
  },
  en: {
    writeConfirmYes: ["yes", "yeah", "confirm", "confirmed", "ok create", "okay create"],
    noOrCorrection: [
      "no",
      "not",
      "wait",
      "hold on",
      "stop",
      "change",
      "cancel",
      "wrong",
      "skip",
      "don't",
      "dont",
      "but",
    ],
    lotoDone: [
      "done",
      "finished",
      "loto done",
      "lockout done",
      "lock out done",
      "lock and tag done",
      "lock & tag done",
    ],
  },
};

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildPhraseRegex(terms: string[]): RegExp {
  const escaped = terms.map(escapeRegExp).sort((a, b) => b.length - a.length);
  return new RegExp(
    `(?:^|[\\s,.;:!?'\"()।॥\\-])(?:${escaped.join("|")})(?=$|[\\s,.;:!?'\"()।॥\\-])`,
    "i"
  );
}

const ALL_YES_TERMS = Array.from(
  new Set(Object.values(INTENT_LEXICONS).flatMap((l) => l.writeConfirmYes))
);
// Ensure standalone "na" (Bengali/Odia/Hindi romanized) does not block positive words while matching isolated "na"
const ALL_NO_TERMS = Array.from(
  new Set([
    ...Object.values(INTENT_LEXICONS).flatMap((l) => l.noOrCorrection),
    "na",
  ])
);
const ALL_LOTO_DONE_TERMS = Array.from(
  new Set(Object.values(INTENT_LEXICONS).flatMap((l) => l.lotoDone))
);

export const WRITE_CONFIRM_REGEX = buildPhraseRegex(ALL_YES_TERMS);
export const NO_CORRECTION_REGEX = buildPhraseRegex(ALL_NO_TERMS);
export const LOTO_DONE_REGEX = buildPhraseRegex(ALL_LOTO_DONE_TERMS);

export const PODUNGA_EXACT_ONLY_REGEX = /^(?:ok\s+podunga|sari\s+podunga|podunga)[.!?]*$/i;

// Non-confirm action intents that contain "yes/ok"-like words or are write requests rather than confirmations
const WRITE_REQUEST_NOT_CONFIRM_RE =
  /\b(?:work\s*order|wo)\b.*(?:podunga|pannunga|karo|kijiye|banado|bana\s*do|cheyandi|korun|chahiye|create)|वொர்க்\s*ஆர்டர்|वर्क\s*ऑर्डर|వర్క్\s*ఆర్డర్|ওয়ার্ক\s*অর্ডার/i;

export function stripEstopTerms(text: string): string {
  return text.replace(/\b(e[\s-]*stop|emergency[\s-]*stop|estop)\b/gi, " ");
}

export function matchNegativeOrCorrection(utterance: string): boolean {
  const clean = stripEstopTerms(utterance.trim());
  if (!clean) return false;
  return NO_CORRECTION_REGEX.test(clean);
}

export function matchLotoDone(utterance: string): boolean {
  const clean = utterance.trim();
  if (!clean) return false;
  if (matchNegativeOrCorrection(clean)) return false;
  return LOTO_DONE_REGEX.test(clean);
}

export function matchWriteConfirm(utterance: string): boolean {
  const clean = utterance.trim();
  if (!clean) return false;
  if (matchNegativeOrCorrection(clean)) return false;
  if (WRITE_REQUEST_NOT_CONFIRM_RE.test(clean)) return false;
  const wordCount = clean.split(/\s+/).filter(Boolean).length;
  if (wordCount > 4) return false;
  if (PODUNGA_EXACT_ONLY_REGEX.test(clean)) return true;
  return WRITE_CONFIRM_REGEX.test(clean);
}
