/**
 * 업무상 "오늘"(한국 날짜)의 단일 출처. 오늘을 계산하는 곳은 이 파일의 함수를 쓴다.
 *
 * 임시 API를 쓰는 개발 모드에서는 개발자가 저장한 기준 날짜(DEV_TODAY_KEY)로 날짜를 바꿀 수 있다.
 * 날짜만 저장값으로 바뀌고 시·분·초는 실제 한국 시각이다. 자정을 넘겨도 날짜는 저장값에 고정된다.
 * 임시 DB를 연 탭은 그때의 날짜를 메모리에 고정한다(pinDevToday). 다른 탭이 저장값을 바꿔도 따라가지 않는다.
 * 입력 상한, 기록 시각, ID, 실제 만료 시각은 이 함수를 쓰지 않는다(실제 시각이어야 한다).
 * 예외: 임시 API의 출결 제출 시각은 마감 판정과 어긋나지 않게 이 시계를 쓴다(submittedAtNow).
 */
import { shouldUseMockApi } from '@/shared/api/client';

import { isValidIsoDate, kstDateTime } from './date';
import { readStorage } from './storage';

/** 개발 모드의 기준 날짜(YYYY-MM-DD). DevClockPanel도 이 상수로 읽고 쓴다. */
export const DEV_TODAY_KEY = 'boaz_dev_today';

let pinned: string | undefined;

/** 이 탭의 업무상 오늘을 고정한다. null이면 지금의 실제 오늘. */
export function pinDevToday(date: string | null): void {
  pinned = undefined;
  pinned = date ?? todayKst();
}

/** 고정했거나 저장된 기준 날짜. 임시 API를 쓰는 개발 모드가 아니거나, 값이 없거나, 없는 날짜면 null. */
export function devTodayOverride(): string | null {
  if (!import.meta.env?.DEV || !shouldUseMockApi()) return null;
  const value = pinned ?? readStorage(DEV_TODAY_KEY);
  return value && isValidIsoDate(value) ? value : null;
}

/** 업무상 지금(한국 시각, YYYY-MM-DDTHH:mm:ss). 모집 공고 접수 기간처럼 시각까지 비교할 때 쓴다. */
export function nowKst(): string {
  const real = kstDateTime();
  const override = devTodayOverride();
  return override ? `${override}${real.slice(10)}` : real;
}

/** 업무상 오늘(한국 날짜, YYYY-MM-DD). */
export function todayKst(): string {
  return nowKst().slice(0, 10);
}
