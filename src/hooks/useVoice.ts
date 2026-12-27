import { useSyncExternalStore } from "react";
import { hasVoice, onVoiceChange, setVoiceOn, voiceOn } from "../services/voice";

/** Whether results are read out, the switch, and whether this computer has a voice for it (else there are sounds). */
export function useVoice(): { on: boolean; set: (on: boolean) => void; hasVoice: boolean } {
  const on = useSyncExternalStore(onVoiceChange, voiceOn);
  const has = useSyncExternalStore(onVoiceChange, hasVoice);
  return { on, set: setVoiceOn, hasVoice: has };
}
