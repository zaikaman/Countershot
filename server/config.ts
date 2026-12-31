import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_MEDIA_LIMITS,
  DEFAULT_RESOURCE_LIMITS,
  INPUT_MAX_BYTES,
  RENDER_MAX_BYTES,
  SAVE_MAX_MULTIPART_BYTES,
  type MediaLimits,
  type ResourceDefaults,
} from './media/limits.js';

export type OwnerRole = 'a' | 'b';
export type PrivateRole = 'a' | 'b' | 'c';
export type AiMode = 'policy' | 'direct' | 'gateway';
export type ConnectorMode = 'disabled' | 'fixture' | 'sprites_gateway';

export type ConfigErrorCode =
  | 'invalid_role'
  | 'missing_root'
  | 'unsafe_root'
  | 'shared_root'
  | 'conflicting_ports'
  | 'invalid_origin'
  | 'public_internal_listener'
  | 'eval_data_forbidden'
  | 'forbidden_role_var'
  | 'forbidden_sample_var'
  | 'invalid_budget'
  | 'invalid_ai_config'
  | 'invalid_connector_config'
  | 'insufficient_disk_space';

export class ConfigError extends Error {
  readonly code: ConfigErrorCode;
  constructor(code: ConfigErrorCode, message: string) {
    super(message);
    this.name = 'ConfigError';
    this.code = code;
  }
}

export interface RoleConfig {
  role: PrivateRole;
  roleRoot: string;
  dbPath: string;
  host: string;
  webPort: number | null;
  publicOrigin: string | null;
  deployed: boolean;
  buildId: string;
  peerPorts: {
    exchange: number | null;
    status: number | null;
    query: number | null;
    compare: number | null;
  };
  peerUrls: {
    bExchange: string | null;
    cQuery: string | null;
    aStatus: string | null;
    cCompare: string | null;
  };
  svcSecrets: {
    aToB: string | undefined;
    aToC: string | undefined;
    bToA: string | undefined;
    bToC: string | undefined;
  };
  connectorMode: ConnectorMode;
  boxInputAlias: string | null;
  boxOutputAlias: string | null;
  pineconeApiVersion: string;
  pineconeGateway?: string | undefined;
  pineconeIndex?: string | undefined;
  aiConnector?: string | undefined;
  plannerOrigin?: string | undefined;
  boxAccount?: string | undefined;
  boxOutputFolder?: string | undefined;
  boxFolder?: string | undefined;
  boxGateway?: string | undefined;
  aiMode: AiMode;
  aiModel: string | undefined;
  aiBaseUrl: string | undefined;
  aiApiKey: string | undefined;
  limits: MediaLimits & ResourceDefaults;
}

export interface LoadConfigOptions {
  repoRoot?: string;
  minFreeBytes?: number;
  checkDiskSpace?: (dir: string) => number;
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const SAMPLE_FORBIDDEN_KEYS = [
  'COUNTERSHOT_DATA_ROOT','COUNTERSHOT_ROLE_ROOT','COUNTERSHOT_FIXTURE_MANIFEST','BOX_ACCESS_TOKEN','FLY_API_TOKEN',
  'PINECONE_API_KEY',
  'COUNTERSHOT_PINECONE_GATEWAY',
  'COUNTERSHOT_PINECONE_INDEX',
  'COUNTERSHOT_PINECONE_API_VERSION',
  'AI_API_KEY',
  'AI_BASE_URL',
  'AI_MODEL',
  'FLY_ORG',
  'COUNTERSHOT_TEST_MANIFEST',
  'COUNTERSHOT_SVC_A_TO_B_SECRET',
  'COUNTERSHOT_SVC_A_TO_C_SECRET',
  'COUNTERSHOT_SVC_B_TO_A_SECRET',
  'COUNTERSHOT_SVC_B_TO_C_SECRET',
  'COUNTERSHOT_PEER_B_EXCHANGE_URL',
  'COUNTERSHOT_PEER_C_QUERY_URL',
  'COUNTERSHOT_PEER_A_STATUS_URL',
  'COUNTERSHOT_PEER_C_COMPARE_URL',
  'COUNTERSHOT_BOX_ACCOUNT',
  'COUNTERSHOT_BOX_FOLDER',
  'COUNTERSHOT_BOX_OUTPUT_FOLDER',
  'COUNTERSHOT_BOX_GATEWAY',
  'COUNTERSHOT_AI_CONNECTOR',
  'COUNTERSHOT_PLANNER_URL',
  'COUNTERSHOT_PLANNER_TOKEN',
  'COUNTERSHOT_BOX_INPUT_ALIAS',
  'COUNTERSHOT_BOX_OUTPUT_ALIAS',
];

export function isInsideOrEqual(child: string, parent: string): boolean {
  const rel = path.relative(parent, child);
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
}

export function canonicalizePath(target: string): string {
  const resolved = path.resolve(target);
  // Resolve existing parents too, even when the final directory has yet to be created.
  let parent = resolved;
  while (!fs.existsSync(parent)) {
    const next = path.dirname(parent);
    if (next === parent) return resolved;
    parent = next;
  }
  return path.resolve(fs.realpathSync(parent), path.relative(parent, resolved));
}

export function assertDisjointRoleRoots(roots: Record<string, string>): void {
  const entries = Object.entries(roots).map(([name, dir]) => [name, canonicalizePath(dir)] as const);
  for (let i = 0; i < entries.length; i += 1) {
    const [nameA, dirA] = entries[i]!;
    for (let j = i + 1; j < entries.length; j += 1) {
      const [nameB, dirB] = entries[j]!;
      if (isInsideOrEqual(dirA, dirB) || isInsideOrEqual(dirB, dirA)) {
        throw new ConfigError(
          'shared_root',
          `Role roots "${nameA}" and "${nameB}" overlap or share the same directory.`,
        );
      }
    }
  }
}

function parseOrigin(raw: string | undefined, label: string): string | null {
  if (!raw || !raw.trim()) return null;
  if (raw.includes(',')) {
    throw new ConfigError('invalid_origin', `${label} must be a single exact origin without commas.`);
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new ConfigError('invalid_origin', `${label} is not a valid URL origin.`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ConfigError('invalid_origin', `${label} must use http or https.`);
  }
  if (parsed.pathname !== '/' || parsed.search || parsed.hash) {
    throw new ConfigError('invalid_origin', `${label} must not contain a path, query or fragment.`);
  }
  return parsed.origin;
}

function parsePort(raw: string | undefined, label: string): number | null {
  if (!raw || !raw.trim()) return null;
  const num = Number(raw);
  if (!Number.isSafeInteger(num) || num < 1 || num > 65_535) {
    throw new ConfigError('conflicting_ports', `${label} must be an integer TCP port between 1 and 65535.`);
  }
  return num;
}

function parseBoundedInt(raw: string | undefined, fallback: number, min: number, max: number, label: string): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const num = Number(raw);
  if (!Number.isSafeInteger(num) || num < min || num > max) {
    throw new ConfigError('invalid_budget', `${label} must be an integer between ${min} and ${max}.`);
  }
  return num;
}

function parseLimits(env: NodeJS.ProcessEnv): MediaLimits & ResourceDefaults {
  return {
    probeTimeoutMs: parseBoundedInt(
      env.COUNTERSHOT_LIMIT_PROBE_TIMEOUT_MS,
      DEFAULT_MEDIA_LIMITS.probeTimeoutMs,
      100,
      120_000,
      'COUNTERSHOT_LIMIT_PROBE_TIMEOUT_MS',
    ),
    mediaTimeoutMs: parseBoundedInt(
      env.COUNTERSHOT_LIMIT_MEDIA_TIMEOUT_MS,
      DEFAULT_MEDIA_LIMITS.mediaTimeoutMs,
      100,
      600_000,
      'COUNTERSHOT_LIMIT_MEDIA_TIMEOUT_MS',
    ),
    maxMediaProcesses: parseBoundedInt(
      env.COUNTERSHOT_LIMIT_MAX_MEDIA_PROCESSES,
      DEFAULT_MEDIA_LIMITS.maxMediaProcesses,
      1,
      8,
      'COUNTERSHOT_LIMIT_MAX_MEDIA_PROCESSES',
    ),
    maxAnalysisWorkers: parseBoundedInt(
      env.COUNTERSHOT_LIMIT_MAX_ANALYSIS_WORKERS,
      DEFAULT_MEDIA_LIMITS.maxAnalysisWorkers,
      1,
      8,
      'COUNTERSHOT_LIMIT_MAX_ANALYSIS_WORKERS',
    ),
    workerHeapMiB: parseBoundedInt(
      env.COUNTERSHOT_LIMIT_WORKER_HEAP_MIB,
      DEFAULT_MEDIA_LIMITS.workerHeapMiB,
      32,
      4_096,
      'COUNTERSHOT_LIMIT_WORKER_HEAP_MIB',
    ),
    mediaMemoryMiB: parseBoundedInt(
      env.COUNTERSHOT_LIMIT_MEDIA_MEMORY_MIB,
      DEFAULT_MEDIA_LIMITS.mediaMemoryMiB,
      32,
      4_096,
      'COUNTERSHOT_LIMIT_MEDIA_MEMORY_MIB',
    ),
    pcmBlockSamples: parseBoundedInt(
      env.COUNTERSHOT_LIMIT_PCM_BLOCK_SAMPLES,
      DEFAULT_MEDIA_LIMITS.pcmBlockSamples,
      1_600,
      1_600_000,
      'COUNTERSHOT_LIMIT_PCM_BLOCK_SAMPLES',
    ),
    pcmRollingSamples: parseBoundedInt(
      env.COUNTERSHOT_LIMIT_PCM_ROLLING_SAMPLES,
      DEFAULT_MEDIA_LIMITS.pcmRollingSamples,
      16_000,
      9_600_000,
      'COUNTERSHOT_LIMIT_PCM_ROLLING_SAMPLES',
    ),
    stderrMaxBytes: parseBoundedInt(
      env.COUNTERSHOT_LIMIT_STDERR_BYTES,
      DEFAULT_MEDIA_LIMITS.stderrMaxBytes,
      256,
      1_048_576,
      'COUNTERSHOT_LIMIT_STDERR_BYTES',
    ),
    inputMaxBytes: parseBoundedInt(
      env.COUNTERSHOT_LIMIT_INPUT_MAX_BYTES,
      DEFAULT_MEDIA_LIMITS.inputMaxBytes,
      1_024,
      INPUT_MAX_BYTES,
      'COUNTERSHOT_LIMIT_INPUT_MAX_BYTES',
    ),
    renderMaxBytes: parseBoundedInt(
      env.COUNTERSHOT_LIMIT_RENDER_MAX_BYTES,
      DEFAULT_MEDIA_LIMITS.renderMaxBytes,
      1_024,
      RENDER_MAX_BYTES,
      'COUNTERSHOT_LIMIT_RENDER_MAX_BYTES',
    ),
    sampleRateHz: DEFAULT_MEDIA_LIMITS.sampleRateHz,
    comparisonMaxLandmarks: parseBoundedInt(
      env.COUNTERSHOT_LIMIT_COMPARISON_MAX_LANDMARKS,
      DEFAULT_RESOURCE_LIMITS.comparisonMaxLandmarks,
      64,
      16_384,
      'COUNTERSHOT_LIMIT_COMPARISON_MAX_LANDMARKS',
    ),
    comparisonMaxBytes: parseBoundedInt(
      env.COUNTERSHOT_LIMIT_COMPARISON_MAX_BYTES,
      DEFAULT_RESOURCE_LIMITS.comparisonMaxBytes,
      4_096,
      4_194_304,
      'COUNTERSHOT_LIMIT_COMPARISON_MAX_BYTES',
    ),
    scanMaxItemsPerRun: parseBoundedInt(
      env.COUNTERSHOT_LIMIT_SCAN_MAX_ITEMS_PER_RUN,
      DEFAULT_RESOURCE_LIMITS.scanMaxItemsPerRun,
      1,
      1_000,
      'COUNTERSHOT_LIMIT_SCAN_MAX_ITEMS_PER_RUN',
    ),
    windowMs: parseBoundedInt(
      env.COUNTERSHOT_LIMIT_WINDOW_MS,
      DEFAULT_RESOURCE_LIMITS.windowMs,
      1_000,
      30_000,
      'COUNTERSHOT_LIMIT_WINDOW_MS',
    ),
    windowStrideMs: parseBoundedInt(
      env.COUNTERSHOT_LIMIT_WINDOW_STRIDE_MS,
      DEFAULT_RESOURCE_LIMITS.windowStrideMs,
      500,
      30_000,
      'COUNTERSHOT_LIMIT_WINDOW_STRIDE_MS',
    ),
    retrievalInitialK: parseBoundedInt(
      env.COUNTERSHOT_LIMIT_RETRIEVAL_INITIAL_K,
      DEFAULT_RESOURCE_LIMITS.retrievalInitialK,
      1,
      100,
      'COUNTERSHOT_LIMIT_RETRIEVAL_INITIAL_K',
    ),
    retrievalExpandedK: parseBoundedInt(
      env.COUNTERSHOT_LIMIT_RETRIEVAL_EXPANDED_K,
      DEFAULT_RESOURCE_LIMITS.retrievalExpandedK,
      1,
      200,
      'COUNTERSHOT_LIMIT_RETRIEVAL_EXPANDED_K',
    ),
    saveMaxMultipartBytes: parseBoundedInt(
      env.COUNTERSHOT_LIMIT_SAVE_MAX_MULTIPART_BYTES,
      DEFAULT_RESOURCE_LIMITS.saveMaxMultipartBytes,
      1_024,
      SAVE_MAX_MULTIPART_BYTES,
      'COUNTERSHOT_LIMIT_SAVE_MAX_MULTIPART_BYTES',
    ),
    saveWindowMs: parseBoundedInt(
      env.COUNTERSHOT_LIMIT_SAVE_WINDOW_MS,
      DEFAULT_RESOURCE_LIMITS.saveWindowMs,
      60_000,
      3_600_000,
      'COUNTERSHOT_LIMIT_SAVE_WINDOW_MS',
    ),
    ownerStorageMiB: parseBoundedInt(
      env.COUNTERSHOT_LIMIT_OWNER_STORAGE_MIB,
      DEFAULT_RESOURCE_LIMITS.ownerStorageMiB,
      32,
      32_768,
      'COUNTERSHOT_LIMIT_OWNER_STORAGE_MIB',
    ),
    matcherStorageMiB: parseBoundedInt(
      env.COUNTERSHOT_LIMIT_MATCHER_STORAGE_MIB,
      DEFAULT_RESOURCE_LIMITS.matcherStorageMiB,
      16,
      8_192,
      'COUNTERSHOT_LIMIT_MATCHER_STORAGE_MIB',
    ),
    sampleMaxActiveRenders: parseBoundedInt(
      env.COUNTERSHOT_LIMIT_SAMPLE_MAX_ACTIVE_RENDERS,
      DEFAULT_RESOURCE_LIMITS.sampleMaxActiveRenders,
      1,
      4,
      'COUNTERSHOT_LIMIT_SAMPLE_MAX_ACTIVE_RENDERS',
    ),
    sampleMaxPendingRendersPerVisitor: parseBoundedInt(
      env.COUNTERSHOT_LIMIT_SAMPLE_MAX_PENDING_RENDERS_PER_VISITOR,
      DEFAULT_RESOURCE_LIMITS.sampleMaxPendingRendersPerVisitor,
      1,
      4,
      'COUNTERSHOT_LIMIT_SAMPLE_MAX_PENDING_RENDERS_PER_VISITOR',
    ),
    sampleVisitorStorageMiB: parseBoundedInt(
      env.COUNTERSHOT_LIMIT_SAMPLE_VISITOR_STORAGE_MIB,
      DEFAULT_RESOURCE_LIMITS.sampleVisitorStorageMiB,
      8,
      1_024,
      'COUNTERSHOT_LIMIT_SAMPLE_VISITOR_STORAGE_MIB',
    ),
    sampleTotalStorageMiB: parseBoundedInt(
      env.COUNTERSHOT_LIMIT_SAMPLE_TOTAL_STORAGE_MIB,
      DEFAULT_RESOURCE_LIMITS.sampleTotalStorageMiB,
      32,
      4_096,
      'COUNTERSHOT_LIMIT_SAMPLE_TOTAL_STORAGE_MIB',
    ),
    sampleMaxSessions: parseBoundedInt(
      env.COUNTERSHOT_LIMIT_SAMPLE_MAX_SESSIONS,
      DEFAULT_RESOURCE_LIMITS.sampleMaxSessions,
      1,
      100,
      'COUNTERSHOT_LIMIT_SAMPLE_MAX_SESSIONS',
    ),
    sampleMaxWritesPerMin: parseBoundedInt(
      env.COUNTERSHOT_LIMIT_SAMPLE_MAX_WRITES_PER_MIN,
      DEFAULT_RESOURCE_LIMITS.sampleMaxWritesPerMin,
      1,
      300,
      'COUNTERSHOT_LIMIT_SAMPLE_MAX_WRITES_PER_MIN',
    ),
  };
}

function defaultFreeBytes(targetDir: string): number {
  let probeDir = path.resolve(targetDir);
  while (!fs.existsSync(probeDir)) {
    const parent = path.dirname(probeDir);
    if (parent === probeDir) break;
    probeDir = parent;
  }
  const statfs = (fs as unknown as { statfsSync?: (p: string) => { bavail: number; bsize: number } }).statfsSync;
  if (typeof statfs !== 'function') {
    return Number.MAX_SAFE_INTEGER;
  }
  const st = statfs(probeDir);
  return st.bavail * st.bsize;
}

export function validateSampleConfig(env: NodeJS.ProcessEnv): {
  port: number;
  workRoot: string | null;
  allowedOrigin: string | null;
  limits: MediaLimits & ResourceDefaults;
} {
  if (env.COUNTERSHOT_ROLE && env.COUNTERSHOT_ROLE !== 'sample') {
    throw new ConfigError('forbidden_sample_var', 'Sample runtime refuses private role settings.');
  }
  for (const key of SAMPLE_FORBIDDEN_KEYS) {
    if (env[key] && env[key]!.trim() !== '') {
      throw new ConfigError('forbidden_sample_var', `Sample runtime must not receive "${key}".`);
    }
  }
  if (env.COUNTERSHOT_CONNECTOR_MODE && env.COUNTERSHOT_CONNECTOR_MODE !== 'disabled') {
    throw new ConfigError('forbidden_sample_var', 'Sample runtime must not enable connectors.');
  }
  const port = parsePort(env.PORT ?? env.COUNTERSHOT_PORT ?? '4104', 'PORT') ?? 4104;
  const allowedOrigin = parseOrigin(env.COUNTERSHOT_SAMPLE_ALLOWED_ORIGIN, 'COUNTERSHOT_SAMPLE_ALLOWED_ORIGIN');
  const workRoot = env.COUNTERSHOT_SAMPLE_WORK_ROOT?.trim() ? canonicalizePath(env.COUNTERSHOT_SAMPLE_WORK_ROOT) : null;
  return { port, workRoot, allowedOrigin, limits: parseLimits(env) };
}

export function loadRoleConfig(env: NodeJS.ProcessEnv, options?: LoadConfigOptions): RoleConfig {
  if (env.COUNTERSHOT_TEST_MANIFEST && env.COUNTERSHOT_TEST_MANIFEST.trim() !== '') {
    throw new ConfigError(
      'eval_data_forbidden',
      'COUNTERSHOT_TEST_MANIFEST must never be passed to a runtime role process.',
    );
  }

  const rawRole = (env.COUNTERSHOT_ROLE ?? '').trim().toLowerCase();
  if (rawRole !== 'a' && rawRole !== 'b' && rawRole !== 'c') {
    throw new ConfigError('invalid_role', `Unknown or missing COUNTERSHOT_ROLE "${rawRole}". Expected a, b or c.`);
  }
  const role: PrivateRole = rawRole;

  const repoRoot = canonicalizePath(options?.repoRoot ?? process.cwd());
  const rawRoleRoot = env.COUNTERSHOT_ROLE_ROOT?.trim();
  const rawDataRoot = env.COUNTERSHOT_DATA_ROOT?.trim();
  const derivedRoot = rawRoleRoot ?? (rawDataRoot ? path.join(rawDataRoot, role) : '');
  if (!derivedRoot) {
    throw new ConfigError('missing_root', 'COUNTERSHOT_ROLE_ROOT or COUNTERSHOT_DATA_ROOT is required.');
  }
  const roleRoot = canonicalizePath(derivedRoot);
  if (isInsideOrEqual(roleRoot, repoRoot) || isInsideOrEqual(repoRoot, roleRoot)) {
    throw new ConfigError('unsafe_root', 'Role storage root must live outside the repository checkout.');
  }

  // Enforce per-process variable restrictions.
  if (
    role !== 'a' &&
    (env.COUNTERSHOT_AI_CONNECTOR?.trim() ||
      (env.COUNTERSHOT_AI_MODE && env.COUNTERSHOT_AI_MODE !== 'policy') ||
      env.AI_API_KEY?.trim() ||
      env.AI_BASE_URL?.trim() ||
      env.AI_MODEL?.trim())
  ) {
    throw new ConfigError('forbidden_role_var', `AI settings are permitted only on role "a", not "${role}".`);
  }
  if (
    role !== 'b' &&
    ((env.COUNTERSHOT_CONNECTOR_MODE && env.COUNTERSHOT_CONNECTOR_MODE !== 'disabled') ||
      env.COUNTERSHOT_BOX_ACCOUNT ||
      env.COUNTERSHOT_PINECONE_GATEWAY ||
      env.COUNTERSHOT_PINECONE_INDEX ||
      env.COUNTERSHOT_PINECONE_API_VERSION ||
      env.COUNTERSHOT_BOX_FOLDER ||
      env.COUNTERSHOT_BOX_OUTPUT_FOLDER ||
      env.COUNTERSHOT_BOX_GATEWAY ||
      env.COUNTERSHOT_BOX_INPUT_ALIAS?.trim() ||
      env.COUNTERSHOT_BOX_OUTPUT_ALIAS?.trim())
  ) {
    throw new ConfigError('forbidden_role_var', `Connector settings are permitted only on role "b", not "${role}".`);
  }

  const deployed = env.COUNTERSHOT_DEPLOYED === '1';
  const host = (env.COUNTERSHOT_HOST ?? '127.0.0.1').trim();
  if (!deployed && !LOOPBACK_HOSTS.has(host)) {
    throw new ConfigError(
      'public_internal_listener',
      `Local listener host "${host}" must bind to loopback (127.0.0.1 / ::1).`,
    );
  }

  const webPort = role === 'c' ? null : parsePort(env.COUNTERSHOT_PORT, 'COUNTERSHOT_PORT');
  const publicOrigin = role === 'c' ? null : parseOrigin(env.COUNTERSHOT_PUBLIC_ORIGIN, 'COUNTERSHOT_PUBLIC_ORIGIN');
  const peerPorts = {
    exchange: parsePort(env.COUNTERSHOT_PEER_EXCHANGE_PORT, 'COUNTERSHOT_PEER_EXCHANGE_PORT'),
    status: parsePort(env.COUNTERSHOT_PEER_STATUS_PORT, 'COUNTERSHOT_PEER_STATUS_PORT'),
    query: parsePort(env.COUNTERSHOT_PEER_QUERY_PORT, 'COUNTERSHOT_PEER_QUERY_PORT'),
    compare: parsePort(env.COUNTERSHOT_PEER_COMPARE_PORT, 'COUNTERSHOT_PEER_COMPARE_PORT'),
  };

  const usedPorts = new Set<number>();
  const allPorts = [webPort, peerPorts.exchange, peerPorts.status, peerPorts.query, peerPorts.compare];
  for (const port of allPorts) {
    if (port === null) continue;
    if (usedPorts.has(port)) {
      throw new ConfigError(
        'conflicting_ports',
        `Conflicting listener port ${port}. Each listener needs a unique port.`,
      );
    }
    usedPorts.add(port);
  }

  const connectorRaw = (env.COUNTERSHOT_CONNECTOR_MODE ?? 'disabled').trim();
  if (connectorRaw !== 'disabled' && connectorRaw !== 'fixture' && connectorRaw !== 'sprites_gateway') {
    throw new ConfigError('invalid_connector_config', `Invalid COUNTERSHOT_CONNECTOR_MODE "${connectorRaw}".`);
  }
  const connectorMode: ConnectorMode = connectorRaw;
  const pineconeGateway = env.COUNTERSHOT_PINECONE_GATEWAY?.trim();
  const pineconeIndex = env.COUNTERSHOT_PINECONE_INDEX?.trim();
  if (
    env.PINECONE_API_KEY ||
    (env.COUNTERSHOT_PINECONE_API_VERSION && env.COUNTERSHOT_PINECONE_API_VERSION !== '2026-10') ||
    (role === 'b' && deployed && connectorMode !== 'sprites_gateway') ||
    (connectorMode === 'sprites_gateway'
      ? !/^http:\/\/sprite\.internal\/v1\/gateway\/pinecone\/[\w-]+$/.test(pineconeGateway ?? '') ||
        pineconeIndex !== 'countershot-windows'
      : !!(pineconeGateway || pineconeIndex))
  ) {
    throw new ConfigError('invalid_connector_config', 'Use the approved B discovery connector and document index.');
  }

  const aiRaw = (env.COUNTERSHOT_AI_MODE ?? 'policy').trim();
  if (aiRaw !== 'policy' && aiRaw !== 'direct' && aiRaw !== 'gateway') {
    throw new ConfigError('invalid_ai_config', `Invalid COUNTERSHOT_AI_MODE "${aiRaw}".`);
  }
  const aiMode: AiMode = aiRaw;
  const plannerOrigin = env.COUNTERSHOT_PLANNER_URL;
  if (
    env.COUNTERSHOT_PLANNER_TOKEN ||
    (deployed && (aiMode !== 'policy' || env.AI_API_KEY || env.AI_BASE_URL || env.AI_MODEL || env.COUNTERSHOT_AI_CONNECTOR)) ||
    (plannerOrigin && (role !== 'a' || !deployed || !/^https:\/\/countershot-planner-[a-z0-9]+\.sprites\.app$/.test(plannerOrigin)))
  ) throw new ConfigError('invalid_ai_config', 'A deployed requester uses only its private planning service.');
  if (
    (aiMode === 'gateway' && (env.AI_API_KEY?.trim() || env.AI_BASE_URL?.trim())) ||
    (aiMode === 'direct' && env.COUNTERSHOT_AI_CONNECTOR?.trim())
  ) {
    throw new ConfigError('invalid_ai_config', 'Do not mix gateway and direct settings.');
  }
  const limits = parseLimits(env);
  if (
    limits.windowMs !== 8000 ||
    limits.windowStrideMs !== 4000 ||
    limits.retrievalInitialK !== 20 ||
    limits.retrievalExpandedK !== 80
  )
    throw new ConfigError('invalid_connector_config', 'Discovery settings differ from the tested projection.');
  const minFreeBytes = options?.minFreeBytes ?? 16 * 1024 * 1024;
  const freeBytes = (options?.checkDiskSpace ?? defaultFreeBytes)(roleRoot);
  if (freeBytes < minFreeBytes) {
    throw new ConfigError(
      'insufficient_disk_space',
      `Insufficient disk space at ${roleRoot}: ${freeBytes} bytes free, need at least ${minFreeBytes} bytes.`,
    );
  }

  return {
    role,
    roleRoot,
    dbPath: path.join(roleRoot, 'store.sqlite'),
    host,
    webPort,
    publicOrigin,
    deployed,
    buildId: env.COUNTERSHOT_BUILD_ID?.trim() || 'dev-local',
    peerPorts,
    peerUrls: {
      bExchange: parseOrigin(env.COUNTERSHOT_PEER_B_EXCHANGE_URL, 'COUNTERSHOT_PEER_B_EXCHANGE_URL'),
      cQuery: parseOrigin(env.COUNTERSHOT_PEER_C_QUERY_URL, 'COUNTERSHOT_PEER_C_QUERY_URL'),
      aStatus: parseOrigin(env.COUNTERSHOT_PEER_A_STATUS_URL, 'COUNTERSHOT_PEER_A_STATUS_URL'),
      cCompare: parseOrigin(env.COUNTERSHOT_PEER_C_COMPARE_URL, 'COUNTERSHOT_PEER_C_COMPARE_URL'),
    },
    svcSecrets: {
      aToB: env.COUNTERSHOT_SVC_A_TO_B_SECRET?.trim() || undefined,
      aToC: env.COUNTERSHOT_SVC_A_TO_C_SECRET?.trim() || undefined,
      bToA: env.COUNTERSHOT_SVC_B_TO_A_SECRET?.trim() || undefined,
      bToC: env.COUNTERSHOT_SVC_B_TO_C_SECRET?.trim() || undefined,
    },
    connectorMode,
    boxInputAlias: env.COUNTERSHOT_BOX_INPUT_ALIAS?.trim() || null,
    boxOutputAlias: env.COUNTERSHOT_BOX_OUTPUT_ALIAS?.trim() || null,
    pineconeApiVersion: env.COUNTERSHOT_PINECONE_API_VERSION?.trim() || '2026-10',
    pineconeGateway,
    pineconeIndex,
    aiMode,
    aiConnector: env.COUNTERSHOT_AI_CONNECTOR?.trim() || undefined,
    plannerOrigin,
    boxAccount: env.COUNTERSHOT_BOX_ACCOUNT?.trim() || undefined,
    boxOutputFolder: env.COUNTERSHOT_BOX_OUTPUT_FOLDER?.trim() || undefined,
    boxFolder: env.COUNTERSHOT_BOX_FOLDER?.trim() || undefined,
    boxGateway: env.COUNTERSHOT_BOX_GATEWAY?.trim() || undefined,
    aiModel: env.AI_MODEL?.trim() || undefined,
    aiBaseUrl: env.AI_BASE_URL?.trim() || undefined,
    aiApiKey: env.AI_API_KEY?.trim() || undefined,
    limits,
  };
}

export function formatRedactedConfig(config: RoleConfig): Record<string, unknown> {
  return {
    role: config.role,
    roleRoot: config.roleRoot,
    host: config.host,
    webPort: config.webPort,
    publicOrigin: config.publicOrigin,
    deployed: config.deployed,
    buildId: config.buildId,
    peerPorts: config.peerPorts,
    peerUrls: config.peerUrls,
    svcSecrets: {
      aToB: config.svcSecrets.aToB ? '[REDACTED]' : null,
      aToC: config.svcSecrets.aToC ? '[REDACTED]' : null,
      bToA: config.svcSecrets.bToA ? '[REDACTED]' : null,
      bToC: config.svcSecrets.bToC ? '[REDACTED]' : null,
    },
    connectorMode: config.connectorMode,
    pineconeApiVersion: config.pineconeApiVersion,
    aiMode: config.aiMode,
    aiModel: config.aiModel ?? null,
    aiBaseUrl: config.aiBaseUrl ? '[CONFIGURED]' : null,
    aiApiKey: config.aiApiKey ? '[REDACTED]' : null,
    limits: config.limits,
  };
}
