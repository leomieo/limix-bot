export const LIMIX_VOICE_ORIGIN = "https://vc.limixmedia.com";
export const LIMIX_VOICE_ROUTES = ["auto", "private", "public"] as const;
export type LimixVoiceRoute = (typeof LIMIX_VOICE_ROUTES)[number];
export const LIMIX_VOICE_KEY = /^lv_[a-f0-9]{64}$/;
