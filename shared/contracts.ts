/**
 * Browser-safe shared API contracts and route inventory (reconciled in T013 / docs/contracts.md).
 * Never import Node or server modules here.
 */

export const SEARCH_DISCLOSURE = 'pinecone-2026-12.v2';
export interface SearchScope {
  readonly pairAlias: string;
  readonly pairRevision: number;
  readonly wishAlias: string;
  readonly wishRevision: number;
  readonly attempt: number;
  readonly deadlineAt: string;
  readonly extractorVersion: string;
}
export interface RetrievalAttempt extends SearchScope {
  readonly corpus: number;
  readonly ranking: string;
  readonly firstHits: readonly string[];
  readonly expandedHits: readonly string[] | null;
  readonly outcome: string;
}

export type ErrorCode =
  | 'bad_request'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'gone'
  | 'payload_too_large'
  | 'unprocessable_entity'
  | 'rate_limited'
  | 'sample_cleaning'
  | 'service_unavailable';

export interface ApiErrorBody {
  code: ErrorCode;
  message: string;
  action: string;
  retryAt?: string;
}

export interface SessionInfo {
  role: 'a' | 'b';
  username: string;
  displayLabel: string;
  csrfToken: string;
  idleExpiresAt: string;
  absoluteExpiresAt: string;
}

export interface OperationStatus {
  operationId: string;
  resourceId: string;
  revision: number;
  state: 'pending' | 'running' | 'completed' | 'paused' | 'failed' | 'cancelled';
  retryAfterMs: number;
  result?: Record<string, unknown>;
  error?: ApiErrorBody;
}

export interface HealthResponse {
  status: 'ok';
  role: 'a' | 'b' | 'c' | 'sample';
  listener?: string;
  buildId: string;
}

export interface ReceiptResponse {
  eventId: string;
  appliedRevision: number | null;
  status: 'applied' | 'ignored_stale' | 'ignored_terminal' | 'unknown';
  appliedAt: string | null;
}

export interface PlaybackAuthRequest {
  action: 'start' | 'resume' | 'replay' | 'seek' | 'renew' | 'reentry';
  grantAlias: string;
  grantRevision: number;
  playId: string;
  sequence: number;
}

export interface PlaybackAuthResponse {
  playId: string;
  sequence: number;
  grantRevision: number;
  validForMs: number;
  expiresAt: string;
}

export interface SaveAuthorizeRequest extends PlaybackAuthRequest {
  saveRevision: number;
}

export interface SaveAuthorizeResponse extends PlaybackAuthResponse {
  cues?: { startMs: number; endMs: number; text: string }[];
  saveRevision: number;
}

export type SaveFormat = 'excerpt' | 'combined';
export type OwnerSaveDecision = 'allow_transfer' | 'authorize_upload' | 'decline';

export interface ReadyPlacementPayload {
  startRelMs: number;
  durationMs: number;
  shiftMs: number;
  label: string;
  confirmedAt: string;
  adjustmentMs: number;
  expiry: string;
}

export const OWNER_COMMON_ROUTES = [
  'POST /api/session',
  'GET /api/session',
  'DELETE /api/session',
  'GET /api/consent',
  'GET /api/pairs/current',
  'POST /api/pairs',
  'DELETE /api/pairs/:pair',
  'GET /api/recordings',
  'POST /api/recordings',
  'GET /api/recordings/:id/media',
  'GET /api/recordings/:id/captions',
  'PUT /api/recordings/:id/captions',
  'GET /api/operations/:id',
  'GET /api/saves',
  'GET /api/saves/:id',
  'GET /api/saves/:id/preview',
  'POST /api/saves/:id/authorize',
  'POST /api/saves/:id/acknowledge',
  'POST /api/saves/:id/decision',
  'DELETE /api/saves/:id',
] as const;

export const OWNER_A_ROUTES = [
  ...OWNER_COMMON_ROUTES,
  'GET /api/wishes',
  'POST /api/wishes',
  'GET /api/wishes/:id',
  'DELETE /api/wishes/:id',
  'POST /api/wishes/:id/save',
  'POST /api/wishes/:id/check',
  'POST /api/wishes/:id/playback',
  'GET /api/wishes/:id/media',
] as const;

export const OWNER_B_ROUTES = [
  ...OWNER_COMMON_ROUTES,
  'GET /api/reviews',
  'GET /api/reviews/:id',
  'POST /api/reviews/:id/preview',
  'GET /api/reviews/:id/media',
  'POST /api/reviews/:id/acknowledge',
  'POST /api/reviews/:id/decision',
  'GET /api/grants',
  'DELETE /api/grants/:id',
  'GET /api/collection/status',
  'POST /api/collection/check',
  'POST /api/collection/resume',
  'GET /api/collection/search',
  'POST /api/grants/:id/saves',
] as const;

export const SAMPLE_ALLOWED_ROUTES = [
  'GET /sample/api/health',
  'POST /sample/api/session',
  'POST /sample/api/role',
  'GET /sample/api/fixtures',
  'POST /sample/api/reset',
  'GET /sample/api/recordings/:id/captions',
  'GET /sample/api/recordings/:id/media',
  'POST /sample/api/wishes',
  'GET /sample/api/wishes/:id',
  'DELETE /sample/api/wishes/:id',
  'POST /sample/api/wishes/:id/playback',
  'GET /sample/api/wishes/:id/media',
  'GET /sample/api/reviews',
  'GET /sample/api/reviews/:id',
  'POST /sample/api/reviews/:id/preview',
  'GET /sample/api/reviews/:id/media',
  'POST /sample/api/reviews/:id/acknowledge',
  'POST /sample/api/reviews/:id/decision',
  'GET /sample/api/grants',
  'DELETE /sample/api/grants/:id',
  'GET /sample/api/operations/:id',
] as const;

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function hasOnlyAllowedKeys(
  value: unknown,
  allowed: readonly string[],
): value is Record<string, unknown> {
  if (!isPlainObject(value)) return false;
  const set = new Set(allowed);
  return Object.keys(value).every((key) => set.has(key));
}

export function isNonEmptyString(value: unknown, maxLen = 256): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maxLen;
}

export interface ReviewTerms {
  pairAlias: string;
  pairRevision: number;
  wishAlias: string;
  wishRevision: number;
  aVersionRef: string;
  versionId: string;
  sourceDigest: string;
  startMs: number;
  endMs: number;
  startRelMs: number;
  shiftMs: number;
  durationMs: number;
  label: string;
  expiry: string;
  recipientLabel: 'Alex';
  purpose: 'moment_match';
  rights: 'playback';
  audioIncluded: true;
}

export interface ReviewSummary {
  reviewId: string;
  recipientLabel: string;
  question: string;
  perspectiveLabel: string;
  proposedStartMs: number;
  proposedEndMs: number;
  instantOnBMs: number;
  revision: number;
  deadlineAt: string;
  startMs: number;
  endMs: number;
  label: string;
  durationMs: number;
  expiry: string;
  rights: 'playback';
  audioIncluded: true;
  previewState: 'none' | 'rendering' | 'ready' | 'failed';
  previewDigest: string | null;
  previewedAt: string | null;
}

export interface ApprovedView {
  grantAlias: string;
  grantRevision: number;
  label: string;
  sourceLabel: string;
  startA: number;
  endA: number;
  excerptOriginA: number;
  sourceLagMs: number;
  durationMs: number;
  adjustmentMs: number;
  confirmedAt: string;
  expiry: string;
}

export interface PlaybackAction {
  action: 'start' | 'resume' | 'seek' | 'replay' | 'renew' | 'reentry';
  grantAlias: string;
  grantRevision: number;
  playId: string;
  sequence: number;
}

export interface PlayPermission {
  grantRevision: number;
  playId: string;
  sequence: number;
  expiresAt: string;
  validForMs: number;
}

export interface ReleaseScope {
  wishAlias: string;
  wishRevision: number;
  pairAlias: string;
  pairRevision: number;
  aVersionRef: string;
  sessionRef: string;
  recipientLabel: 'Alex';
  purpose: 'moment_match';
  rights: 'playback';
}

export type AuthorizationInput =
  | { kind: 'review'; reviewId: string; revision: number; session: string; requireBytes: boolean }
  | { kind: 'release'; grantAlias: string; grantRevision: number; scope: ReleaseScope };
export type AuthorizationDenial = 'not_found' | 'conflict' | 'gone' | 'service_unavailable';

export type SaveState =
  | 'offered'
  | 'alex_review'
  | 'sending'
  | 'jo_review'
  | 'dispatching'
  | 'checking'
  | 'verified'
  | 'declined'
  | 'cancelled'
  | 'expired';
export interface SaveView {
  saveId: string;
  saveRevision: number;
  grantAlias: string;
  grantRevision: number;
  format: SaveFormat;
  recipient: 'Jo';
  soundtrack: 'Alex' | 'Jo';
  label: string;
  durationMs: number;
  expiry: string;
  state: SaveState;
  digest: string | null;
  byteCount: number | null;
  acknowledgedAt: string | null;
  folder?: string;
  receipt?: { item: string; version: string; verifiedAt: string };
}
export interface SaveList {
  items: SaveView[];
  outputAlias?: string;
  folder?: string;
  simulated?: boolean;
}
