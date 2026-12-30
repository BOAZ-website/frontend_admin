import { useEffect, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';

import {
  deleteCurriculum,
  fetchCurriculum,
  saveCurriculumSteps,
} from '@/entities/curriculum/api/curriculumApi';
import type {
  Curriculum,
  CurriculumStep,
  CurriculumTrack,
} from '@/entities/curriculum/model/types';
import { getCurrentTrackLabel } from '@/entities/track/model/track';
import { isApiError, isResultUnknownError } from '@/shared/api/apiError';
import { alertApiError } from '@/shared/lib/alertApiError';
import { registerLeaveGuard } from '@/shared/lib/leaveGuard';
import { useLoaded } from '@/shared/lib/useLoaded';
import { formatApiError, toLoadFailure } from '@/shared/lib/formatApiError';
import { LoadFailureNotice } from '@/shared/ui/status/LoadFailureNotice';
import { FIELD_INPUT, PILL_BTN, PILL_DANGER, PILL_OUTLINE } from '@/shared/ui/systemStyles';
import { Tooltip } from '@/shared/ui/Tooltip';
import { UnderlineTabs } from '@/shared/ui/tabs/UnderlineTabs';
import { useToast } from '@/shared/ui/useToast';

import {
  draftOf,
  draftWithInsertedWeek,
  draftWithoutWeek,
  duplicatedWeeks,
  isAlreadySaved,
  isChangedByOthers,
  isSameSteps,
  stepsFromDraft,
  type StepDraft,
  type UnknownRequest,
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

/** 주차 더하기·빼기 버튼(점선 상자). 높이는 쓰는 곳에서 정한다. */
const WEEK_BTN =
  'flex cursor-pointer items-center justify-center rounded-md border border-dashed border-slate-300 text-slate-400 transition-colors hover:border-slate-400 hover:bg-white hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-40';

/** 다른 관리자가 먼저 지우거나 등록해 화면이 서버와 달라진 오류. */
const STALE_ERROR_CODES = new Set(['CURRICULUM_NOT_FOUND', 'DUPLICATE_TRACK']);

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
  /** 수정 중인 주차별 입력값. null이면 보기 상태다. */
  const [draft, setDraft] = useState<StepDraft | null>(null);
  /** 편집을 시작할 때 받은 값. 저장 직전에 서버 값과 비교한다. */
  const [base, setBase] = useState<Curriculum | null>(null);
  /** 보냈지만 결과를 알 수 없는 요청. 늦게 처리되면 서버 값이 이것이 된다. */
  const unknownSentRef = useRef<UnknownRequest[]>([]);
  /**
   * 방학세션 마지막 주차. 백엔드에는 방학·학기 구분이 없어 공식 사이트처럼 7을 기본으로 둔다.
   * 수정 중에 방학 +를 누르면 늘어나고, 보기 상태로 돌아가면 7로 되돌린다(공식 사이트는 늘 7로 나눈다).
   */
  const [baseLastWeek, setBaseLastWeek] = useState(BASE_SESSION_MAX_STEP);
  const [isSaving, setIsSaving] = useState(false);
  const { showToast, toastNode } = useToast();

  const shown = curriculum.error
    ? null
    : curriculum.isLoading && saved?.track === track
      ? saved.value
      : (curriculum.data ?? null);
  const serverSteps = shown?.curriculum_steps ?? [];
  const duplicated = duplicatedWeeks(serverSteps);
  // 읽는 중이거나 읽지 못했으면 주차 목록을 모르므로, 덮어쓰기로 기존 주차를 지우지 않게 고치지 못하게 한다.
  const isReady = !curriculum.isLoading && !curriculum.error;
  const isEditing = draft !== null;
  const isDirty =
    isEditing &&
    !isSameSteps(stepsFromDraft(draft), stepsFromDraft(draftOf(base?.curriculum_steps ?? [])));
  // 저장하지 않은 수정이 있으면 새로고침·탭 닫기·주소 이동 전에 브라우저가 한 번 묻는다(문구는 브라우저가 정한다).
  useEffect(() => {
    if (!isDirty && !isSaving) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isDirty, isSaving]);

  // 사이드바로 다른 메뉴에 갈 때도 묻는다. 저장 중에는 결과를 안내할 수 있게 머문다.
  useEffect(() => {
    if (!isDirty && !isSaving) return;
    return registerLeaveGuard(() => {
      if (!isSaving) return window.confirm('커리큘럼의 저장하지 않은 변경을 버리고 나갈까요?');
      window.alert('커리큘럼을 저장하는 중입니다. 끝난 뒤에 다시 이동해 주세요.');
      return false;
    });
  }, [isDirty, isSaving]);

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
    setDraft((current) => ({ ...current, [step]: { title: '', desc: null } }));
    focusWeek(step);
  }

  /** 방학세션 끝에 빈 주차를 끼워 넣고 학기세션 주차 번호를 하나씩 뒤로 민다. */
  function addBaseWeek() {
    const step = baseLastWeek + 1;
    setDraft((current) => draftWithInsertedWeek(current ?? {}, step));
    setBaseLastWeek(step);
    focusWeek(step);
  }

  /** step 주차를 빼고 뒤 주차 번호를 하나씩 당긴다. 방학세션 주차를 빼면 방학세션도 한 주 줄어든다. */
  function removeWeek(step: number) {
    setDraft((current) => draftWithoutWeek(current ?? {}, step));
    if (step <= baseLastWeek) setBaseLastWeek(baseLastWeek - 1);
  }

  function openEditor() {
    setBase(shown);
    setDraft({
      ...Object.fromEntries(weeks.map((step) => [step, { title: '', desc: null }])),
      ...draftOf(serverSteps),
    });
  }

  function closeEditor() {
    setDraft(null);
    setBaseLastWeek(BASE_SESSION_MAX_STEP);
    unknownSentRef.current = [];
  }

  function changeTrack(next: CurriculumTrack) {
    if (next === track || isSaving) return;
    if (isDirty && !window.confirm('저장하지 않은 변경을 버리고 부문을 바꿀까요?')) {
      return;
    }
    setTrack(next);
    setSaved(null);
    closeEditor();
  }

  /** 서버에서 다시 읽는다(R7-6). value는 다시 읽기가 끝나기 전에 보여 줄 값이다. */
  function refresh(value?: Curriculum | null) {
    setSaved(value === undefined ? null : { track, value });
    curriculum.reload();
  }

  function finish(value: Curriculum | null, message: string) {
    refresh(value);
    closeEditor();
    showToast(message);
  }

  /** 다른 관리자의 수정을 알리고, 확인을 받았을 때만 초안을 버리고 최신 값을 보여 준다. */
  function offerLatest(reason: string) {
    refresh();
    if (
      window.confirm(
        `${reason}\n입력한 내용을 버리고 최신 값을 볼까요?\n취소하면 입력한 내용이 남습니다. 필요한 내용을 복사한 뒤 편집을 다시 시작해 저장해 주세요.`,
      )
    ) {
      closeEditor();
    }
  }

  /** 주차 목록을 보낸다. steps가 비면 커리큘럼을 지운다(주차 0개로는 덮어쓸 수 없다, 백엔드 @NotEmpty). */
  async function submit(steps: CurriculumStep[], message: string) {
    let latest: Curriculum | null;
    try {
      latest = await fetchCurriculum(track);
    } catch (error) {
      alertApiError(error);
      return;
    }
    if (isAlreadySaved(latest, steps, unknownSentRef.current)) {
      finish(latest, message);
      return;
    }
    if (isChangedByOthers(latest, base, unknownSentRef.current)) {
      offerLatest(`다른 관리자가 먼저 ${trackLabel} 커리큘럼을 수정해 요청을 보내지 않았습니다.`);
      return;
    }

    try {
      // 조회와 저장 사이에 들어온 수정, 앞선 요청이 이 요청보다 늦게 반영되는 경우는 막지 못한다. 막으려면 백엔드의 버전 조건이 필요하다.
      if (steps.length > 0) {
        finish(await saveCurriculumSteps(track, latest, steps), message);
      } else if (latest) {
        await deleteCurriculum(latest.id);
        finish(null, message);
      } else {
        // 앞서 보낸 등록의 결과를 몰라 지울 대상이 아직 없다. 성공으로 알리지 않고 편집을 둔다.
        window.alert(
          '앞서 보낸 등록이 반영됐는지 알 수 없습니다. 늦게 반영될 수 있으니 잠시 뒤 다시 저장해 주세요.',
        );
      }
    } catch (error) {
      if (isResultUnknownError(error)) {
        await checkResult(error, { id: latest?.id ?? null, steps }, message);
        return;
      }
      alertApiError(error);
      if (isApiError(error) && STALE_ERROR_CODES.has(error.code)) {
        offerLatest(`다른 관리자가 먼저 ${trackLabel} 커리큘럼을 수정했습니다.`);
      }
    }
  }

  /** 결과를 알 수 없으면 서버 값을 다시 조회해 보낸 값과 같은지 본다. 다르면 초안을 둔다. */
  async function checkResult(error: unknown, sent: UnknownRequest, message: string) {
    unknownSentRef.current.push(sent);
    try {
      const value = await fetchCurriculum(track);
      if (isAlreadySaved(value, sent.steps, unknownSentRef.current)) {
        finish(value, message);
        return;
      }
      refresh(value);
    } catch {
      // 다시 조회하지 못해도 아래에서 저장 여부를 알 수 없다고 안내한다.
      refresh();
    }
    window.alert(
      `저장 여부를 알 수 없습니다. 입력한 내용은 그대로 두었습니다. 늦게 반영될 수 있으니 잠시 뒤 확인해 주세요.\n\n${formatApiError(error)}`,
    );
  }

  async function send(steps: CurriculumStep[], message: string) {
    setIsSaving(true);
    try {
      await submit(steps, message);
    } finally {
      setIsSaving(false);
    }
  }

  function cancel() {
    if (isDirty && !window.confirm('고친 내용을 저장하지 않고 편집을 끝낼까요?')) return;
    closeEditor();
  }

  function save() {
    if (!draft) return;
    // 결과를 모르는 요청이 있으면 처음 값으로 되돌렸어도 서버 값을 확인하고 보낸다.
    if (!isDirty && unknownSentRef.current.length === 0) {
      closeEditor();
      return;
    }
    const steps = stepsFromDraft(draft);
    // 확인창에서 취소하면 편집을 이어 간다.
    if (steps.length === 0) {
      if (!window.confirm(`모든 주차가 비어 ${trackLabel} 커리큘럼이 삭제됩니다. 저장할까요?`)) {
        return;
      }
      void send(steps, `${trackLabel} 커리큘럼을 삭제했습니다.`);
      return;
    }
    if (!window.confirm(`${trackLabel} 커리큘럼을 저장할까요?`)) {
      return;
    }
    void send(steps, `${trackLabel} 커리큘럼을 저장했습니다.`);
  }

  function removeAll() {
    if (!base) return;
    if (!window.confirm(`${trackLabel} 커리큘럼 전체를 삭제할까요? 되돌릴 수 없습니다.`)) return;
    void send([], `${trackLabel} 커리큘럼을 삭제했습니다.`);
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
                  disabled={!base || isSaving}
                  aria-label={`${trackLabel} 커리큘럼 삭제`}
                  className={PILL_DANGER}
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
              onClick={openEditor}
              disabled={!isReady || isSaving || duplicated.length > 0}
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

      {curriculum.error && (
        <LoadFailureNotice
          failure={toLoadFailure(curriculum.error)}
          onRetry={curriculum.reload}
          isRetrying={curriculum.isLoading}
          title="커리큘럼을 불러오지 못했습니다."
        />
      )}

      {duplicated.length > 0 && (
        <p
          role="alert"
          className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
        >
          {duplicated.join(', ')}주차가 여러 개 등록돼 있어 편집할 수 없습니다. 저장하면 하나만 남을
          수 있으니 개발 담당자에게 알려 주세요.
        </p>
      )}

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
                const removeLabel = `${group.short} ${step}주차 삭제`;
                const title = serverSteps
                  .filter((item) => item.step === step)
                  .map((item) => item.title)
                  .join(' / ');
                return (
                  <li key={step} className="flex gap-2">
                    <div className="flex min-w-0 flex-1 items-center gap-3 rounded-md border border-slate-200 bg-white px-4 py-3">
                      <span className="w-12 shrink-0 text-sm font-semibold text-slate-900">
                        {step}주차
                      </span>
                      {isEditing ? (
                        <input
                          value={draft[step]?.title ?? ''}
                          onChange={(event) =>
                            setDraft((current) => ({
                              ...current,
                              [step]: {
                                desc: current?.[step]?.desc ?? null,
                                title: event.target.value,
                              },
                            }))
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
                          className={`flex min-h-10 min-w-0 flex-1 items-center rounded-sm border border-transparent px-3 text-sm break-words ${title ? 'text-slate-900' : 'text-slate-500'}`}
                        >
                          {title || <span className="text-xs">내용 없음</span>}
                        </p>
                      )}
                    </div>
                    {isEditing && (
                      // 행 높이(58px)에 가까운 폭(w-16, 56px)으로 거의 정사각형을 만든다. 높이는 행에 맞춰 늘어난다.
                      <Tooltip label={removeLabel} align="end">
                        <button
                          type="button"
                          onClick={() => removeWeek(step)}
                          disabled={isSaving}
                          aria-label={removeLabel}
                          className={`h-full w-16 ${WEEK_BTN}`}
                        >
                          <Minus size={16} aria-hidden="true" />
                        </button>
                      </Tooltip>
                    )}
                  </li>
                );
              })}
            </ol>
            {isEditing && (
              // 말풍선이 버튼을 inline-flex로 감싸므로 grid 칸에 넣어 + 버튼이 줄 폭(− 칸 끝까지)을 채우게 한다.
              <div className="grid">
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
                    className={`h-12 w-full ${WEEK_BTN}`}
                  >
                    <Plus size={16} aria-hidden="true" />
                  </button>
                </Tooltip>
              </div>
            )}
          </section>
        ))}
      </div>

      {toastNode}
    </div>
  );
}
