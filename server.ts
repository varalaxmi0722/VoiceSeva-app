import "dotenv/config";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import express from "express";
import type { Request, Response } from "express";
import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type FunctionDeclaration,
} from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY_MISSING");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

const getWeatherDeclaration: FunctionDeclaration = {
  name: "getWeather",
  description:
    "Get live current weather and 2-day forecast for a village, town, or district in India.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      location: {
        type: Type.STRING,
        description:
          "The Indian city, town, mandal, or district name in English, e.g. 'Warangal', 'Guntur', 'Patna', 'Jaipur'.",
      },
    },
    required: ["location"],
  },
};

function describeWeatherCode(code: number): string {
  if (code === 0) return "Clear sky";
  if (code <= 3) return "Partly cloudy";
  if (code <= 48) return "Fog or mist";
  if (code <= 57) return "Light drizzle";
  if (code <= 67) return "Rain";
  if (code <= 77) return "Snow or sleet";
  if (code <= 82) return "Rain showers";
  if (code >= 95) return "Thunderstorm";
  return "Cloudy";
}

async function fetchIndianWeather(locationName: string) {
  const cleaned = locationName.replace(/,?\s*india$/i, "").trim() || "Hyderabad";
  const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
    cleaned
  )}&count=3&language=en&format=json`;

  const geoRes = await fetch(geoUrl, { signal: AbortSignal.timeout(5000) });
  if (!geoRes.ok) {
    return { error: "Could not reach weather lookup service." };
  }
  const geoData = (await geoRes.json()) as {
    results?: Array<{
      name: string;
      admin1?: string;
      country_code?: string;
      latitude: number;
      longitude: number;
    }>;
  };

  const indianMatch =
    geoData.results?.find((r) => r.country_code === "IN") ??
    geoData.results?.[0];

  if (!indianMatch) {
    return {
      error: `Could not find coordinates for "${cleaned}". Provide general seasonal rural India weather guidance and advise checking IMD Mausam or Meghdoot app.`,
    };
  }

  const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${indianMatch.latitude}&longitude=${indianMatch.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code&timezone=Asia%2FKolkata&forecast_days=2`;

  const wxRes = await fetch(forecastUrl, { signal: AbortSignal.timeout(5000) });
  if (!wxRes.ok) {
    return { error: "Weather forecast service temporarily unavailable." };
  }
  const wxData = (await wxRes.json()) as {
    current?: {
      temperature_2m: number;
      relative_humidity_2m: number;
      apparent_temperature: number;
      precipitation: number;
      weather_code: number;
      wind_speed_10m: number;
    };
    daily?: {
      time: string[];
      temperature_2m_max: number[];
      temperature_2m_min: number[];
      precipitation_probability_max: number[];
      weather_code: number[];
    };
  };

  return {
    location: `${indianMatch.name}${indianMatch.admin1 ? `, ${indianMatch.admin1}` : ""}`,
    current: wxData.current
      ? {
          condition: describeWeatherCode(wxData.current.weather_code),
          temperatureC: wxData.current.temperature_2m,
          feelsLikeC: wxData.current.apparent_temperature,
          humidityPercent: wxData.current.relative_humidity_2m,
          precipitationMm: wxData.current.precipitation,
          windKmh: wxData.current.wind_speed_10m,
        }
      : null,
    today: wxData.daily
      ? {
          maxC: wxData.daily.temperature_2m_max[0],
          minC: wxData.daily.temperature_2m_min[0],
          rainChancePercent: wxData.daily.precipitation_probability_max[0],
          condition: describeWeatherCode(wxData.daily.weather_code[0]),
        }
      : null,
    tomorrow: wxData.daily
      ? {
          maxC: wxData.daily.temperature_2m_max[1],
          minC: wxData.daily.temperature_2m_min[1],
          rainChancePercent: wxData.daily.precipitation_probability_max[1],
          condition: describeWeatherCode(wxData.daily.weather_code[1]),
        }
      : null,
  };
}

function isLikelyWeatherQuery(query: string): boolean {
  return /(weather|rain|forecast|temp|temperature|heat|cold|storm|cyclone|monsoon|humidity|wind|mausam|barish|varsham|endalu|vathavaranam|వాతావరణ|వర్ష|ఎండ|చలి|గాలి|मौसम|बारिश|वर्षा|तापमान|गर्मी|सर्दी|ठंड|धूप|आंधी)/i.test(
    query
  );
}

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    detectedLanguage: {
      type: Type.STRING,
      description: "Must be exactly one of: 'te', 'hi', or 'en'.",
    },
    category: {
      type: Type.STRING,
      description:
        "Must be exactly one of: 'scheme', 'weather', 'emergency', 'healthcare', or 'general'.",
    },
    title: {
      type: Type.STRING,
      description:
        "Short, clear title in the same language as the reply (max 8 words).",
    },
    spokenReply: {
      type: Type.STRING,
      description:
        "Warm, simple 2 to 4 sentence spoken answer in the user's language (Telugu script for Telugu, Devanagari for Hindi, plain English for English). No markdown, asterisks, or bullet symbols.",
    },
    details: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        "3 to 4 brief, practical action points, eligibility notes, or safety steps in the same language.",
    },
    helpline: {
      type: Type.STRING,
      description:
        "Primary Indian toll-free helpline number if applicable (e.g. '108', '112', '155261', '104'), otherwise empty string ''.",
    },
  },
  required: [
    "detectedLanguage",
    "category",
    "title",
    "spokenReply",
    "details",
    "helpline",
  ],
};

function buildSystemInstruction(languagePref: string): string {
  const langRule =
    languagePref === "te"
      ? "Respond strictly in simple, natural Telugu (తెలుగు script)."
      : languagePref === "hi"
        ? "Respond strictly in simple, natural Hindi (हिन्दी Devanagari script)."
        : languagePref === "en"
          ? "Respond strictly in simple, clear Indian English."
          : "Detect the user's language (Telugu, Hindi, or English) and reply in that exact same language using native script (Telugu script for Telugu, Devanagari for Hindi, English for English). If the query is Romanized Telugu or Hindi, reply in Telugu or Hindi script respectively.";

  return `You are VoiceSeva, a warm, trustworthy, plain-language voice assistant built for citizens and farmers in rural India.

${langRule}

Cover these four civic pillars accurately and practically:
1. Government Schemes ('scheme'): Explain eligibility, benefits, required documents (Aadhaar, bank passbook, ration card, land passbook), and where to apply (CSC / MeeSeva / Grama Sachivalayam / official portal) for schemes like PM-KISAN (₹6,000/year, helpline 155261), Ayushman Bharat PM-JAY (₹5 lakh health cover, helpline 14555), PMFBY crop insurance, MGNREGA, PM Awas Yojana, Rythu Bharosa, and e-Shram.
2. Weather Updates ('weather'): Use live weather data when provided, and include simple farming/daily precautions (irrigation, heat hydration, grain storage, lightning safety).
3. Emergency Contact Guidance ('emergency'): Give immediate calm safety steps first and the right Indian toll-free helpline: 112 (National Emergency), 108 (Ambulance), 100 (Police), 101 (Fire), 1098 (Childline), 181 (Women Helpline), 1077 (District Disaster), 1930 (Cyber Fraud).
4. Basic Healthcare Advice ('healthcare'): Offer safe, practical primary guidance (ORS for dehydration, cool sponge for fever/heatstroke, never tie a tight tourniquet or cut a snakebite—go straight to PHC/hospital via 108), mention ASHA/ANM workers or nearest Primary Health Centre (PHC), helpline 104, and remind the user to consult a doctor for persistent or severe symptoms.

Rules:
- Keep spokenReply concise (2 to 4 clear sentences), warm, respectful, and easy to understand when read aloud.
- Never include markdown formatting (*, **, #) in spokenReply or details.`;
}

async function withRetry<T>(
  fn: () => Promise<T>,
  maxAttempts = 3,
  baseDelayMs = 600
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient503 =
        msg.includes("503") ||
        msg.includes("UNAVAILABLE") ||
        msg.includes("high demand");
      if (!isTransient503 || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, baseDelayMs * attempt));
    }
  }
  throw lastErr;
}

function handleApiError(err: unknown, res: Response) {
  const message = err instanceof Error ? err.message : "Unknown server error";
  console.error("VoiceSeva API error:", err);

  if (message === "GEMINI_API_KEY_MISSING") {
    return res.status(500).json({
      error:
        "Gemini API key is not configured. Please check Settings > Secrets.",
    });
  }
  if (message.includes("PERMISSION_DENIED") || message.includes("API_KEY_INVALID")) {
    return res.status(401).json({
      error:
        "Gemini API key is invalid or unauthorized. Please check Settings > Secrets.",
    });
  }
  if (message.includes("RESOURCE_EXHAUSTED") || message.includes("429")) {
    return res.status(429).json({
      error: "Service is busy right now. Please wait a moment and try again.",
    });
  }
  if (
    message.includes("503") ||
    message.includes("UNAVAILABLE") ||
    message.includes("high demand")
  ) {
    return res.status(503).json({
      error:
        "The AI service is experiencing high demand right now. Please try again in a few seconds.",
    });
  }
  return res.status(500).json({
    error: "Unable to process your request right now. Please try again.",
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "12mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post("/api/voice/transcribe", async (req: Request, res: Response) => {
    try {
      const { audioBase64, mimeType, languageHint } = req.body as {
        audioBase64?: string;
        mimeType?: string;
        languageHint?: string;
      };

      if (!audioBase64 || typeof audioBase64 !== "string") {
        return res.status(400).json({ error: "Audio recording is missing." });
      }

      const cleanMime = (mimeType || "audio/webm").split(";")[0].trim();
      const hintLine =
        languageHint === "te"
          ? "The speaker is likely speaking Telugu."
          : languageHint === "hi"
            ? "The speaker is likely speaking Hindi."
            : languageHint === "en"
              ? "The speaker is likely speaking English."
              : "The speaker is speaking Telugu, Hindi, or English.";

      const ai = getAiClient();
      const transcribePrompt = `${hintLine} Listen carefully to the audio. If there is human speech, set hasSpeech to true and transcribe the spoken words verbatim in their native script (Telugu script for Telugu, Devanagari for Hindi, Latin for English). If there is only silence, static, or noise with no spoken words, set hasSpeech to false and text to "".`;

      let transcribedText = "";
      let succeeded = false;
      let lastErr: unknown;

      // Try gemini-3.1-flash-lite first (with retry for transient 503 spikes), then gemini-4-hydrogen
      for (const candidateModel of [
        "gemini-3.1-flash-lite",
        "gemini-4-hydrogen",
      ] as const) {
        if (succeeded) break;
        try {
          const resModel = await withRetry(
            () =>
              ai.models.generateContent({
                model: candidateModel,
                contents: [
                  {
                    role: "user",
                    parts: [
                      {
                        inlineData: {
                          mimeType: cleanMime,
                          data: audioBase64,
                        },
                      },
                      { text: transcribePrompt },
                    ],
                  },
                ],
                config: {
                  thinkingConfig: {
                    thinkingLevel:
                      candidateModel === "gemini-3.1-flash-lite"
                        ? ThinkingLevel.MINIMAL
                        : ThinkingLevel.LOW,
                  },
                  responseMimeType: "application/json",
                  responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                      hasSpeech: { type: Type.BOOLEAN },
                      text: { type: Type.STRING },
                    },
                    required: ["hasSpeech", "text"],
                  },
                },
              }),
            candidateModel === "gemini-3.1-flash-lite" ? 3 : 1,
            600
          );

          const raw = (resModel.text ?? "").trim();
          if (raw) {
            const cleaned = raw
              .replace(/^```json\s*/i, "")
              .replace(/```$/, "")
              .trim();
            try {
              const parsed = JSON.parse(cleaned) as {
                hasSpeech?: boolean;
                text?: string;
              };
              transcribedText = parsed.hasSpeech
                ? (parsed.text ?? "").trim()
                : "";
            } catch {
              transcribedText = cleaned;
            }
          }
          succeeded = true;
        } catch (err) {
          lastErr = err;
          console.warn(
            `Transcribe failed on ${candidateModel}:`,
            err instanceof Error ? err.message : err
          );
        }
      }

      if (!succeeded) {
        return handleApiError(lastErr, res);
      }

      return res.json({ text: transcribedText });
    } catch (err) {
      return handleApiError(err, res);
    }
  });

  app.post("/api/voice/respond", async (req: Request, res: Response) => {
    try {
      const { query, language = "auto" } = req.body as {
        query?: string;
        language?: string;
      };

      const trimmedQuery = typeof query === "string" ? query.trim() : "";
      if (!trimmedQuery) {
        return res.status(400).json({ error: "Please speak or enter a question." });
      }
      if (trimmedQuery.length > 1500) {
        return res
          .status(400)
          .json({ error: "Question is too long. Please keep it brief." });
      }

      const ai = getAiClient();
      const systemInstruction = buildSystemInstruction(language);

      const generateStructuredReply = async (
        modelName: "gemini-4-hydrogen" | "gemini-3.1-flash-lite"
      ): Promise<string> => {
        const thinkingLevel =
          modelName === "gemini-3.1-flash-lite"
            ? ThinkingLevel.MINIMAL
            : ThinkingLevel.LOW;

        if (isLikelyWeatherQuery(trimmedQuery)) {
          const turn1 = await withRetry(() =>
            ai.models.generateContent({
              model: modelName,
              contents: [
                {
                  role: "user",
                  parts: [
                    {
                      text: `${trimmedQuery}\n(If a place in India is mentioned, call getWeather with the English location name. If no specific place is mentioned, call getWeather for 'Hyderabad' or 'New Delhi' as a regional reference and mention that the user can name their village or district.)`,
                    },
                  ],
                },
              ],
              config: {
                systemInstruction,
                tools: [{ functionDeclarations: [getWeatherDeclaration] }],
                thinkingConfig: { thinkingLevel },
              },
            })
          );

          const prevContent = turn1.candidates?.[0]?.content;
          const weatherCall = turn1.functionCalls?.find(
            (fc: { name?: string }) => fc.name === "getWeather"
          );

          if (prevContent && weatherCall) {
            const locArg =
              typeof weatherCall.args?.location === "string"
                ? weatherCall.args.location
                : "Hyderabad";
            const weatherData = await fetchIndianWeather(locArg);

            const turn2 = await withRetry(() =>
              ai.models.generateContent({
                model: modelName,
                contents: [
                  { role: "user", parts: [{ text: trimmedQuery }] },
                  prevContent,
                  {
                    role: "user",
                    parts: [
                      {
                        functionResponse: {
                          id: weatherCall.id,
                          name: "getWeather",
                          response: weatherData,
                        },
                      },
                    ],
                  },
                ],
                config: {
                  systemInstruction,
                  thinkingConfig: { thinkingLevel },
                  responseMimeType: "application/json",
                  responseSchema: RESPONSE_SCHEMA,
                },
              })
            );
            return (turn2.text ?? "").trim();
          }
        }

        const directResponse = await withRetry(() =>
          ai.models.generateContent({
            model: modelName,
            contents: trimmedQuery,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel },
              responseMimeType: "application/json",
              responseSchema: RESPONSE_SCHEMA,
            },
          })
        );
        return (directResponse.text ?? "").trim();
      };

      let finalJsonText = "";
      try {
        finalJsonText = await generateStructuredReply("gemini-4-hydrogen");
      } catch (primaryErr) {
        console.warn("Respond fallback to gemini-3.1-flash-lite:", primaryErr);
        finalJsonText = await generateStructuredReply("gemini-3.1-flash-lite");
      }

      if (!finalJsonText) {
        return res
          .status(502)
          .json({ error: "No response received from VoiceSeva assistant." });
      }

      const cleanedJson = finalJsonText
        .replace(/^```json\s*/i, "")
        .replace(/```$/, "")
        .trim();
      const parsed = JSON.parse(cleanedJson);
      return res.json(parsed);
    } catch (err) {
      return handleApiError(err, res);
    }
  });

  app.post("/api/voice/speak", async (req: Request, res: Response) => {
    try {
      const { text, language } = req.body as {
        text?: string;
        language?: string;
      };

      const cleanText = typeof text === "string" ? text.trim() : "";
      if (!cleanText) {
        return res.status(400).json({ error: "Text is required for speech." });
      }

      const style =
        language === "te"
          ? "Warm, patient, respectful community helper speaking clearly in Telugu"
          : language === "hi"
            ? "Warm, patient, respectful community helper speaking clearly in Hindi"
            : "Warm, patient, respectful community helper speaking clearly in Indian English";

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(500).json({
          error:
            "Gemini API key is not configured. Please check Settings > Secrets.",
        });
      }

      const ttsAi = new GoogleGenAI({
        apiKey,
        apiVersion: "v1beta",
        httpOptions: {
          headers: {
            "User-Agent": "aistudio-build",
          },
        },
      });

      const ttsResponse = await withRetry(() =>
        ttsAi.models.generateContent({
          model: "gemini-3.8-flash-lite-tts",
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: cleanText,
                  speechMetadata: { style },
                },
              ],
            },
          ],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: "Kore" },
              },
            },
          },
        })
      );

      const audioBase64 =
        ttsResponse.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

      if (!audioBase64) {
        return res.json({ audioBase64: null, fallback: true });
      }

      return res.json({
        audioBase64,
        mimeType: "audio/wav",
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (
        msg.includes("NOT_FOUND") ||
        msg.includes("404") ||
        msg.includes("not supported") ||
        msg.includes("400") ||
        msg.includes("503") ||
        msg.includes("UNAVAILABLE") ||
        msg.includes("429")
      ) {
        return res.json({ audioBase64: null, fallback: true });
      }
      return handleApiError(err, res);
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*splat}", (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, "index.html");
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Build files not found.");
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`VoiceSeva server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
