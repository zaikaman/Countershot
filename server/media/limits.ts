export const INPUT_MAX_BYTES = 31_457_280; // Strictly below 30 MiB
export const RENDER_MAX_BYTES = 33_554_432; // 32 MiB cap
export const SAVE_MAX_MULTIPART_BYTES = 52_428_800; // 50 MiB Box gateway cap

export interface MediaLimits {
  probeTimeoutMs: number;
  mediaTimeoutMs: number;
  maxMediaProcesses: number;
  maxAnalysisWorkers: number;
  workerHeapMiB: number;
  mediaMemoryMiB: number;
  pcmBlockSamples: number;
  pcmRollingSamples: number;
  stderrMaxBytes: number;
  inputMaxBytes: number;
  renderMaxBytes: number;
  sampleRateHz: number;
}

export const DEFAULT_MEDIA_LIMITS: Readonly<MediaLimits> = Object.freeze({
  probeTimeoutMs: 10_000,
  mediaTimeoutMs: 60_000,
  maxMediaProcesses: 1,
  maxAnalysisWorkers: 1,
  workerHeapMiB: 256,
  mediaMemoryMiB: 512,
  pcmBlockSamples: 160_000,
  pcmRollingSamples: 960_000,
  stderrMaxBytes: 65_536,
  inputMaxBytes: INPUT_MAX_BYTES,
  renderMaxBytes: RENDER_MAX_BYTES,
  sampleRateHz: 16_000,
});

export interface ResourceDefaults {
  comparisonMaxLandmarks: number;
  comparisonMaxBytes: number;
  scanMaxItemsPerRun: number;
  windowMs: number;
  windowStrideMs: number;
  retrievalInitialK: number;
  retrievalExpandedK: number;
  saveMaxMultipartBytes: number;
  saveWindowMs: number;
  ownerStorageMiB: number;
  matcherStorageMiB: number;
  sampleMaxActiveRenders: number;
  sampleMaxPendingRendersPerVisitor: number;
  sampleVisitorStorageMiB: number;
  sampleTotalStorageMiB: number;
  sampleMaxSessions: number;
  sampleMaxWritesPerMin: number;
}

export const DEFAULT_RESOURCE_LIMITS: Readonly<ResourceDefaults> = Object.freeze({
  comparisonMaxLandmarks: 4_096,
  comparisonMaxBytes: 524_288,
  scanMaxItemsPerRun: 100,
  windowMs: 8_000,
  windowStrideMs: 4_000,
  retrievalInitialK: 20,
  retrievalExpandedK: 80,
  saveMaxMultipartBytes: SAVE_MAX_MULTIPART_BYTES,
  saveWindowMs: 600_000,
  ownerStorageMiB: 2_048,
  matcherStorageMiB: 256,
  sampleMaxActiveRenders: 1,
  sampleMaxPendingRendersPerVisitor: 1,
  sampleVisitorStorageMiB: 128,
  sampleTotalStorageMiB: 512,
  sampleMaxSessions: 10,
  sampleMaxWritesPerMin: 30,
});

export type MediaErrorCode =
  | 'invalid_path'
  | 'oversized_media'
  | 'unreadable_media'
  | 'unsupported_media'
  | 'missing_audio'
  | 'missing_video'
  | 'quiet_interval'
  | 'timeout'
  | 'cancelled'
  | 'stderr_limit_exceeded'
  | 'output_limit_exceeded'
  | 'memory_limit_exceeded'
  | 'process_failed';

export class MediaError extends Error {
  readonly code: MediaErrorCode;
  readonly action: string;
  readonly recoverable: boolean;

  constructor(code: MediaErrorCode, message: string, action: string, recoverable = true) {
    super(message);
    this.name = 'MediaError';
    this.code = code;
    this.action = action;
    this.recoverable = recoverable;
  }
}
