import { useEffect, useState } from 'react';
import { Minus, Plus } from 'lucide-react';

import {
  deleteCurriculum,
  fetchCurriculum,
  saveCurriculumSteps,
} from '@/entities/curriculum/api/curriculumApi';
import type { Curriculum, CurriculumTrack } from '@/entities/curriculum/model/types';
import { getCurrentTrackLabel } from '@/entities/track/model/track';
import { ApiError } from '@/shared/api/client';
import { alertApiError } from '@/shared/lib/alertApiError';
import { useLoaded } from '@/shared/lib/useLoaded';
import { DataLoadFailedNotice } from '@/shared/ui/DataLoadFailedNotice';
import { FIELD_INPUT } from '@/shared/ui/systemStyles';
import { Tooltip } from '@/shared/ui/Tooltip';
import { UnderlineTabs } from '@/shared/ui/tabs/UnderlineTabs';
import { Toast, type ToastMessage } from '@/shared/ui/Toast';

import {
  stepsFromTitles,
  titlesOf,
  titlesWithInsertedWeek,
  titlesWithoutWeek,
  type StepTitles,
} from '../model/curriculumSteps';

/** 부문 탭. 지금 공개 중인 커리큘럼이라 지금 이름을 쓴다(분석은 AI). */
const TRACK_TABS = (['ANALYSIS', 'VISUALIZATION', 'ENGINEERING'] as const).map((id) => ({
  id,
  label: getCurrentTrackLabel(id),
})) satisfies readonly { id: CurriculumTrack; label: string }[];

/** 공식 사이트(frontend curriculum-section)가 1~7주차를 방학세션, 그 뒤를 학기세션으로 나눠 보여 준다. */
const BASE_SESSION_MAX_STEP = 7;
/** 학기세션 마지막 주차. 공식 사이트 예시 자료와 같은 19주차까지 칸을 미리 그린다. */
const TOTAL_WEEKS = 19;

/** 제목 줄 버튼. 생성 버튼(CreateButton)과 같은 알약 모양이다. */
const PILL_BTN =
  'inline-flex h-9 shrink-0 cursor-pointer items-center rounded-full px-3.5 text-xs font-normal transition-colors disabled:cursor-not-allowed disabled:opacity-40';
const PILL_OUTLINE = `${PILL_BTN} border border-slate-300 bg-white text-slate-900 hover:border-slate-400 hover:bg-slate-50`;

/** 세션 끝의 주차 더하기·빼기 버튼(점선 상자). */
const WEEK_BTN =
  'flex h-12 cursor-pointer items-center justify-center rounded-md border border-dashed border-slate-300 text-slate-400 transition-colors hover:border-slate-400 hover:bg-white hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-40';

/** 화면이 들고 있는 커리큘럼이 서버와 달라졌을 수 있어 다시 읽어야 하는 오류. */
const STALE_ERROR_CODES = new Set(['TIMEOUT', 'CURRICULUM_NOT_FOUND', 'DUPLICATE_TRACK']);

/** useLoaded에 넘기는 읽기 함수는 모듈 최상위에 둔다. */
const loadCurriculum = (track: string) => fetchCurriculum(track as CurriculumTrack);

/**
 * 부문별 커리큘럼. 평소에는 주차 내용을 글자로 보여 주고, "편집"을 누르면 주차마다 입력칸이 열린다.
 * "저장"을 누르면 그 부문 주차 전체를 한 번에 보낸다(백엔드가 목록 전체를 덮어쓴다).
 */
export function CurriculumSection() {
  const [track, setTrack] = useState<CurriculumTrack>('ANALYSIS');
  const curriculum = useLoaded(track, loadCurriculum);
  /**
   * 마지막으로 저장한 서버 응답. 저장 뒤 다시 읽기가 끝나기 전(읽는 중이거나 실패)에는 이것을 보여 준다.
   * useLoaded는 다시 읽다 실패하면 저장 전 값을 들고 있어, 그대로 쓰면 옛 내용이 보인다.
   */
  const [saved, setSaved] = useState<{ track: CurriculumTrack; value: Curriculum | null } | null>(
    null,
  );
  /** 수정 중인 주차별 글자. null이면 보기 상태다. */
  const [draft, setDraft] = useState<StepTitles | null>(null);
  /**
   * 방학세션 마지막 주차. 백엔드에는 방학·학기 구분이 없어 공식 사이트처럼 7을 기본으로 둔다.
   * 수정 중에 방학 +를 누르면 늘어나고, 보기 상태로 돌아가면 7로 되돌린다(공식 사이트는 늘 7로 나눈다).
   */
  const [baseLastWeek, setBaseLastWeek] = useState(BASE_SESSION_MAX_STEP);
  const [isSaving, setIsSaving] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const shown =
    (curriculum.isLoading || curriculum.error) && saved?.track === track
      ? saved.value
      : (curriculum.data ?? null);
  const serverSteps = shown?.curriculum_steps ?? [];
  const serverTitles = titlesOf(serverSteps);
  // 읽는 중이거나 읽지 못했으면 주차 목록을 모르므로, 덮어쓰기로 기존 주차를 지우지 않게 고치지 못하게 한다.
  const isReady = !curriculum.isLoading && !curriculum.error;
  const isEditing = draft !== null;
  const isDirty =
    isEditing &&
    JSON.stringify(stepsFromTitles(draft)) !== JSON.stringify(stepsFromTitles(serverTitles));
  // 저장하지 않은 수정이 있으면 새로고침·탭 닫기·주소 이동 전에 브라우저가 한 번 묻는다(문구는 브라우저가 정한다).
  useEffect(() => {
    if (!isDirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isDirty]);

  const trackLabel = TRACK_TABS.find((tab) => tab.id === track)?.label ?? track;

  // 보기 상태는 19주차까지 칸을 그린다. 편집 중에는 열어 둔 칸(draft 키)만큼 그려서 +·−로 늘이고 줄인다.
  const lastWeek = isEditing
    ? Math.max(baseLastWeek, ...Object.keys(draft).map(Number))
    : Math.max(TOTAL_WEEKS, ...serverSteps.map((item) => item.step));
  const weeks = Array.from({ length: lastWeek }, (_, index) => index + 1);
  const rangeOf = (from: number, to: number) => (from > to ? '없음' : `${from}~${to}주차`);
  const groups = [
    {
      label: '방학세션',
      short: '방학',
      isBase: true,
      hint: rangeOf(1, baseLastWeek),
      weeks: weeks.filter((step) => step <= baseLastWeek),
    },
    {
      label: '학기세션',
      short: '학기',
      isBase: false,
      hint: rangeOf(baseLastWeek + 1, lastWeek),
      weeks: weeks.filter((step) => step > baseLastWeek),
    },
  ];

  const focusWeek = (step: number) =>
    window.setTimeout(() => document.getElementById(`curriculum-step-${step}`)?.focus(), 0);

  /** 학기세션 끝에 빈 주차를 하나 더 연다. 비운 채 저장하면 다시 사라진다. */
  function addSemesterWeek() {
    const step = lastWeek + 1;
    setDraft((current) => ({ ...current, [step]: '' }));
    focusWeek(step);
  }

  /** 방학세션 끝에 빈 주차를 끼워 넣고 학기세션 주차 번호를 하나씩 뒤로 민다. */
  function addBaseWeek() {
    const step = baseLastWeek + 1;
    setDraft((current) => titlesWithInsertedWeek(current ?? {}, step));
    setBaseLastWeek(step);
    focusWeek(step);
  }

  /** 방학세션 마지막 주차를 빼고 학기세션 주차 번호를 하나씩 당긴다. */
  function removeBaseWeek() {
    setDraft((current) => titlesWithoutWeek(current ?? {}, baseLastWeek));
    setBaseLastWeek(baseLastWeek - 1);
  }

  /** 학기세션 마지막 주차를 뺀다. */
  function removeSemesterWeek() {
    setDraft((current) => {
      const titles = current ?? {};
      return titlesWithoutWeek(titles, Math.max(...Object.keys(titles).map(Number)));
    });
  }

  function closeEditor() {
    setDraft(null);
    setBaseLastWeek(BASE_SESSION_MAX_STEP);
  }

  function changeTrack(next: CurriculumTrack) {
    if (next === track) return;
    if (isDirty && !window.confirm('저장하지 않은 수정 내용이 사라집니다. 부문을 바꿀까요?')) {
      return;
    }
    setTrack(next);
    setSaved(null);
    closeEditor();
  }

  /**
   * 목록을 보내고 서버에서 다시 읽는다(R7-6).
   * 응답이 늦어 저장됐는지 모르거나, 다른 관리자가 먼저 지우거나 등록해 화면이 서버와 다르면 다시 읽기만 한다.
   */
  async function send(request: () => Promise<Curriculum | null>, message: string) {
    setIsSaving(true);
    try {
      const value = await request();
      setSaved({ track, value });
      closeEditor();
      curriculum.reload();
      setToast({ id: Date.now(), message, tone: 'success' });
    } catch (error) {
      alertApiError(error);
      if (error instanceof ApiError && STALE_ERROR_CODES.has(error.code)) {
        setSaved(null);
        closeEditor();
        curriculum.reload();
      }
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteAll(current: Curriculum) {
    await deleteCurriculum(current.id);
    return null;
  }

  function cancel() {
    if (isDirty && !window.confirm('고친 내용이 사라집니다. 취소할까요?')) return;
    closeEditor();
  }

  function save() {
    if (!draft) return;
    if (!isDirty) {
      closeEditor();
      return;
    }
    const steps = stepsFromTitles(draft);
    // 확인창에서 취소하면 편집을 이어 간다.
    // 주차 0개로는 덮어쓸 수 없어(백엔드 @NotEmpty) 모든 칸을 비우면 부문 커리큘럼을 지운다.
    if (steps.length === 0) {
      if (!shown) return closeEditor();
      if (!window.confirm(`모든 주차가 비어 ${trackLabel} 커리큘럼이 삭제됩니다. 저장할까요?`)) {
        return;
      }
      void send(() => deleteAll(shown), `${trackLabel} 커리큘럼을 삭제했습니다.`);
      return;
    }
    if (!window.confirm(`${trackLabel} 커리큘럼을 수정하시겠습니까?`)) {
      return;
    }
    void send(() => saveCurriculumSteps(track, shown, steps), '커리큘럼이 저장되었습니다.');
  }

  function removeAll() {
    if (!shown) return;
    if (!window.confirm(`${trackLabel} 커리큘럼 전체를 삭제할까요? 되돌릴 수 없습니다.`)) return;
    void send(() => deleteAll(shown), `${trackLabel} 커리큘럼을 삭제했습니다.`);
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4 border-b border-slate-200/80 pb-2">
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">커리큘럼</h2>
        <div className="flex items-center gap-2">
          {isEditing ? (
            <>
              {/* 지금 탭의 부문 커리큘럼만 지운다. 되돌릴 수 없어 구분선으로 취소·저장과 떨어뜨린다. */}
              <Tooltip label={`${trackLabel} 커리큘럼 삭제`} align="end">
                <button
                  type="button"
                  onClick={removeAll}
                  disabled={!shown || isSaving}
                  aria-label={`${trackLabel} 커리큘럼 삭제`}
                  className={`${PILL_BTN} text-red-600 hover:bg-red-50`}
                >
                  삭제
                </button>
              </Tooltip>
              <span className="mx-1 h-5 w-px bg-slate-200" aria-hidden="true" />
              <button
                type="button"
                onClick={cancel}
                disabled={isSaving}
                className={`${PILL_BTN} text-slate-500 hover:bg-slate-100 hover:text-slate-900`}
              >
                취소
              </button>
              <button type="button" onClick={save} disabled={isSaving} className={PILL_OUTLINE}>
                {isSaving ? '저장 중…' : '저장'}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() =>
                setDraft(Object.fromEntries(weeks.map((step) => [step, serverTitles[step] ?? ''])))
              }
              disabled={!isReady || isSaving}
              className={PILL_OUTLINE}
            >
              편집
            </button>
          )}
        </div>
      </div>

      <UnderlineTabs<CurriculumTrack>
        label="부문"
        items={TRACK_TABS}
        value={track}
        onChange={changeTrack}
      />

      {curriculum.error && <DataLoadFailedNotice onRetry={curriculum.reload} />}

      {/* 공식 사이트처럼 방학세션은 왼쪽, 학기세션은 오른쪽에 둔다. 좁은 화면에서는 위아래로 쌓는다. */}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        {groups.map((group) => (
          <section key={group.label} aria-label={group.label} className="space-y-2">
            <h3 className="flex items-baseline gap-2 text-sm font-semibold text-slate-900">
              {group.label}
              <span className="font-normal text-slate-500">{group.hint}</span>
            </h3>
            <ol aria-busy={curriculum.isLoading} className="space-y-2">
              {group.weeks.map((step) => {
                const title = serverTitles[step] ?? '';
                return (
                  <li
                    key={step}
                    className="flex items-center gap-3 rounded-md border border-slate-200 bg-white px-4 py-3"
                  >
                    <span className="w-12 shrink-0 text-sm font-semibold text-slate-900">
                      {step}주차
                    </span>
                    {isEditing ? (
                      <input
                        value={draft[step] ?? ''}
                        onChange={(event) =>
                          setDraft((current) => ({ ...current, [step]: event.target.value }))
                        }
                        disabled={isSaving}
                        placeholder="주제 입력"
                        id={`curriculum-step-${step}`}
                        aria-label={`${step}주차 내용`}
                        className={`${FIELD_INPUT} min-w-0 flex-1`}
                      />
                    ) : (
                      <p
                        // 입력칸과 같은 높이·테두리 자리·여백을 둬서 수정을 눌러도 줄 높이와 글자 위치가 그대로다.
                        className={`flex min-h-10 min-w-0 flex-1 items-center rounded-sm border border-transparent px-3 text-sm break-words ${title ? 'text-slate-900' : 'text-slate-400'}`}
                      >
                        {title || <span className="text-xs">–</span>}
                      </p>
                    )}
                  </li>
                );
              })}
            </ol>
            {isEditing && (
              // 말풍선이 버튼을 감싸므로 grid로 칸을 나눠 + 버튼이 남은 폭을 채우게 한다.
              <div className="grid grid-cols-[1fr_auto] gap-2">
                {/* 버튼이 화면 맨 아래에 있어 말풍선을 위로 띄운다. 아래로 띄우면 화면 끝에서 잘린다. */}
                <Tooltip
                  side="top"
                  label={`${group.short} ${(group.isBase ? baseLastWeek : lastWeek) + 1}주차 생성`}
                >
                  <button
                    type="button"
                    onClick={group.isBase ? addBaseWeek : addSemesterWeek}
                    disabled={isSaving}
                    aria-label={`${group.label} 주차 추가`}
                    className={`w-full ${WEEK_BTN}`}
                  >
                    <Plus size={16} aria-hidden="true" />
                  </button>
                </Tooltip>
                <Tooltip
                  label={
                    group.weeks.length === 0
                      ? '뺄 주차가 없습니다'
                      : `${group.short} ${group.weeks[group.weeks.length - 1]}주차 삭제`
                  }
                  align="end"
                  side="top"
                  isBlocked={group.weeks.length === 0}
                >
                  <button
                    type="button"
                    onClick={group.isBase ? removeBaseWeek : removeSemesterWeek}
                    disabled={isSaving || group.weeks.length === 0}
                    aria-label={`${group.label} 마지막 주차 빼기`}
                    className={`w-12 ${WEEK_BTN}`}
                  >
                    <Minus size={16} aria-hidden="true" />
                  </button>
                </Tooltip>
              </div>
            )}
          </section>
        ))}
      </div>

      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
