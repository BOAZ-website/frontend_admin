/**
 * 로그인이 만료돼 화면이 닫힐 때 저장하지 않은 평가를 남겼다가, 같은 탭에서 같은 계정으로 다시 로그인하면 되살린다.
 *   · 계정과 지원서가 모두 같을 때만 꺼내고, 꺼내면 지운다. 서버에는 자동으로 저장하지 않는다.
 *   · 탭 저장소(sessionStorage)라 탭을 닫으면 사라진다. 공용 PC에서 다음 사람이 읽지 않게 30분이 지나면 지운다.
 */
import { readStorage, removeStorage, writeStorage } from '@/shared/lib/storage';

import type { MyEvaluationDraft } from './myEvaluationForm';
import { SELECTABLE_DECISIONS } from './types';

const DRAFTS_KEY = 'boaz_evaluation_drafts';
export const DRAFT_TTL_MS = 30 * 60_000;

export interface DraftSnapshot {
  accountId: number;
  applicantId: number;
  draft: MyEvaluationDraft;
}

interface KeptDraft extends DraftSnapshot {
  /** 남긴 시각(밀리초). */
  savedAt: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isDraft = (value: unknown): value is MyEvaluationDraft =>
  isRecord(value) &&
  (value.decision === null || SELECTABLE_DECISIONS.some((item) => item === value.decision)) &&
  (value.score === null || typeof value.score === 'number') &&
  typeof value.memo === 'string' &&
  typeof value.interview_question === 'string';

/** 시각이 지금보다 미래면(시계가 되돌려짐) 언제 지울지 알 수 없어 버린다. */
const isAlive = (value: unknown, now: number): value is KeptDraft =>
  isRecord(value) &&
  typeof value.accountId === 'number' &&
  typeof value.applicantId === 'number' &&
  typeof value.savedAt === 'number' &&
  value.savedAt <= now &&
  now - value.savedAt < DRAFT_TTL_MS &&
  isDraft(value.draft);

function readDrafts(now: number): KeptDraft[] {
  try {
    const parsed: unknown = JSON.parse(readStorage(DRAFTS_KEY, 'session') ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((item) => isAlive(item, now)) : [];
  } catch {
    // 저장값이 깨졌으면 되살릴 초안이 없는 것으로 본다.
    return [];
  }
}

let purgeTimer: ReturnType<typeof setTimeout> | undefined;

/** 저장소에 쓰고, 가장 먼저 만료되는 초안의 시각에 다시 지우도록 예약한다. 쓰지 못하면 false. */
function writeDrafts(drafts: KeptDraft[], now: number): boolean {
  clearTimeout(purgeTimer);
  if (drafts.length === 0) return removeStorage(DRAFTS_KEY, 'session');
  const firstExpiry = Math.min(...drafts.map((item) => item.savedAt)) + DRAFT_TTL_MS;
  purgeTimer = setTimeout(() => purgeExpiredDrafts(), firstExpiry - now);
  return writeStorage(DRAFTS_KEY, JSON.stringify(drafts), 'session');
}

/** 30분이 지난 초안을 지운다. 로그인 화면에 둔 탭에도 남지 않게 앱을 시작할 때 부른다. */
export function purgeExpiredDrafts(now = Date.now()): void {
  writeDrafts(readDrafts(now), now);
}

/** 지금 열린 평가 화면의 저장하지 않은 초안을 돌려주는 함수. 평가 화면이 등록한다. */
let snapshotOf: (() => DraftSnapshot | null) | null = null;

/** 돌려준 함수를 부르면 등록을 푼다. */
export function registerDraftSnapshot(provider: () => DraftSnapshot | null): () => void {
  snapshotOf = provider;
  return () => {
    if (snapshotOf === provider) snapshotOf = null;
  };
}

/** 로그인이 끝났을 때 저장하지 않은 평가를 남긴다. 남긴 초안을 돌려주고, 남길 것이 없거나 저장하지 못했으면 null. */
export function keepDraftForRelogin(now = Date.now()): DraftSnapshot | null {
  const snapshot = snapshotOf?.();
  if (!snapshot) return null;
  const others = readDrafts(now).filter(
    (item) => item.accountId !== snapshot.accountId || item.applicantId !== snapshot.applicantId,
  );
  return writeDrafts([...others, { ...snapshot, savedAt: now }], now) ? snapshot : null;
}

/** 같은 계정·지원서의 남긴 초안을 꺼내고 지운다. 없으면 null. */
export function takeRecoveredDraft(
  accountId: number,
  applicantId: number,
  now = Date.now(),
): MyEvaluationDraft | null {
  const drafts = readDrafts(now);
  const found = drafts.find(
    (item) => item.accountId === accountId && item.applicantId === applicantId,
  );
  if (!found) return null;
  writeDrafts(
    drafts.filter((item) => item !== found),
    now,
  );
  return found.draft;
}

/** 다른 계정이 남긴 초안을 지운다. 계정을 주지 않으면(로그아웃) 모두 지운다. */
export function forgetDraftsExcept(accountId?: number, now = Date.now()): void {
  writeDrafts(
    readDrafts(now).filter((item) => item.accountId === accountId),
    now,
  );
}
