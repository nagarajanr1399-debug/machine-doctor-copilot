import { GoogleGenAI } from "@google/genai";

export const CONFIG = {
  port: Number(process.env.PORT || "3000") || 3000,
  liveModel: process.env.LIVE_MODEL || "gemini-3.8-live",
  textModel: process.env.TEXT_MODEL || "gemini-4-hydrogen",
  embedModel: process.env.EMBED_MODEL || "gemini-embedding-2",
  voiceName: process.env.VOICE_NAME || "Zephyr",
  usdInr: Number(process.env.USD_INR || "88") || 88,
  maxSessionSeconds: 600,
  demoAccessCode: (process.env.DEMO_ACCESS_CODE || "").trim(),
  adminCode: (process.env.ADMIN_CODE || "").trim(),
  useVertex: process.env.USE_VERTEX === "true",
  gcpProject: (process.env.GCP_PROJECT || "").trim(),
  gcpLocation: (process.env.GCP_LOCATION || "us-central1").trim(),
  rateLimitPerMin: Number(process.env.RATE_LIMIT_PER_MIN || "12") || 12,
  maxConcurrentPerIp: Number(process.env.MAX_CONCURRENT_PER_IP || "6") || 6,
  // Rates per 1M tokens (USD) per 02_ARCHITECTURE.md section 7
  ratesUsdPerMillion: {
    audioIn: 3.0,
    audioOut: 12.0,
    textIn: 0.5,
    textOut: 2.0,
    imageIn: 0.5,
  },
};

export function getBackendMode(): "vertex" | "gemini-api" {
  return CONFIG.useVertex && CONFIG.gcpProject ? "vertex" : "gemini-api";
}

let sharedAi: GoogleGenAI | null = null;
let sharedLiveAi: GoogleGenAI | null = null;

export function getGenAI(): GoogleGenAI {
  if (getBackendMode() === "vertex") {
    if (!sharedAi) {
      sharedAi = new GoogleGenAI({
        vertexai: true,
        project: CONFIG.gcpProject,
        location: CONFIG.gcpLocation,
        httpOptions: {
          headers: { "User-Agent": "aistudio-build" },
        },
      });
    }
    return sharedAi;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in environment.");
  }
  if (!sharedAi) {
    sharedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return sharedAi;
}

export function getLiveGenAI(): GoogleGenAI {
  if (getBackendMode() === "vertex") {
    if (!sharedLiveAi) {
      sharedLiveAi = new GoogleGenAI({
        vertexai: true,
        project: CONFIG.gcpProject,
        location: CONFIG.gcpLocation,
        httpOptions: {
          headers: { "User-Agent": "aistudio-build" },
        },
      });
    }
    return sharedLiveAi;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in environment.");
  }
  if (!sharedLiveAi) {
    sharedLiveAi = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return sharedLiveAi;
}
