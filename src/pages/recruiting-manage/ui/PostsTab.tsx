import { useEffect, useRef, useState } from 'react';
import { CircleAlert, ExternalLink, Pencil } from 'lucide-react';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { EmptyState } from '@/shared/ui/empty/EmptyState';

import { useQuestions } from '@/entities/recruitment/model/useQuestions';
import type { RecruitmentsState } from '@/entities/recruitment/model/useRecruitments';
import type { Recruitment } from '@/entities/recruitment/model/types';
import { isResultUnknownError } from '@/shared/api/apiError';
import { alertApiError } from '@/shared/lib/alertApiError';
import { nowKst } from '@/shared/lib/clock';
import { CreateButton } from '@/shared/ui/CreateButton';
import { toLoadFailure } from '@/shared/lib/formatApiError';
import { LoadFailureNotice } from '@/shared/ui/status/LoadFailureNotice';
import { DatePickerField } from '@/shared/ui/DatePickerField';
import { FieldError } from '@/shared/ui/field/FieldError';
import { FormField } from '@/shared/ui/field/FormField';
import { EDIT_BADGE, EDIT_FIELD_LABEL, FIELD_INPUT } from '@/shared/ui/systemStyles';

import {
  buildSchedule,
  changedPeriod,
  DOCUMENT_STEP,
  EVENT_STEPS,
  EXTRA_STEPS,
  isSingleDayStep,
  missingBeforeOpenOf,
  periodUpdateOf,
  RECRUIT_STEPS,
  recruitmentStatusOf,
  scheduleStepsOf,
  rangeError,
  stepDatesErrors,
  invalidDateErrors,
  type InvalidDates,
  stepDatesOf,
  stepPhaseOf,
  toDateTime,
  type ExtraStep,
  type RangeError,
  type RangePart,
  type RecruitmentStatus,
  type StepDates,
  type StepPhase,
} from '../model/recruitmentView';
import { RecruitingDialog } from './RecruitingDialog';
import { finishOnEnter } from './finishOnEnter';

/** 상태 태그와 일정 점을 다시 계산하는 간격. */
const NOW_REFRESH_MS = 60_000;

/** 카드 상태 이름. 모집 중의 범위는 recruitmentStatusOf(접수 시작~마감 일시, 백엔드 is_active와 같음)를 따른다. */
const STATUS_LABEL: Record<RecruitmentStatus, string> = {
  UPCOMING: '모집 예정',
  ACTIVE: '모집 중',
  DONE: '모집 완료',
};

/** 상태 태그. 프로젝트 카드 태그(content-archive ArchiveCard CARD_TAG)와 같은 모양이다. */
const STATUS_TAG =
  'rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs font-normal text-slate-600';

/** 등록·수정 창의 입력값. recruitmentId가 null이면 새 공고다. */
interface PostDraft {
  recruitmentId: number | null;
  term: string;
  /** 'YYYY-MM-DD' */
  startDate: string;
  endDate: string;
  brochureUrl: string;
  /** 서류 모집 뒤 단계별 날짜(서류 모집은 접수 기간). */
  steps: Record<ExtraStep, StepDates>;
}

const STEP_PHASE_LABEL: Record<StepPhase, string> = { DONE: '끝남', NOW: '진행 중', NEXT: '예정' };

/**
 * 끝난 단계는 회색으로 채우고, 남은 단계는 연한 테두리 빈 원이다.
 * 진행 중은 끝난 단계와 같은 진한 회색 테두리의 빈 원이라, 남은 단계의 연한 테두리와 구분된다.
 */
const STEP_DOT: Record<StepPhase, string> = {
  DONE: 'bg-slate-500',
  NOW: 'border-2 border-slate-500 bg-white',
  NEXT: 'border-2 border-slate-300 bg-white',
};

/** 'YYYY-MM-DD' → 'MM.DD' */
const monthDay = (value: string) => value.slice(5, 10).replace('-', '.');

function draftOf(recruitment: Recruitment): PostDraft {
  return {
    recruitmentId: recruitment.recruitment_id,
    term: String(recruitment.term),
    startDate: recruitment.start_date.slice(0, 10),
    endDate: recruitment.end_date.slice(0, 10),
    brochureUrl: recruitment.brochure_url ?? '',
    steps: stepDatesOf(recruitment.schedule),
  };
}

/** 등록·수정 창의 칸별 오류. document는 서류 모집 기간이다. 오류가 없는 칸은 값이 없다. */
type PostErrors = { term?: string } & Partial<Record<'document' | ExtraStep, RangeError>>;

/** 기간마다 마지막으로 고친 칸. 순서 오류를 그 칸에 단다. */
type LastEdited = Partial<Record<'document' | ExtraStep, RangePart>>;

/**
 * 저장할 때의 검사. 프로젝트 편집 창처럼 문구를 그 칸 아래에 보인다. 기수 중복은 서버가 막는다.
 * 기수와 서류 모집 기간(접수 기간)은 백엔드 recruitment 표에서 NOT NULL이라 필수다.
 */
function draftErrors(
  draft: PostDraft,
  lastEdited: LastEdited,
  invalidDates: InvalidDates,
): PostErrors {
  const errors: PostErrors = stepDatesErrors(draft.steps, lastEdited);
  const term = draft.term.trim();
  if (!term) errors.term = '기수를 입력해 주세요.';
  else if (!/^\d+$/.test(term)) errors.term = '숫자만 입력해 주세요.';
  else if (Number(term) === 0) errors.term = '1 이상으로 입력해 주세요.';
  const document = rangeError(draft.startDate, draft.endDate, true, lastEdited.document);
  if (document) errors.document = document;
  // 잘못 친 날짜는 빈 값으로 넘어와 일정이 지워진 채 저장될 수 있어, 다른 오류보다 먼저 알린다.
  return { ...errors, ...invalidDateErrors(invalidDates) };
}

/** 화면 위쪽부터 본 첫 오류 칸의 id. 기간 오류는 target 칸(둘 다면 시작일)이다. */
function firstInvalidField(errors: PostErrors): string | null {
  if (errors.term) return 'post-term';
  const fields = [
    ['post-document', errors.document],
    ...EXTRA_STEPS.map((name, index) => [`post-step-${index}`, errors[name]] as const),
  ] as const;
  for (const [prefix, error] of fields) {
    if (error) return `${prefix}-${error.target === 'end' ? 'end' : 'start'}`;
  }
  return null;
}

/** 오류가 있는 칸은 테두리를 빨갛게 한다(프로젝트 편집 창과 같음). */
const inputClass = (error: string | undefined) =>
  `${FIELD_INPUT} ${error ? 'border-red-600!' : ''}`;

interface PostsTabProps {
  state: RecruitmentsState;
  onToast: (message: string) => void;
}

/** 모집 공고 관리(REC-POST). 목록·등록·수정·삭제와 홍보 책자 열기. */
export function PostsTab({ state, onToast }: PostsTabProps) {
  const [draft, setDraft] = useState<PostDraft | null>(null);
  const [errors, setErrors] = useState<PostErrors>({});
  // 저장할 때만 읽으므로 화면을 다시 그릴 필요가 없어 ref에 둔다.
  const lastEdited = useRef<LastEdited>({});
  const invalidDates = useRef<InvalidDates>({});
  const setValidity = (field: keyof InvalidDates, part: RangePart, error: string | null) => {
    invalidDates.current = {
      ...invalidDates.current,
      [field]: { ...invalidDates.current[field], [part]: error ?? undefined },
    };
  };
  const [isSaving, setIsSaving] = useState(false);
  // 열어 둔 채 시간이 지나도 상태 태그와 일정 점이 바뀌게 1분마다 지금 시각을 다시 읽는다.
  const [now, setNow] = useState(nowKst);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(nowKst()), NOW_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);

  const openNew = () => {
    setDraft({
      recruitmentId: null,
      term: '',
      // 날짜는 운영진이 직접 고르게 비워 둔다(오늘 날짜를 미리 채우면 실수로 그대로 저장될 수 있음).
      startDate: '',
      endDate: '',
      brochureUrl: '',
      steps: stepDatesOf([]),
    });
  };

  const closeDraft = () => {
    setDraft(null);
    setErrors({});
    lastEdited.current = {};
    invalidDates.current = {};
  };

  /** 입력을 바꾸면 그 칸의 오류 문구를 지운다. */
  const edit = (next: Partial<PostDraft>, field: keyof PostErrors) => {
    if (!draft) return;
    setDraft({ ...draft, ...next });
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const handleSave = async () => {
    if (!draft) return;
    const found = draftErrors(draft, lastEdited.current, invalidDates.current);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      // 틀린 칸이 있으면 요청을 보내지 않고 화면 위쪽 첫 칸으로 포커스를 옮긴다.
      const first = firstInvalidField(found);
      if (first) document.getElementById(first)?.focus();
      return;
    }
    const period = {
      term: Number(draft.term),
      start_date: toDateTime(draft.startDate, 'start'),
      end_date: toDateTime(draft.endDate, 'end'),
    };
    const brochureUrl = draft.brochureUrl.trim();
    setIsSaving(true);
    try {
      if (draft.recruitmentId === null) {
        await state.create({
          ...period,
          schedule: buildSchedule([], draft.startDate, draft.endDate, draft.steps),
          ...(brochureUrl ? { brochure_url: brochureUrl } : {}),
        });
      } else {
        const original = state.recruitments?.find((r) => r.recruitment_id === draft.recruitmentId);
        await state.update(draft.recruitmentId, {
          term: period.term,
          ...periodUpdateOf(original, draft.startDate, draft.endDate),
          // 창에서 단계 날짜를 늘 고칠 수 있으므로 일정은 매번 통째로 보낸다(서버가 배열 전체를 교체함).
          schedule: buildSchedule(
            original?.schedule ?? [],
            draft.startDate,
            draft.endDate,
            draft.steps,
            // 접수 기간을 그대로 두었으면 저장된 서류 모집 단계도 그대로 둔다.
            original !== undefined &&
              Object.keys(changedPeriod(original, draft.startDate, draft.endDate)).length === 0,
          ),
          brochure_url: brochureUrl || null,
        });
      }
    } catch (error) {
      if (isResultUnknownError(error)) {
        // 서버가 이미 저장했을 수 있어 같은 요청을 다시 보내면 공고가 중복될 수 있다.
        // 창을 닫고 목록을 다시 읽어 반영 여부를 확인하게 한다(아카이빙 화면과 같은 처리).
        window.alert(
          '저장 결과를 확인하지 못했습니다. 다시 저장하기 전에 목록에서 공고가 반영됐는지 확인해 주세요.',
        );
        closeDraft();
        state.reload();
      } else {
        alertApiError(error); // 입력은 그대로 둔다
      }
      return;
    } finally {
      setIsSaving(false);
    }
    closeDraft();
    onToast(`제${period.term}기 모집 공고를 저장했습니다.`);
  };

  const handleDelete = async () => {
    const recruitment = state.recruitments?.find((r) => r.recruitment_id === draft?.recruitmentId);
    if (
      !recruitment ||
      !window.confirm(
        `제${recruitment.term}기 모집 공고를 삭제할까요?\n문항이나 지원자가 있으면 삭제되지 않습니다.`,
      )
    ) {
      return;
    }
    setIsSaving(true);
    try {
      await state.remove(recruitment.recruitment_id);
    } catch (error) {
      alertApiError(error); // 창은 그대로 둔다
      return;
    } finally {
      setIsSaving(false);
    }
    closeDraft();
    onToast(`제${recruitment.term}기 모집 공고를 삭제했습니다.`);
  };

  /** column은 하루짜리 단계를 둘 날짜 열이다. 기간은 늘 1~3열(시작일 ~ 종료일)을 쓴다. */
  const renderStepField = (name: ExtraStep, column: DateColumn) => {
    if (!draft) return null;
    const dates = draft.steps[name];
    const setDate = (part: RangePart, value: string) => {
      lastEdited.current[name] = part;
      edit({ steps: { ...draft.steps, [name]: { ...dates, [part]: value } } }, name);
    };
    if (isSingleDayStep(name)) {
      return (
        <DateField
          key={name}
          title={name}
          value={dates.start}
          onChange={(start) => setDate('start', start)}
          onValidityChange={(_isValid, error) => setValidity(name, 'start', error)}
          error={errors[name]?.message}
          errorId={`post-step-${EXTRA_STEPS.indexOf(name)}-error`}
          id={`post-step-${EXTRA_STEPS.indexOf(name)}-start`}
          column={column}
        />
      );
    }
    return (
      <DateRangeField
        key={name}
        title={`${name} 기간`}
        step={name}
        start={dates.start}
        end={dates.end}
        onStart={(start) => setDate('start', start)}
        onEnd={(end) => setDate('end', end)}
        onValidityChange={(part, error) => setValidity(name, part, error)}
        error={errors[name]}
        // 단계 이름에 띄어쓰기가 있어 id에는 순서 번호를 쓴다.
        idPrefix={`post-step-${EXTRA_STEPS.indexOf(name)}`}
      />
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4 border-b border-slate-200/80 pb-2">
        <h2 className="min-w-0 text-2xl font-bold tracking-tight text-slate-900">
          <FadeOverflowText text="모집 공고" />
        </h2>
        {/* 프로젝트 화면처럼 버튼 글자는 종류 이름만 두고, 화면 낭독기에는 할 일을 읽어 준다. */}
        <CreateButton
          label="모집 공고"
          aria-label="새 모집 공고 등록"
          onClick={openNew}
          disabled={state.recruitments === null}
        />
      </div>

      {state.error && (
        <LoadFailureNotice
          failure={toLoadFailure(state.error)}
          onRetry={state.reload}
          isRetrying={state.isLoading}
          title="모집 공고를 불러오지 못했습니다."
        />
      )}
      {state.recruitments === null && !state.error && (
        <p role="status" className="text-xs text-slate-500">
          모집 공고를 불러오는 중입니다.
        </p>
      )}
      {state.recruitments?.length === 0 && (
        <EmptyState variant="first" title="등록된 모집 공고가 없습니다." />
      )}

      {state.recruitments?.map((recruitment) => {
        const steps = scheduleStepsOf(recruitment.schedule);
        const canEdit = !state.isLoading && state.error === null;
        const openEditor = () => setDraft(draftOf(recruitment));
        // 일정의 날짜 글자를 끌어 골랐을 때는 창을 열지 않는다(고른 글자를 복사할 수 있게).
        const openEditorUnlessSelecting = () => {
          if (window.getSelection()?.isCollapsed === false) return;
          openEditor();
        };
        return (
          // 프로젝트·수료자 후기 카드처럼 카드 전체를 눌러 수정 창을 연다. 홍보 책자 링크만 그 위(z-20)에 둔다.
          <section
            key={recruitment.recruitment_id}
            className="group relative rounded-md border border-slate-200 bg-white p-6 outline-offset-2 outline-slate-400 transition-colors has-[>button:focus-visible]:outline-2 hover:border-slate-300"
          >
            <button
              type="button"
              onClick={openEditor}
              disabled={!canEdit}
              aria-label={`제${recruitment.term}기 모집 공고 수정`}
              className="absolute inset-0 z-10 cursor-pointer rounded-md focus-visible:shadow-none! disabled:cursor-default"
            />
            {/* 수료자 후기 카드처럼 마우스를 올리거나 키보드로 고르면 오른쪽 위에 연필 원이 뜬다. */}
            <span aria-hidden="true" className={EDIT_BADGE}>
              <Pencil size={14} strokeWidth={2} />
            </span>
            {/* 오른쪽 여백(pr-5)은 마우스를 올리면 뜨는 연필 원(오른쪽 8~38px)에 링크가 가리지 않을 만큼만 둔다. */}
            <div className="flex flex-wrap items-center justify-between gap-3 pr-5">
              <div className="flex items-center gap-3">
                <h3 className="text-lg font-bold tracking-tight text-slate-900">
                  {/* 백엔드 공고에는 제목 필드가 없어 기수(term)로 만든다. */}
                  {recruitment.term}기 모집
                </h3>
                <span className={STATUS_TAG}>
                  {STATUS_LABEL[recruitmentStatusOf(recruitment, now)]}
                </span>
              </div>
              {/* 빠진 항목 알림은 홍보 책자 링크 자리에 짧게 붙인다. */}
              <div className="flex items-center gap-4">
                {recruitment.end_date >= now && <MissingBeforeOpen recruitment={recruitment} />}
                <BrochureLink url={recruitment.brochure_url} />
              </div>
            </div>
            {/* 접수 기간은 아래 일정의 서류 모집 단계로 보인다. 일정이 비어 있을 때만 여기 적는다. */}
            {steps.length === 0 && (
              <p className="mt-2 text-sm tabular-nums text-slate-500">
                접수 {recruitment.start_date.slice(0, 10)} – {recruitment.end_date.slice(0, 10)}
              </p>
            )}

            {steps.length > 0 && (
              // 카드 전체를 덮는 수정 버튼(z-10)보다 위에 둔다. 버튼 밑에 있으면 카드가 좁을 때 가로 스크롤을 할 수 없다.
              // 그래서 이 영역을 마우스로 눌러도 수정 창을 연다. 키보드는 위의 수정 버튼으로 연다.
              // 좁은 화면에서 방향키로 넘길 수 있게 Tab으로 들어온다(표 스크롤 상자 ScrollTableBox와 같음).
              <div
                role="region"
                tabIndex={0}
                aria-label={`${recruitment.term}기 모집 일정`}
                onClick={canEdit ? openEditorUnlessSelecting : undefined}
                className={`relative z-20 mt-5 overflow-x-auto border-t border-slate-100 pt-5 ${canEdit ? 'cursor-pointer' : ''}`}
              >
                {/* 공식 사이트 모집 일정처럼 날짜 · 점 · 단계 이름 상자를 세로로 두고 점을 선으로 잇는다.
                    저장된 단계를 sequence 순서대로 모두 그린다(scheduleStepsOf). */}
                <ol
                  aria-label="전형별 상세 일정"
                  className="grid"
                  style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(7rem, 1fr))` }}
                >
                  {steps.map((step, index) => {
                    const phase = stepPhaseOf(step, now.slice(0, 10));
                    const isDone = phase === 'DONE';
                    return (
                      <li
                        key={`${step.sequence}-${step.step}`}
                        className="flex flex-col items-center text-center"
                      >
                        <span
                          className={`text-sm tabular-nums ${isDone ? 'text-slate-500' : 'text-slate-700'}`}
                        >
                          {!step.end || step.end === step.start
                            ? monthDay(step.start)
                            : `${monthDay(step.start)} ~ ${monthDay(step.end)}`}
                        </span>
                        <span className="relative my-3 flex h-3.5 w-full justify-center">
                          {index > 0 && (
                            <span className="absolute left-0 right-1/2 top-1/2 h-px bg-slate-300" />
                          )}
                          {index < steps.length - 1 && (
                            <span className="absolute left-1/2 right-0 top-1/2 h-px bg-slate-300" />
                          )}
                          <span
                            title={STEP_PHASE_LABEL[phase]}
                            className={`relative size-3.5 rounded-full ${STEP_DOT[phase]}`}
                          />
                          <span className="sr-only">{STEP_PHASE_LABEL[phase]}</span>
                        </span>
                        <span
                          className={`w-[calc(100%-0.75rem)] rounded-md bg-slate-100 px-2 py-2 text-xs font-semibold ${isDone ? 'text-slate-600' : 'text-slate-900'}`}
                        >
                          {step.step}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}
          </section>
        );
      })}

      {draft && (
        <RecruitingDialog
          title={draft.recruitmentId === null ? '새 모집 공고 등록' : '모집 공고 수정'}
          isSaving={isSaving}
          draft={draft}
          onClose={closeDraft}
          onSave={() => void handleSave()}
          onDelete={draft.recruitmentId === null ? undefined : () => void handleDelete()}
          width="2xl"
          isNew={draft.recruitmentId === null}
        >
          {/* 창 안의 모든 줄이 같은 열(FORM_GRID)을 써서 칸의 왼쪽·오른쪽 끝이 위아래로 맞는다. */}
          <div>
            <div className={FORM_GRID}>
              {/* 칸 이름·필수 표시·칸 아래 오류는 프로젝트 편집 창과 같은 FormField를 쓴다. */}
              <FormField
                label="모집 기수"
                isRequired
                inputId="post-term"
                error={errors.term}
                errorId="post-term-error"
              >
                <input
                  id="post-term"
                  // 프로젝트 창처럼 type="number"의 위아래 화살표를 없애려고 글자 입력칸을 쓴다(검사는 draftErrors).
                  type="text"
                  inputMode="numeric"
                  value={draft.term}
                  onChange={(event) => edit({ term: event.target.value }, 'term')}
                  // Enter를 누르면 입력을 끝낸다(한글 조합 중이면 조합이 끝난 뒤).
                  {...finishOnEnter}
                  placeholder="기수 입력"
                  aria-invalid={errors.term ? true : undefined}
                  aria-describedby={errors.term ? 'post-term-error' : undefined}
                  className={inputClass(errors.term)}
                />
              </FormField>
              <div className="col-span-3 col-start-3">
                <FormField label="홍보책자 링크" inputId="post-brochure">
                  <input
                    id="post-brochure"
                    type="url"
                    value={draft.brochureUrl}
                    onChange={(event) => setDraft({ ...draft, brochureUrl: event.target.value })}
                    {...finishOnEnter}
                    placeholder="https://로 시작하는 주소 입력"
                    className={FIELD_INPUT}
                  />
                </FormField>
              </div>
            </div>
            {/* 서류 모집 기간이 곧 접수 기간이다. 저장은 두 묶음을 한 schedule 배열로 이어 붙인다. */}
            <section aria-labelledby="post-recruit-steps" className={STEP_GROUP}>
              <h3 id="post-recruit-steps" className={STEP_GROUP_TITLE}>
                모집 일정
              </h3>
              <div className={STEP_ROWS}>
                <DateRangeField
                  title={`${DOCUMENT_STEP} 기간`}
                  step={DOCUMENT_STEP}
                  isRequired
                  start={draft.startDate}
                  end={draft.endDate}
                  onStart={(startDate) => {
                    lastEdited.current.document = 'start';
                    edit({ startDate }, 'document');
                  }}
                  onEnd={(endDate) => {
                    lastEdited.current.document = 'end';
                    edit({ endDate }, 'document');
                  }}
                  onValidityChange={(part, error) => setValidity('document', part, error)}
                  error={errors.document}
                  idPrefix="post-document"
                />
                {RECRUIT_STEPS.map((name) => renderStepField(name, 'last'))}
              </div>
            </section>
            <section aria-labelledby="post-event-steps" className={STEP_GROUP}>
              <h3 id="post-event-steps" className={STEP_GROUP_TITLE}>
                행사 일정
              </h3>
              <div className={STEP_ROWS}>
                {/* 행사 일정은 기간이 없어 왼쪽부터 기수·홍보책자 링크와 같은 간격으로 붙여 놓는다. */}
                {EVENT_STEPS.map((name, index) => renderStepField(name, DATE_COLUMNS[index % 3]))}
              </div>
            </section>
          </div>
        </RecruitingDialog>
      )}
    </div>
  );
}

/**
 * 등록·수정 창의 열. 날짜 칸 세 개가 창 너비를 나눠 갖는다: [시작일] ~ [종료일] (사이) [하루짜리 날짜].
 * 칸 사이(2·4열) 너비가 같아 세 칸의 간격이 모두 같다. 2열에는 기간의 물결표가 들어간다.
 * 기수는 1열, 홍보책자 링크는 3~5열이라 링크 왼쪽 끝이 종료일 칸과, 오른쪽 끝이 창 오른쪽 끝과 맞는다.
 */
const FORM_GRID = 'grid grid-cols-[1fr_0.75rem_1fr_0.75rem_1fr] gap-x-2';

/**
 * 일정 묶음(모집·행사). 묶음 사이를 선으로 나누고 칸 이름보다 진한 제목을 둔다.
 * 선 위는 앞 줄의 오류 한 줄(20px), 선 아래는 pt-5(20px)라 선 위아래 간격이 같다.
 */
const STEP_GROUP = 'border-t border-slate-100 pt-5';
const STEP_GROUP_TITLE = 'mb-3 text-base font-semibold text-slate-900';
/** 일정 줄 사이 간격. 기간 칸이 오류 한 줄 높이를 늘 잡아 두므로 좁게 둔다. */
const STEP_ROWS = `${FORM_GRID} gap-y-1`;

interface DateRangeFieldProps {
  /** 칸 이름. 예: '서류 모집 기간' */
  title: string;
  /** 스크린리더 이름표에 붙일 단계 이름. */
  step: string;
  isRequired?: boolean;
  start: string;
  end: string;
  onStart: (value: string) => void;
  onEnd: (value: string) => void;
  /** 칸 글자가 날짜로 틀린 이유가 바뀔 때(맞거나 비었으면 null). */
  onValidityChange: (part: RangePart, error: string | null) => void;
  /** 이 기간의 오류. target 칸만 빨간 테두리로 표시하고, 문구도 그 칸 바로 아래에 둔다. */
  error?: RangeError;
  /** 오류 문구 id의 앞부분. 시작일·종료일 문구는 각각 -start-error, -end-error를 붙인다. */
  idPrefix: string;
}

/**
 * 칸 이름 + 시작일 ~ 종료일 두 칸 + 칸마다 아래 오류 한 줄. 종료일을 비우면 하루짜리로 저장한다.
 * FormField는 오류 한 줄을 칸 묶음 전체 아래에 두므로, 칸별 문구를 위해 따로 만든다(칸 이름 모양은 같음).
 */
function DateRangeField({
  title,
  step,
  isRequired,
  start,
  end,
  onStart,
  onEnd,
  onValidityChange,
  error,
  idPrefix,
}: DateRangeFieldProps) {
  const startError =
    error?.target === 'start' || error?.target === 'both' ? error.message : undefined;
  const endError = error?.target === 'end' || error?.target === 'both' ? error.message : undefined;
  const startErrorId = startError ? `${idPrefix}-start-error` : undefined;
  const endErrorId = endError ? `${idPrefix}-end-error` : undefined;
  // 바깥 FORM_GRID의 1~3열을 그대로 써서(subgrid) 시작일·종료일 칸이 다른 줄의 칸과 맞는다.
  return (
    <div className="col-span-3 col-start-1 grid grid-cols-subgrid items-center">
      <span className={`col-span-3 ${EDIT_FIELD_LABEL}`}>
        {title} {isRequired && <span className="font-bold text-slate-400">*</span>}
      </span>
      <DatePickerField
        id={`${idPrefix}-start`}
        ariaLabel={`${step} 시작일`}
        value={start}
        onChange={onStart}
        onValidityChange={(_isValid, error) => onValidityChange('start', error)}
        errorId={startErrorId}
      />
      <span className="text-center text-slate-400" aria-hidden="true">
        ~
      </span>
      <DatePickerField
        id={`${idPrefix}-end`}
        ariaLabel={`${step} 종료일`}
        value={end}
        min={start || undefined}
        alignRight
        onChange={onEnd}
        onValidityChange={(_isValid, error) => onValidityChange('end', error)}
        errorId={endErrorId}
      />
      <FieldError id={startErrorId} error={startError} />
      <span aria-hidden="true" />
      <FieldError id={endErrorId} error={endError} />
    </div>
  );
}

/** FORM_GRID에서 날짜 칸이 들어가는 열: 1열(시작일 자리), 3열(종료일 자리), 5열(창 오른쪽 끝). */
type DateColumn = 'first' | 'second' | 'last';
const DATE_COLUMNS: readonly DateColumn[] = ['first', 'second', 'last'];
const DATE_COLUMN_CLASS: Record<DateColumn, string> = {
  first: 'col-start-1',
  second: 'col-start-3',
  last: 'col-start-5',
};

interface DateFieldProps {
  title: string;
  value: string;
  onChange: (value: string) => void;
  onValidityChange: (isValid: boolean, error: string | null) => void;
  /** 잘못 친 날짜 오류. 있을 때만 칸 아래에 한 줄을 둔다. */
  error?: string;
  errorId: string;
  /** 입력칸 id. 저장에 실패하면 이 칸으로 포커스를 옮긴다. */
  id: string;
  /** 놓을 열. 마지막 열은 창 오른쪽 끝에 붙으므로 달력을 칸 오른쪽에 맞춰 연다. */
  column: DateColumn;
}

/**
 * 하루짜리 단계(발표·OT 등)의 칸 이름 + 날짜 한 칸. 순서 오류가 생기지 않아 오류 줄을 잡아 두지 않고,
 * 잘못 친 날짜 오류가 있을 때만 그린다. 그래서 평소에는 마지막 줄(행사 일정)이 이 칸뿐이면 칸 아래 빈 줄 없이
 * 바닥글과의 간격이 창 위쪽 간격과 같다.
 */
function DateField({
  title,
  value,
  onChange,
  onValidityChange,
  error,
  errorId,
  id,
  column,
}: DateFieldProps) {
  return (
    <div className={DATE_COLUMN_CLASS[column]}>
      <span className={EDIT_FIELD_LABEL}>{title}</span>
      <DatePickerField
        id={id}
        ariaLabel={`${title} 날짜`}
        value={value}
        onChange={onChange}
        onValidityChange={onValidityChange}
        errorId={error ? errorId : undefined}
        alignRight={column === 'last'}
      />
      {error && <FieldError id={errorId} error={error} />}
    </div>
  );
}

/**
 * 아직 접수가 끝나지 않은 공고에서, 지원 전에 채워야 하는데 빠진 항목을 한 줄로 알린다. 다 채우면 그리지 않는다.
 * 문항은 공고마다 따로 읽는다(끝나지 않은 공고는 보통 한두 개라 요청도 그만큼이다).
 */
function MissingBeforeOpen({ recruitment }: { recruitment: Recruitment }) {
  const { questions } = useQuestions(recruitment.recruitment_id);
  const missing = missingBeforeOpenOf(recruitment, questions);
  if (missing.length === 0) return null;
  return (
    <p className="flex items-center gap-1 text-sm text-slate-500">
      <CircleAlert size={13} className="shrink-0 text-slate-400" aria-hidden="true" />
      <span className="sr-only">지원 전 입력할 것:</span>
      {missing.join(' · ')} 미입력
    </p>
  );
}

/** 홍보 책자 링크. 주소는 운영진이 입력한 값이라 http(s)만 링크로 연다. */
function BrochureLink({ url }: { url?: string }) {
  if (!url) return null; // 홍보 책자는 선택 값이라 없으면 비워 둔다
  if (!/^https?:\/\//i.test(url))
    return <span className="text-sm text-slate-400">홍보 책자 주소 오류</span>;
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="relative z-20 inline-flex items-center gap-1 text-sm text-slate-600 underline-offset-4 transition-colors hover:text-slate-900 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400"
    >
      홍보 책자
      <ExternalLink size={13} className="text-slate-400" aria-hidden="true" />
      <span className="sr-only">(새 창에서 열기)</span>
    </a>
  );
}
