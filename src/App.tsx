import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  CloudSun,
  HeartPulse,
  Landmark,
  Loader2,
  Mic,
  Phone,
  PhoneCall,
  Send,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  CATEGORY_LABELS,
  DEMO_USE_CASES,
  LANGUAGE_DISPLAY,
  LANGUAGE_OPTIONS,
  UI_COPY,
} from "./data/presets";
import type {
  CategoryType,
  DetectedLanguage,
  LanguageOption,
  VoiceApiResponse,
  VoiceStage,
  VoiceTurn,
} from "./types/voice";

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const base64 = result.includes(",") ? result.split(",")[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error("Could not read audio recording."));
    reader.readAsDataURL(blob);
  });
}

function encodeMonoWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return new Blob([buffer], { type: "audio/wav" });
}

async function prepareAudioForTranscribe(
  blob: Blob
): Promise<{ audioBase64: string; mimeType: string }> {
  try {
    const arrayBuf = await blob.arrayBuffer();
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) {
      return {
        audioBase64: await blobToBase64(blob),
        mimeType: blob.type || "audio/webm",
      };
    }

    const ctx = new AudioCtx();
    try {
      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
      const targetRate = 16000;
      const frameCount = Math.max(1, Math.floor(decoded.duration * targetRate));
      const offline = new OfflineAudioContext(1, frameCount, targetRate);
      const source = offline.createBufferSource();
      source.buffer = decoded;
      source.connect(offline.destination);
      source.start(0);
      const rendered = await offline.startRendering();
      const wavBlob = encodeMonoWav(rendered.getChannelData(0), targetRate);
      return {
        audioBase64: await blobToBase64(wavBlob),
        mimeType: "audio/wav",
      };
    } finally {
      await ctx.close().catch(() => undefined);
    }
  } catch {
    return {
      audioBase64: await blobToBase64(blob),
      mimeType: blob.type || "audio/webm",
    };
  }
}

interface BrowserSpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: (() => void) | null;
}

function base64ToWavUrl(base64: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: "audio/wav" });
  return URL.createObjectURL(blob);
}

function getCategoryIcon(category: CategoryType) {
  switch (category) {
    case "scheme":
      return Landmark;
    case "weather":
      return CloudSun;
    case "emergency":
      return PhoneCall;
    case "healthcare":
      return HeartPulse;
    default:
      return Volume2;
  }
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export default function App() {
  const [language, setLanguage] = useState<LanguageOption>("auto");
  const [stage, setStage] = useState<VoiceStage>("idle");
  const [textInput, setTextInput] = useState("");
  const [activeTurn, setActiveTurn] = useState<VoiceTurn | null>(null);
  const [history, setHistory] = useState<VoiceTurn[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [micLevel, setMicLevel] = useState(0);
  const [isAudioLoading, setIsAudioLoading] = useState(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState("");

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const createdUrlsRef = useRef<string[]>([]);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const liveTranscriptRef = useRef("");

  const copy = UI_COPY[language];

  useEffect(() => {
    return () => {
      stopRecordingResources();
      stopAudioPlayback();
      for (const url of createdUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
    };
  }, []);

  function stopRecordingResources() {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
    if (timerIntervalRef.current !== null) {
      window.clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => undefined);
      audioContextRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setMicLevel(0);
    setRecordingSeconds(0);
  }

  function stopAudioPlayback() {
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.currentTime = 0;
      audioElRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsPlayingAudio(false);
    setStage((prev) => (prev === "speaking" ? "idle" : prev));
  }

  function speakWithBrowserFallback(text: string, lang: DetectedLanguage) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setIsPlayingAudio(false);
      setStage("idle");
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang =
      lang === "te" ? "te-IN" : lang === "hi" ? "hi-IN" : "en-IN";
    utterance.rate = 0.95;

    utterance.onstart = () => {
      setIsPlayingAudio(true);
      setStage("speaking");
    };
    utterance.onend = () => {
      setIsPlayingAudio(false);
      setStage("idle");
    };
    utterance.onerror = () => {
      setIsPlayingAudio(false);
      setStage("idle");
    };

    window.speechSynthesis.speak(utterance);
  }

  async function playAudioUrl(
    url: string,
    fallbackText: string,
    lang: DetectedLanguage
  ) {
    stopAudioPlayback();
    try {
      const audio = new Audio(url);
      audioElRef.current = audio;
      audio.onplay = () => {
        setIsPlayingAudio(true);
        setStage("speaking");
      };
      audio.onended = () => {
        setIsPlayingAudio(false);
        setStage("idle");
      };
      audio.onerror = () => {
        speakWithBrowserFallback(fallbackText, lang);
      };
      await audio.play();
    } catch {
      // Autoplay blocked or unsupported codec: fall back to SpeechSynthesis
      speakWithBrowserFallback(fallbackText, lang);
    }
  }

  async function synthesizeAndPlay(turn: VoiceTurn) {
    setIsAudioLoading(true);
    try {
      const res = await fetch("/api/voice/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: turn.spokenReply,
          language: turn.detectedLanguage,
        }),
      });

      if (!res.ok) {
        throw new Error("TTS unavailable");
      }

      const data = (await res.json()) as {
        audioBase64?: string | null;
        fallback?: boolean;
      };
      if (!data.audioBase64 || data.fallback) {
        setIsAudioLoading(false);
        speakWithBrowserFallback(turn.spokenReply, turn.detectedLanguage);
        return;
      }

      const wavUrl = base64ToWavUrl(data.audioBase64);
      createdUrlsRef.current.push(wavUrl);

      setActiveTurn((prev) =>
        prev && prev.id === turn.id ? { ...prev, audioUrl: wavUrl } : prev
      );
      setHistory((prev) =>
        prev.map((item) =>
          item.id === turn.id ? { ...item, audioUrl: wavUrl } : item
        )
      );

      setIsAudioLoading(false);
      await playAudioUrl(wavUrl, turn.spokenReply, turn.detectedLanguage);
    } catch {
      setIsAudioLoading(false);
      speakWithBrowserFallback(turn.spokenReply, turn.detectedLanguage);
    }
  }

  async function submitQuery(queryText: string) {
    const trimmed = queryText.trim();
    if (!trimmed) return;

    stopAudioPlayback();
    setErrorMessage(null);
    setStage("thinking");

    try {
      const res = await fetch("/api/voice/respond", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: trimmed,
          language,
        }),
      });

      const data = (await res.json()) as VoiceApiResponse & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Could not get a response.");
      }

      const now = new Date();
      const timestamp = now.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });

      const newTurn: VoiceTurn = {
        id: `${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`,
        query: trimmed,
        detectedLanguage: data.detectedLanguage || "en",
        category: data.category || "general",
        title: data.title || "VoiceSeva Guidance",
        spokenReply: data.spokenReply || "",
        details: Array.isArray(data.details) ? data.details : [],
        helpline: data.helpline || "",
        timestamp,
      };

      setActiveTurn(newTurn);
      setHistory((prev) => [newTurn, ...prev].slice(0, 8));
      setStage("idle");

      void synthesizeAndPlay(newTurn);
    } catch (err) {
      setStage("idle");
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Unable to connect right now. Please try again."
      );
    }
  }

  async function handleStartRecording() {
    if (stage === "transcribing" || stage === "thinking") return;

    if (stage === "listening") {
      stopRecordingAndProcess();
      return;
    }

    stopAudioPlayback();
    setErrorMessage(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMessage(
        "Microphone recording is not supported in this browser. Please type your question below or tap a topic."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const preferredTypes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg",
      ];
      const supportedMime = preferredTypes.find(
        (type) =>
          typeof MediaRecorder !== "undefined" &&
          MediaRecorder.isTypeSupported(type)
      );

      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        const mimeType = recorder.mimeType || "audio/webm";
        const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });
        const browserSpeechFallback = liveTranscriptRef.current.trim();
        stopRecordingResources();
        setLiveTranscript("");

        if (audioBlob.size < 400 && !browserSpeechFallback) {
          setStage("idle");
          setErrorMessage(
            "No speech detected. Please tap the microphone and speak clearly."
          );
          return;
        }

        setStage("transcribing");
        try {
          let transcript = "";
          const useBrowserSpeechDirectly =
            language !== "auto" && browserSpeechFallback.length >= 2;

          if (useBrowserSpeechDirectly) {
            transcript = browserSpeechFallback;
          } else if (audioBlob.size >= 400) {
            const prepared = await prepareAudioForTranscribe(audioBlob);
            const transRes = await fetch("/api/voice/transcribe", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                audioBase64: prepared.audioBase64,
                mimeType: prepared.mimeType,
                languageHint: language,
              }),
            });

            if (transRes.ok) {
              const transData = (await transRes.json()) as {
                text?: string;
                error?: string;
              };
              transcript = (transData.text || "").trim();
            } else if (!browserSpeechFallback) {
              const errData = (await transRes.json().catch(() => ({}))) as {
                error?: string;
              };
              throw new Error(errData.error || "Could not transcribe audio.");
            }
          }

          const finalTranscript = transcript || browserSpeechFallback;
          if (!finalTranscript) {
            setStage("idle");
            setErrorMessage(
              "Could not catch any words. Please try speaking closer to the microphone or type your question."
            );
            return;
          }

          setTextInput(finalTranscript);
          await submitQuery(finalTranscript);
        } catch (err) {
          if (browserSpeechFallback) {
            setTextInput(browserSpeechFallback);
            await submitQuery(browserSpeechFallback);
            return;
          }
          setStage("idle");
          setErrorMessage(
            err instanceof Error
              ? err.message
              : "Speech recognition failed. Please try again."
          );
        }
      };

      // Live browser SpeechRecognition preview & offline backup
      liveTranscriptRef.current = "";
      setLiveTranscript("");
      try {
        const SpeechRec =
          (
            window as unknown as {
              SpeechRecognition?: new () => BrowserSpeechRecognition;
              webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
            }
          ).SpeechRecognition ||
          (
            window as unknown as {
              webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
            }
          ).webkitSpeechRecognition;

        if (SpeechRec) {
          const rec = new SpeechRec();
          rec.continuous = true;
          rec.interimResults = true;
          rec.lang =
            language === "te"
              ? "te-IN"
              : language === "hi"
                ? "hi-IN"
                : "en-IN";
          rec.onresult = (event) => {
            let combined = "";
            for (let i = 0; i < event.results.length; i++) {
              combined += event.results[i][0].transcript + " ";
            }
            const trimmedLive = combined.trim();
            liveTranscriptRef.current = trimmedLive;
            setLiveTranscript(trimmedLive);
          };
          rec.onerror = () => {
            // Non-blocking: MediaRecorder transcription remains primary
          };
          rec.start();
          recognitionRef.current = rec;
        }
      } catch {
        // Non-blocking fallback
      }

      // Live microphone volume visualization
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioContextRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          const dataArray = new Uint8Array(analyser.frequencyBinCount);

          const updateLevel = () => {
            analyser.getByteFrequencyData(dataArray);
            let sum = 0;
            for (let i = 0; i < dataArray.length; i++) {
              sum += dataArray[i];
            }
            const avg = sum / dataArray.length;
            setMicLevel(Math.min(1, avg / 75));
            rafRef.current = window.requestAnimationFrame(updateLevel);
          };
          updateLevel();
        }
      } catch {
        // Non-critical visualization
      }

      setRecordingSeconds(0);
      timerIntervalRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => {
          if (prev >= 29) {
            stopRecordingAndProcess();
            return 30;
          }
          return prev + 1;
        });
      }, 1000);

      recorder.start();
      setStage("listening");
    } catch {
      stopRecordingResources();
      setStage("idle");
      setErrorMessage(
        "Microphone access was blocked or unavailable. Please allow microphone permission, or type your question below."
      );
    }
  }

  function stopRecordingAndProcess() {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state === "recording") {
      recorder.stop();
    }
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    if (stage === "listening") {
      stopRecordingAndProcess();
      return;
    }
    if (stage === "transcribing" || stage === "thinking") return;
    void submitQuery(textInput);
  }

  function handleSelectTopic(topicId: string) {
    const found = DEMO_USE_CASES.find((item) => item.id === topicId);
    if (!found) return;
    const sample = found.sampleQuery[language];
    setTextInput(sample);
    void submitQuery(sample);
  }

  function handleNewQuery() {
    stopAudioPlayback();
    if (stage === "listening") {
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state === "recording") {
        recorder.onstop = () => {
          stopRecordingResources();
          setStage("idle");
        };
        recorder.stop();
      }
    }
    setActiveTurn(null);
    setTextInput("");
    setErrorMessage(null);
    setStage("idle");
    inputRef.current?.focus();
  }

  function handleReplayTurn(turn: VoiceTurn) {
    setActiveTurn(turn);
    setTextInput(turn.query);
    if (turn.audioUrl) {
      void playAudioUrl(turn.audioUrl, turn.spokenReply, turn.detectedLanguage);
    } else {
      void synthesizeAndPlay(turn);
    }
  }

  const isBusy = stage === "transcribing" || stage === "thinking";
  const ringScale = 1 + micLevel * 0.28;

  return (
    <div className="min-h-screen bg-[#F7F8F6] text-[#131C18] flex flex-col">
      {/* Top Bar Contract: 1-line brand wordmark — 4 concise single-line nav links — 1 primary action */}
      <header className="sticky top-0 z-30 h-14 bg-[#F7F8F6]/90 backdrop-blur-md border-b border-stone-200/80">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          <a
            href="#assistant"
            className="text-lg font-bold tracking-tight text-[#131C18] whitespace-nowrap shrink-0"
          >
            VoiceSeva
          </a>

          <nav
            aria-label="Demo Topics"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-stone-600"
          >
            {DEMO_USE_CASES.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTopic(item.id)}
                disabled={isBusy}
                className="hover:text-[#0D6E5E] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                {item.category === "scheme"
                  ? "Schemes"
                  : item.category === "weather"
                    ? "Weather"
                    : item.category === "emergency"
                      ? "Emergency"
                      : "Health"}
              </button>
            ))}
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleNewQuery}
              className="min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#0D6E5E] hover:bg-[#0A594C] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D6E5E]/50"
            >
              {copy.newQuery}
            </button>
          </div>
        </div>
      </header>

      {/* Main Single-Page Voice Workspace */}
      <main
        id="assistant"
        className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10"
      >
        {/* Clean Editorial Intro */}
        <div className="mb-6 sm:mb-8 max-w-2xl">
          <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#131C18] [text-wrap:balance]">
            {copy.headline}
          </h1>
          <p className="mt-2 text-sm sm:text-base text-stone-600 leading-relaxed">
            {copy.subtitle}
          </p>
        </div>

        {/* 2-Column Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Microphone Console */}
          <section
            aria-label="Voice input console"
            className="lg:col-span-5 bg-white border border-stone-200/90 rounded-2xl p-6 sm:p-8"
          >
            {/* Language Switcher */}
            <div
              role="group"
              aria-label="Select language"
              className="grid grid-cols-4 gap-1 p-1 bg-stone-100 rounded-xl"
            >
              {LANGUAGE_OPTIONS.map((opt) => {
                const active = language === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLanguage(opt.id)}
                    aria-pressed={active}
                    className={`min-h-[44px] px-2 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D6E5E]/40 ${
                      active
                        ? "bg-white text-[#131C18] shadow-xs font-semibold"
                        : "text-stone-600 hover:text-[#131C18]"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Dominant Microphone Anchor */}
            <div className="py-8 sm:py-10 flex flex-col items-center text-center">
              <div className="relative flex items-center justify-center">
                {stage === "listening" && (
                  <span
                    aria-hidden="true"
                    style={{ transform: `scale(${ringScale})` }}
                    className="absolute inset-0 rounded-full bg-[#B91C1C]/20 transition-transform duration-100 pointer-events-none mic-ring"
                  />
                )}

                <button
                  type="button"
                  onClick={handleStartRecording}
                  disabled={isBusy}
                  aria-label={
                    stage === "listening"
                      ? "Stop recording and send"
                      : "Start speaking"
                  }
                  className={`relative z-10 w-32 h-32 min-w-[128px] min-h-[128px] rounded-full flex flex-col items-center justify-center gap-1.5 transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0D6E5E]/35 active:scale-[0.97] disabled:opacity-70 disabled:cursor-not-allowed ${
                    stage === "listening"
                      ? "bg-[#B91C1C] hover:bg-[#991B1B] text-white shadow-lg shadow-red-900/20"
                      : isBusy
                        ? "bg-stone-800 text-white"
                        : "bg-[#0D6E5E] hover:bg-[#0A594C] text-white shadow-lg shadow-emerald-950/15"
                  }`}
                >
                  {stage === "listening" ? (
                    <>
                      <Square className="w-8 h-8 fill-current" />
                      <span className="font-mono text-xs font-semibold tabular-nums">
                        {formatDuration(recordingSeconds)}
                      </span>
                    </>
                  ) : isBusy ? (
                    <Loader2 className="w-9 h-9 animate-spin" />
                  ) : (
                    <Mic className="w-10 h-10" />
                  )}
                </button>
              </div>

              <p className="mt-5 text-sm sm:text-base font-semibold text-[#131C18]">
                {stage === "listening"
                  ? copy.listeningLabel
                  : stage === "transcribing"
                    ? copy.transcribingLabel
                    : stage === "thinking"
                      ? copy.thinkingLabel
                      : stage === "speaking"
                        ? copy.speakingLabel
                        : copy.tapToSpeak}
              </p>

              <p className="mt-1.5 text-xs text-stone-500">
                Telugu (తెలుగు) · Hindi (हिन्दी) · English
              </p>

              {stage === "listening" && liveTranscript && (
                <p className="mt-3 text-xs sm:text-sm text-stone-700 bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2 max-w-full break-words">
                  “{liveTranscript}”
                </p>
              )}
            </div>

            <div className="border-t border-stone-200/80 pt-5">
              <form onSubmit={handleFormSubmit} className="flex gap-2">
                <input
                  ref={inputRef}
                  type="text"
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  placeholder={copy.inputPlaceholder}
                  aria-label="Type your question"
                  disabled={isBusy}
                  className="flex-1 min-w-0 min-h-[44px] px-3.5 py-2.5 text-sm bg-stone-50 border border-stone-200 rounded-xl text-[#131C18] placeholder:text-stone-400 focus:outline-none focus:bg-white focus:border-[#0D6E5E] transition-colors"
                />
                <button
                  type="submit"
                  disabled={isBusy || !textInput.trim()}
                  className="min-h-[44px] px-4 py-2.5 bg-[#131C18] hover:bg-stone-800 disabled:bg-stone-300 text-white text-sm font-semibold rounded-xl flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
                >
                  <Send className="w-4 h-4" />
                  <span>{copy.askButton}</span>
                </button>
              </form>
            </div>
          </section>

          {/* Right Column: Response Area & Demo Use Cases */}
          <div className="lg:col-span-7 space-y-6">
            {/* Error Banner */}
            {errorMessage && (
              <div
                role="alert"
                className="bg-red-50 border border-red-200 rounded-2xl p-4 flex items-start gap-3 text-red-900"
              >
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-[#B91C1C]" />
                <div className="text-sm leading-relaxed flex-1">
                  {errorMessage}
                </div>
              </div>
            )}

            {/* Response Card */}
            <section
              aria-label="VoiceSeva response"
              aria-live="polite"
              className="bg-white border border-stone-200/90 rounded-2xl p-6 sm:p-8"
            >
              {isBusy ? (
                <div className="py-8 flex flex-col items-start gap-3">
                  <div className="flex items-center gap-2.5 text-sm font-semibold text-[#0D6E5E]">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>
                      {stage === "transcribing"
                        ? copy.transcribingLabel
                        : copy.thinkingLabel}
                    </span>
                  </div>
                  <p className="text-sm text-stone-500">
                    {textInput ? `"${textInput}"` : "Listening to your audio..."}
                  </p>
                </div>
              ) : activeTurn ? (
                <div>
                  {/* Clean Unboxed Metadata Line (No Pill Enclosures) */}
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-stone-500">
                    <span className="text-[#0D6E5E] font-semibold">
                      {CATEGORY_LABELS[activeTurn.category]?.[
                        activeTurn.detectedLanguage
                      ] || CATEGORY_LABELS[activeTurn.category].en}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{LANGUAGE_DISPLAY[activeTurn.detectedLanguage]}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{activeTurn.timestamp}</span>
                  </div>

                  {/* User Query */}
                  <p className="mt-3 text-sm text-stone-500">
                    <span className="font-medium text-stone-700">
                      {copy.youAsked}:
                    </span>{" "}
                    “{activeTurn.query}”
                  </p>

                  {/* Title & Spoken Answer */}
                  <h2 className="mt-4 text-xl sm:text-2xl font-bold tracking-tight text-[#131C18] [text-wrap:balance]">
                    {activeTurn.title}
                  </h2>

                  <p className="mt-3 text-base sm:text-lg leading-relaxed text-[#1E2A24]">
                    {activeTurn.spokenReply}
                  </p>

                  {/* Voice Playback Controls */}
                  <div className="mt-5 flex flex-wrap items-center gap-3">
                    {isPlayingAudio ? (
                      <button
                        type="button"
                        onClick={stopAudioPlayback}
                        className="min-h-[44px] px-4 py-2 bg-[#B91C1C] hover:bg-[#991B1B] text-white text-sm font-semibold rounded-xl inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <VolumeX className="w-4 h-4" />
                        <span>{copy.stopVoice}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleReplayTurn(activeTurn)}
                        disabled={isAudioLoading}
                        className="min-h-[44px] px-4 py-2 bg-[#0D6E5E] hover:bg-[#0A594C] disabled:opacity-60 text-white text-sm font-semibold rounded-xl inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isAudioLoading ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Volume2 className="w-4 h-4" />
                        )}
                        <span>
                          {isAudioLoading ? copy.loadingVoice : copy.playVoice}
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Structured Action Points */}
                  {activeTurn.details.length > 0 && (
                    <div className="mt-6 pt-6 border-t border-stone-200/80">
                      <h3 className="text-xs font-semibold tracking-wide text-stone-500 mb-3">
                        {copy.keySteps}
                      </h3>
                      <ol className="divide-y divide-stone-100">
                        {activeTurn.details.map((detail, idx) => (
                          <li
                            key={idx}
                            className="py-2.5 flex items-baseline gap-3 text-sm sm:text-base text-[#1E2A24] leading-relaxed"
                          >
                            <span className="font-mono text-xs font-semibold text-stone-400 tabular-nums shrink-0">
                              {String(idx + 1).padStart(2, "0")}.
                            </span>
                            <span>{detail}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}

                  {/* Toll-Free Helpline Callout (when relevant) */}
                  {activeTurn.helpline && (
                    <div className="mt-6 pt-5 border-t border-stone-200/80 flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <div className="text-xs font-medium text-stone-500">
                          {copy.callHelpline}
                        </div>
                        <div className="font-mono text-2xl font-bold text-[#131C18] tabular-nums">
                          {activeTurn.helpline}
                        </div>
                      </div>
                      <a
                        href={`tel:${activeTurn.helpline.replace(/[^0-9+]/g, "")}`}
                        className="min-h-[44px] px-5 py-2.5 bg-[#131C18] hover:bg-stone-800 text-white text-sm font-semibold rounded-xl inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Phone className="w-4 h-4" />
                        <span>Call {activeTurn.helpline}</span>
                      </a>
                    </div>
                  )}
                </div>
              ) : (
                <div className="py-4">
                  <h2 className="text-lg sm:text-xl font-bold text-[#131C18]">
                    {copy.emptyTitle}
                  </h2>
                  <p className="mt-2 text-sm sm:text-base text-stone-600 leading-relaxed max-w-xl">
                    {copy.emptyBody}
                  </p>
                </div>
              )}
            </section>

            {/* 4 Demo Use Cases */}
            <section id="topics" aria-label="Demo topics">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-stone-700">
                  {copy.topicsTitle}
                </h2>
                <span className="text-xs text-stone-500">
                  4 core services
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {DEMO_USE_CASES.map((item) => {
                  const Icon = getCategoryIcon(item.category);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectTopic(item.id)}
                      disabled={isBusy}
                      className="text-left bg-white hover:bg-stone-50/90 border border-stone-200/90 hover:border-[#0D6E5E]/50 rounded-2xl p-4 sm:p-5 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D6E5E]/40 group"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm font-semibold text-[#131C18]">
                          <Icon className="w-4 h-4 text-[#0D6E5E] shrink-0" />
                          <span>{item.label[language]}</span>
                        </div>
                        <ArrowUpRight className="w-4 h-4 text-stone-400 group-hover:text-[#0D6E5E] transition-colors shrink-0" />
                      </div>
                      <p className="mt-2 text-xs sm:text-sm text-stone-600 leading-snug line-clamp-2">
                        {item.sampleQuery[language]}
                      </p>
                      <p className="mt-2.5 text-xs text-stone-400 truncate">
                        {item.hint[language]}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Recent Conversation History */}
            {history.length > 1 && (
              <section
                aria-label="Recent questions"
                className="bg-white border border-stone-200/90 rounded-2xl p-5 sm:p-6"
              >
                <h2 className="text-xs font-semibold text-stone-500 mb-3">
                  {copy.recentTitle}
                </h2>
                <div className="divide-y divide-stone-100">
                  {history.slice(1).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleReplayTurn(item)}
                      className="w-full min-h-[44px] py-3 text-left flex items-center justify-between gap-4 hover:bg-stone-50/80 px-2 -mx-2 rounded-lg transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#131C18] truncate">
                          {item.query}
                        </div>
                        <div className="text-xs text-stone-500 mt-0.5">
                          {item.title} · {LANGUAGE_DISPLAY[item.detectedLanguage]} ·{" "}
                          <span className="tabular-nums">{item.timestamp}</span>
                        </div>
                      </div>
                      <Volume2 className="w-4 h-4 text-stone-400 shrink-0" />
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      </main>

      <footer className="border-t border-stone-200/80 py-5 mt-8">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-stone-500">
          <span>
            VoiceSeva · Rural India Civic & Community Voice Assistant
          </span>
          <span>
            Emergency: 112 · Ambulance: 108 · Health Helpline: 104
          </span>
        </div>
      </footer>
    </div>
  );
}
