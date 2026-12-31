export const memoryModes = ['captions', 'speech', 'sound', 'visual'] as const;
export type MemoryMode = (typeof memoryModes)[number];
export interface MemoryStatus {
  available: boolean;
  speech?: SpeechStatus;
  paused?: true;
  modes: MemoryMode[];
  total: number;
  ready: number;
  failed: boolean;
}
export interface MemoryHit {
  reference?: {direction:'before'|'after';at:number;text:string};
  versionId: string;
  at: number;
  reasons: { kind: 'caption' | 'speech' | 'sound' | 'visual'; text: string }[];
}

export const speechLanguages = { es: 'Spanish', fr: 'French', de: 'German', en: 'English' };
export type SpeechStatus = {
  enabled: boolean;
  items: { versionId:string; revision:string; language:string; state:'working'|'ready'|'failed'|'off' }[];
};
