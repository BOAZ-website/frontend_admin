import { useState } from 'react';
import { BookOpen, Calendar, Clock, Edit3, Eye } from 'lucide-react';
import { TrashIcon } from '@/shared/ui/TrashIcon';

import type { RecruitmentsState } from '@/entities/recruitment/model/useRecruitments';
import type { Recruitment } from '@/entities/recruitment/model/types';
import { alertApiError } from '@/shared/lib/alertApiError';
import { kstDateTime } from '@/shared/lib/date';
import { validateCohort } from '@/shared/lib/inputFormat';
import { Btn } from '@/shared/ui/Btn';
import { CreateButton } from '@/shared/ui/CreateButton';
import { DataLoadFailedNotice } from '@/shared/ui/DataLoadFailedNotice';
import { FieldError } from '@/shared/ui/field/FieldError';
import { FIELD_INPUT, FIELD_LABEL, ICON_BTN } from '@/shared/ui/systemStyles';

import {
  DOCUMENT_STEP,
  periodUpdateOf,
  recruitmentStatusOf,
  scheduleStepsOf,
  toDateTime,
  type RecruitmentStatus,
} from '../model/recruitmentView';
import { RecruitingDialog } from './RecruitingDialog';

const STATUS_BADGE: Record<RecruitmentStatus, { label: string; className: string }> = {
  UPCOMING: { label: '모집 예정', className: 'bg-slate-100 text-slate-700' },
  ACTIVE: { label: '모집 진행 중', className: 'bg-slate-900 text-white' },
  CLOSED: { label: '모집 마감', className: 'bg-slate-100 text-slate-500' },
};

/** 등록·수정 창의 입력값. recruitmentId가 null이면 새 공고다. */
interface PostDraft {
  recruitmentId: number | null;
  term: string;
  /** 'YYYY-MM-DD' */
  startDate: string;
  endDate: string;
  brochureUrl: string;
}

const today = () => kstDateTime().slice(0, 10);

function draftOf(recruitment: Recruitment): PostDraft {
  return {
    recruitmentId: recruitment.recruitment_id,
    term: String(recruitment.term),
    startDate: recruitment.start_date.slice(0, 10),
    endDate: recruitment.end_date.slice(0, 10),
    brochureUrl: recruitment.brochure_url ?? '',
  };
}

type PostField = 'term' | 'startDate' | 'endDate';
type PostErrors = Partial<Record<PostField, string>>;

const POST_FIELD_IDS: Record<PostField, string> = {
  term: 'post-term',
  startDate: 'post-start',
  endDate: 'post-end',
};

/** 입력값을 칸마다 검사한다. 틀린 칸이 없으면 빈 객체. 기수 중복은 서버가 막는다. */
function draftErrors(draft: PostDraft): PostErrors {
  const errors: PostErrors = {};
  const termError = validateCohort(draft.term);
  if (termError) errors.term = termError;
  if (!draft.startDate) errors.startDate = '접수 시작일을 입력해 주세요.';
  if (!draft.endDate) errors.endDate = '접수 마감일을 입력해 주세요.';
  else if (draft.startDate && draft.endDate < draft.startDate) {
    errors.endDate = '접수 마감일은 시작일과 같거나 뒤여야 합니다.';
  }
  return errors;
}

interface PostsTabProps {
  state: RecruitmentsState;
  onToast: (message: string) => void;
  /** 그 공고의 지원자 화면 미리보기를 연다. */
  onPreview: (recruitmentId: number) => void;
}

/** 모집 공고 관리(REC-POST). 목록·등록·수정·삭제와 홍보 책자 열기. */
export function PostsTab({ state, onToast, onPreview }: PostsTabProps) {
  const [draft, setDraft] = useState<PostDraft | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [errors, setErrors] = useState<PostErrors>({});
  const now = kstDateTime();

  /** 창을 열 때 지난번 오류 문구를 지운다. */
  const openDraft = (next: PostDraft) => {
    setErrors({});
    setDraft(next);
  };

  /** 한 칸을 고치면 그 칸의 오류만 지운다. 시작일을 고치면 마감일의 앞뒤 순서 오류도 지운다. */
  const edit = (field: PostField, patch: Partial<PostDraft>) => {
    if (!draft) return;
    setDraft({ ...draft, ...patch });
    setErrors((prev) => ({
      ...prev,
      [field]: undefined,
      ...(field === 'startDate' ? { endDate: undefined } : {}),
    }));
  };

  const openNew = () => {
    const latestTerm = state.recruitments?.[0]?.term ?? 0;
    openDraft({
      recruitmentId: null,
      term: String(latestTerm + 1),
      startDate: today(),
      endDate: today(),
      brochureUrl: '',
    });
  };

  const handleSave = async () => {
    if (!draft) return;
    const found = draftErrors(draft);
    setErrors(found);
    const firstInvalid = (Object.keys(POST_FIELD_IDS) as PostField[]).find((f) => found[f]);
    if (firstInvalid) {
      document.getElementById(POST_FIELD_IDS[firstInvalid])?.focus();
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
        // 전형 일정 편집(POST-06)은 디자인 확정 뒤에 만든다. 그 전에는 서류 접수 단계 하나로 등록한다.
        await state.create({
          ...period,
          schedule: [{ step: DOCUMENT_STEP, startDate: draft.startDate, endDate: draft.endDate }],
          ...(brochureUrl ? { brochure_url: brochureUrl } : {}),
        });
      } else {
        const original = state.recruitments?.find((r) => r.recruitment_id === draft.recruitmentId);
        await state.update(draft.recruitmentId, {
          term: period.term,
          ...periodUpdateOf(original, draft.startDate, draft.endDate),
          brochure_url: brochureUrl || null,
        });
      }
    } catch (error) {
      alertApiError(error); // 입력은 그대로 둔다
      return;
    } finally {
      setIsSaving(false);
    }
    setDraft(null);
    onToast(`제${period.term}기 모집 공고를 저장했습니다.`);
  };

  const handleDelete = async (recruitment: Recruitment) => {
    if (
      !window.confirm(
        `제${recruitment.term}기 모집 공고를 삭제할까요?\n문항이나 지원자가 있는 공고는 삭제할 수 없습니다.`,
      )
    ) {
      return;
    }
    setDeletingId(recruitment.recruitment_id);
    try {
      await state.remove(recruitment.recruitment_id);
    } catch (error) {
      alertApiError(error);
      return;
    } finally {
      setDeletingId(null);
    }
    onToast(`제${recruitment.term}기 모집 공고를 삭제했습니다.`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900">모집 공고 관리</h2>
          <p className="mt-1 text-xs text-slate-500">
            기수별 접수 기간, 전형 일정, 홍보 책자를 관리합니다.
          </p>
        </div>
        <CreateButton
          label="새 모집 공고 등록"
          onClick={openNew}
          disabled={state.recruitments === null || deletingId !== null}
        />
      </div>

      {state.error && <DataLoadFailedNotice onRetry={state.reload} />}
      {state.recruitments === null && !state.error && (
        <p role="status" className="text-xs text-slate-500">
          모집 공고를 불러오는 중입니다.
        </p>
      )}
      {state.recruitments?.length === 0 && (
        <p className="rounded-md border border-slate-200 bg-white px-4 py-8 text-center text-xs text-slate-500">
          등록된 모집 공고가 없습니다.
        </p>
      )}

      {state.recruitments?.map((recruitment) => {
        const status = STATUS_BADGE[recruitmentStatusOf(recruitment, now)];
        const steps = scheduleStepsOf(recruitment.schedule);
        return (
          <section
            key={recruitment.recruitment_id}
            className="space-y-4 rounded-md border border-slate-200 bg-white p-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-bold text-slate-800">
                    제{recruitment.term}기
                  </span>
                  <span className={`rounded-full px-2 py-1 text-xs font-bold ${status.className}`}>
                    {status.label}
                  </span>
                </div>
                <h3 className="text-lg font-bold tracking-tight text-slate-900">
                  BOAZ 제{recruitment.term}기 정규 신입 부원 모집
                </h3>
                <p className="flex items-center gap-2 text-xs text-slate-600">
                  <Calendar size={13} className="text-slate-500" aria-hidden="true" />
                  접수 기간:
                  <strong className="text-slate-900">
                    {recruitment.start_date.replace('T', ' ')} ~{' '}
                    {recruitment.end_date.replace('T', ' ')}
                  </strong>
                </p>
              </div>

              <div className="flex items-center gap-2">
                {recruitment.brochure_url ? (
                  <a
                    href={recruitment.brochure_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-sm border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <BookOpen size={13} aria-hidden="true" />
                    홍보 책자 (PDF)
                  </a>
                ) : (
                  <span className="text-xs text-slate-500">홍보 책자 미등록</span>
                )}
                <Btn variant="outline" onClick={() => onPreview(recruitment.recruitment_id)}>
                  <Eye size={13} /> 미리보기
                </Btn>
                <Btn
                  variant="outline"
                  onClick={() => openDraft(draftOf(recruitment))}
                  disabled={deletingId !== null || state.isLoading || state.error !== null}
                >
                  <Edit3 size={13} /> 수정
                </Btn>
                <button
                  type="button"
                  onClick={() => void handleDelete(recruitment)}
                  disabled={deletingId !== null}
                  aria-label={`제${recruitment.term}기 모집 공고 삭제`}
                  className={`${ICON_BTN} hover:text-red-600 disabled:opacity-40`}
                >
                  <TrashIcon size={14} />
                </button>
              </div>
            </div>

            {steps.length > 0 && (
              <div className="space-y-2 border-t border-slate-100 pt-4">
                <p className="flex items-center gap-1 text-xs font-bold text-slate-700">
                  <Clock size={13} className="text-slate-500" aria-hidden="true" />
                  전형별 상세 일정
                </p>
                <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {steps.map((step, index) => (
                    <li
                      key={`${step.step}-${index}`}
                      className="rounded-md border border-slate-200 p-2 text-xs"
                    >
                      <p className="font-bold text-slate-800">{step.step}</p>
                      <p className="mt-1 text-slate-500">
                        {step.startDate === step.endDate
                          ? step.startDate
                          : `${step.startDate} ~ ${step.endDate}`}
                      </p>
                    </li>
                  ))}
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
          onClose={() => setDraft(null)}
          onSave={() => void handleSave()}
        >
          <div>
            <label htmlFor="post-term" className={FIELD_LABEL}>
              모집 기수
            </label>
            <input
              id="post-term"
              type="number"
              min={1}
              value={draft.term}
              onChange={(event) => edit('term', { term: event.target.value })}
              aria-invalid={Boolean(errors.term)}
              aria-describedby="post-term-error"
              className={`${FIELD_INPUT} ${errors.term ? 'border-red-600!' : ''}`}
            />
            <FieldError id="post-term-error" error={errors.term} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="post-start" className={FIELD_LABEL}>
                접수 시작일 (0시부터)
              </label>
              <input
                id="post-start"
                type="date"
                value={draft.startDate}
                onChange={(event) => edit('startDate', { startDate: event.target.value })}
                aria-invalid={Boolean(errors.startDate)}
                aria-describedby="post-start-error"
                className={`${FIELD_INPUT} ${errors.startDate ? 'border-red-600!' : ''}`}
              />
              <FieldError id="post-start-error" error={errors.startDate} />
            </div>
            <div>
              <label htmlFor="post-end" className={FIELD_LABEL}>
                접수 마감일 (23시 59분까지)
              </label>
              <input
                id="post-end"
                type="date"
                value={draft.endDate}
                onChange={(event) => edit('endDate', { endDate: event.target.value })}
                aria-invalid={Boolean(errors.endDate)}
                aria-describedby="post-end-error"
                className={`${FIELD_INPUT} ${errors.endDate ? 'border-red-600!' : ''}`}
              />
              <FieldError id="post-end-error" error={errors.endDate} />
            </div>
          </div>
          <div>
            <label htmlFor="post-brochure" className={FIELD_LABEL}>
              홍보 책자 PDF 주소 (선택)
            </label>
            <input
              id="post-brochure"
              type="url"
              value={draft.brochureUrl}
              onChange={(event) => setDraft({ ...draft, brochureUrl: event.target.value })}
              placeholder="https://..."
              className={FIELD_INPUT}
            />
          </div>
        </RecruitingDialog>
      )}
    </div>
  );
}
