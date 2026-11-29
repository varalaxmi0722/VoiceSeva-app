import type { CategoryType, LanguageOption } from "../types/voice";

export interface DemoUseCase {
  id: string;
  category: Exclude<CategoryType, "general">;
  label: Record<LanguageOption, string>;
  sampleQuery: Record<LanguageOption, string>;
  hint: Record<LanguageOption, string>;
}

export const LANGUAGE_OPTIONS: Array<{
  id: LanguageOption;
  label: string;
  shortLabel: string;
}> = [
  { id: "auto", label: "Auto", shortLabel: "Auto" },
  { id: "te", label: "తెలుగు", shortLabel: "తెలుగు" },
  { id: "hi", label: "हिन्दी", shortLabel: "हिन्दी" },
  { id: "en", label: "English", shortLabel: "EN" },
];

export const CATEGORY_LABELS: Record<
  CategoryType,
  Record<"te" | "hi" | "en", string>
> = {
  scheme: {
    te: "ప్రభుత్వ పథకం",
    hi: "सरकारी योजना",
    en: "Government Scheme",
  },
  weather: {
    te: "వాతావరణం",
    hi: "मौसम अपडेट",
    en: "Weather Update",
  },
  emergency: {
    te: "అత్యవసర సహాయం",
    hi: "आपातकालीन मदद",
    en: "Emergency Guidance",
  },
  healthcare: {
    te: "ప్రాథమిక ఆరోగ్యం",
    hi: "प्राथमिक स्वास्थ्य",
    en: "Basic Healthcare",
  },
  general: {
    te: "సహాయం",
    hi: "सहायता",
    en: "General Guidance",
  },
};

export const LANGUAGE_DISPLAY: Record<"te" | "hi" | "en", string> = {
  te: "తెలుగు",
  hi: "हिन्दी",
  en: "English",
};

export const DEMO_USE_CASES: DemoUseCase[] = [
  {
    id: "scheme",
    category: "scheme",
    label: {
      auto: "Government Schemes",
      te: "ప్రభుత్వ పథకాలు",
      hi: "सरकारी योजनाएं",
      en: "Government Schemes",
    },
    sampleQuery: {
      auto: "PM-KISAN డబ్బులు ఎప్పుడు వస్తాయి, అర్హత ఏమిటి?",
      te: "PM-KISAN డబ్బులు ఎప్పుడు వస్తాయి, అర్హత ఏమిటి?",
      hi: "पीएम-किसान योजना की पात्रता और आवेदन कैसे करें?",
      en: "How can a small farmer apply for PM-KISAN and Ayushman Bharat?",
    },
    hint: {
      auto: "PM-KISAN · Ayushman Bharat · Crop Insurance",
      te: "పీఎం-కిసాన్ · ఆయుష్మాన్ భారత్ · పంట బీమా",
      hi: "पीएम-किसान · आयुष्मान भारत · फसल बीमा",
      en: "PM-KISAN · Ayushman Bharat · Crop Insurance",
    },
  },
  {
    id: "weather",
    category: "weather",
    label: {
      auto: "Weather Updates",
      te: "వాతావరణ సమాచారం",
      hi: "मौसम की जानकारी",
      en: "Weather Updates",
    },
    sampleQuery: {
      auto: "आज जयपुर का मौसम कैसा रहेगा और खेती के लिए क्या सावधानी रखें?",
      te: "వరంగల్‌లో ఈరోజు వాతావరణం ఎలా ఉంది, పంటలకు ఏ జాగ్రత్తలు తీసుకోవాలి?",
      hi: "आज जयपुर का मौसम कैसा रहेगा और खेती के लिए क्या सावधानी रखें?",
      en: "What is today's weather in Guntur and any farm precautions?",
    },
    hint: {
      auto: "Live forecast · Rain alerts · Crop protection",
      te: "నేటి వాతావరణం · వర్ష సూచన · పంట రక్షణ",
      hi: "आज का मौसम · बारिश अलर्ट · फसल सुरक्षा",
      en: "Live forecast · Rain alerts · Crop protection",
    },
  },
  {
    id: "emergency",
    category: "emergency",
    label: {
      auto: "Emergency Contacts",
      te: "అత్యవసర నంబర్లు",
      hi: "आपातकालीन नंबर",
      en: "Emergency Contacts",
    },
    sampleQuery: {
      auto: "What are the emergency numbers for ambulance, police, and fire in India?",
      te: "అత్యవసర పరిస్థితిలో అంబులెన్స్, పోలీస్, ఫైర్ నంబర్లు ఏమిటి?",
      hi: "आपात स्थिति में एम्बुलेंस, पुलिस और महिला हेल्पलाइन नंबर क्या हैं?",
      en: "What are the emergency numbers for ambulance, police, and fire in India?",
    },
    hint: {
      auto: "112 Emergency · 108 Ambulance · 100 Police",
      te: "112 ఎమర్జెన్సీ · 108 అంబులెన్స్ · 100 పోలీస్",
      hi: "112 इमरजेंसी · 108 एम्बुलेंस · 100 पुलिस",
      en: "112 Emergency · 108 Ambulance · 100 Police",
    },
  },
  {
    id: "healthcare",
    category: "healthcare",
    label: {
      auto: "Basic Healthcare",
      te: "ప్రాథమిక ఆరోగ్యం",
      hi: "प्राथमिक स्वास्थ्य सलाह",
      en: "Basic Healthcare",
    },
    sampleQuery: {
      auto: "పిల్లలకు జ్వరం మరియు డీహైడ్రేషన్ ఉంటే ఏమి చేయాలి?",
      te: "పిల్లలకు జ్వరం మరియు డీహైడ్రేషన్ ఉంటే ఏమి చేయాలి?",
      hi: "गर्मी में लू लगने या बुखार आने पर प्राथमिक देखभाल कैसे करें?",
      en: "What first-aid steps should we take for fever and dehydration at home?",
    },
    hint: {
      auto: "Fever & ORS · Heatstroke · Nearest PHC & 104",
      te: "జ్వరం & ORS · వడదెబ్బ · సమీప PHC & 104",
      hi: "बुखार और ORS · लू से बचाव · नजदीकी PHC & 104",
      en: "Fever & ORS · Heatstroke · Nearest PHC & 104",
    },
  },
];

export const UI_COPY: Record<
  LanguageOption,
  {
    headline: string;
    subtitle: string;
    tapToSpeak: string;
    listeningLabel: string;
    transcribingLabel: string;
    thinkingLabel: string;
    speakingLabel: string;
    inputPlaceholder: string;
    askButton: string;
    newQuery: string;
    emptyTitle: string;
    emptyBody: string;
    topicsTitle: string;
    playVoice: string;
    stopVoice: string;
    loadingVoice: string;
    youAsked: string;
    keySteps: string;
    callHelpline: string;
    recentTitle: string;
  }
> = {
  auto: {
    headline: "Voice help in Telugu, Hindi, and English",
    subtitle:
      "Tap the microphone and speak naturally about schemes, weather, emergencies, or health.",
    tapToSpeak: "Tap microphone to speak",
    listeningLabel: "Listening — tap again to send",
    transcribingLabel: "Converting speech to text...",
    thinkingLabel: "Finding clear guidance...",
    speakingLabel: "Speaking reply aloud",
    inputPlaceholder: "Or type your question in Telugu, Hindi, or English...",
    askButton: "Ask",
    newQuery: "New Query",
    emptyTitle: "Ready when you are",
    emptyBody:
      "Press the green microphone button to speak, or select any topic below to hear an instant voice and text demonstration.",
    topicsTitle: "Try a topic",
    playVoice: "Play voice",
    stopVoice: "Stop voice",
    loadingVoice: "Preparing voice...",
    youAsked: "You asked",
    keySteps: "Key steps",
    callHelpline: "Toll-free helpline",
    recentTitle: "Recent questions",
  },
  te: {
    headline: "తెలుగు, హిందీ, ఇంగ్లీష్‌లో వాయిస్ సహాయం",
    subtitle:
      "ప్రభుత్వ పథకాలు, వాతావరణం, అత్యవసర నంబర్లు లేదా ఆరోగ్య సలహా కోసం మైక్రోఫోన్ నొక్కి మాట్లాడండి.",
    tapToSpeak: "మాట్లాడటానికి మైక్ నొక్కండి",
    listeningLabel: "వింటోంది — పంపడానికి మళ్లీ నొక్కండి",
    transcribingLabel: "మాటను టెక్స్ట్‌గా మారుస్తోంది...",
    thinkingLabel: "సమాధానం సిద్ధం చేస్తోంది...",
    speakingLabel: "సమాధానం వినిపిస్తోంది",
    inputPlaceholder: "లేదా మీ ప్రశ్నను ఇక్కడ టైప్ చేయండి...",
    askButton: "అడగండి",
    newQuery: "కొత్త ప్రశ్న",
    emptyTitle: "సహాయానికి సిద్ధంగా ఉంది",
    emptyBody:
      "మాట్లాడటానికి మైక్రోఫోన్ బటన్ నొక్కండి, లేదా కింది అంశాలలో ఒకదాన్ని ఎంచుకోండి.",
    topicsTitle: "ఈ అంశాలను ప్రయత్నించండి",
    playVoice: "వాయిస్ వినండి",
    stopVoice: "ఆపండి",
    loadingVoice: "వాయిస్ సిద్ధమవుతోంది...",
    youAsked: "మీ ప్రశ్న",
    keySteps: "ముఖ్యమైన సూచనలు",
    callHelpline: "టోల్-ఫ్రీ హెల్ప్‌లైన్",
    recentTitle: "గత ప్రశ్నలు",
  },
  hi: {
    headline: "तेलुगु, हिंदी और अंग्रेजी में वॉयस सहायता",
    subtitle:
      "सरकारी योजनाओं, मौसम, आपातकालीन नंबर या स्वास्थ्य सलाह के लिए माइक दबाकर बोलें।",
    tapToSpeak: "बोलने के लिए माइक दबाएं",
    listeningLabel: "सुन रहा है — भेजने के लिए फिर दबाएं",
    transcribingLabel: "आवाज़ को लिखा जा रहा है...",
    thinkingLabel: "सही जानकारी ढूंढी जा रही है...",
    speakingLabel: "जवाब सुनाया जा रहा है",
    inputPlaceholder: "या अपना सवाल यहाँ लिखें...",
    askButton: "पूछें",
    newQuery: "नया सवाल",
    emptyTitle: "सहायता के लिए तैयार",
    emptyBody:
      "बोलने के लिए हरा माइक बटन दबाएं, या नीचे दिए गए किसी विषय को चुनकर तुरंत डेमो सुनें।",
    topicsTitle: "इन विषयों को आज़माएं",
    playVoice: "आवाज़ सुनें",
    stopVoice: "रोकें",
    loadingVoice: "आवाज़ तैयार हो रही है...",
    youAsked: "आपका सवाल",
    keySteps: "ज़रूरी बातें",
    callHelpline: "टोल-फ्री हेल्पलाइन",
    recentTitle: "पिछले सवाल",
  },
  en: {
    headline: "Voice help in Telugu, Hindi, and English",
    subtitle:
      "Tap the microphone and speak naturally about schemes, weather, emergencies, or health.",
    tapToSpeak: "Tap microphone to speak",
    listeningLabel: "Listening — tap again to send",
    transcribingLabel: "Converting speech to text...",
    thinkingLabel: "Finding clear guidance...",
    speakingLabel: "Speaking reply aloud",
    inputPlaceholder: "Or type your question in Telugu, Hindi, or English...",
    askButton: "Ask",
    newQuery: "New Query",
    emptyTitle: "Ready when you are",
    emptyBody:
      "Press the green microphone button to speak, or select any topic below to hear an instant voice and text demonstration.",
    topicsTitle: "Try a topic",
    playVoice: "Play voice",
    stopVoice: "Stop voice",
    loadingVoice: "Preparing voice...",
    youAsked: "You asked",
    keySteps: "Key steps",
    callHelpline: "Toll-free helpline",
    recentTitle: "Recent questions",
  },
};
