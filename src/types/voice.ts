export type LanguageOption = "auto" | "te" | "hi" | "en";

export type DetectedLanguage = "te" | "hi" | "en";

export type CategoryType =
  | "scheme"
  | "weather"
  | "emergency"
  | "healthcare"
  | "general";

export type VoiceStage =
  | "idle"
  | "listening"
  | "transcribing"
  | "thinking"
  | "speaking";

export interface VoiceApiResponse {
  detectedLanguage: DetectedLanguage;
  category: CategoryType;
  title: string;
  spokenReply: string;
  details: string[];
  helpline: string;
}

export interface VoiceTurn extends VoiceApiResponse {
  id: string;
  query: string;
  audioUrl?: string;
  timestamp: string;
}
