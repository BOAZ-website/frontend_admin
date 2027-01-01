import { useEffect, useRef, useState } from 'react';

import { isApiError } from '@/shared/api/apiError';
import { useLoaded } from '@/shared/lib/useLoaded';
import { SelectDropdown } from '@/shared/ui/SelectDropdown';
import { Tooltip } from '@/shared/ui/Tooltip';
import { RETRY_BTN } from '@/shared/ui/systemStyles';
import { ResizableTh } from '@/shared/ui/table/ResizableTh';
import { useColumnResize } from '@/shared/ui/table/useColumnResize';

import {
  aggregateEvaluations,
  mergeEvaluatorRecords,
  orderForViewer,
} from '../model/evaluationStatus';
import {
  type MyEvaluationDraft,
  SCORE_SELECT_OPTIONS,
  scoreFromSelect,
  validateMyEvaluation,
} from '../model/myEvaluationForm';
import {
  DECISION_LABELS,
  type EvaluatorDetailItem,
  type InterviewQuestionItem,
  SELECTABLE_DECISIONS,
} from '../model/types';
import { ValueText } from './ValueText';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';

/** 내 판정이 저장돼 있는지. 미정이면 수정 버튼 대신 개인 평가 탭에서 처음 평가한다(서류 평가 앱과 같음). */
const hasSavedDecision = (row: { decision: string | null }) =>
  row.decision !== null && row.decision !== 'PENDING';

/** 본인 행 편집. 개인 평가 탭과 같은 초안·검증·저장을 페이지가 맡고, 이 표는 그리기와 편집 여부만 가진다. */
export interface OwnRowEditing {
  draft: MyEvaluationDraft;
  saving: boolean;
  /** 내 평가를 읽는 중이거나 읽지 못했으면 편집을 막는다. */
  locked: boolean;
  onChange: (patch: Partial<MyEvaluationDraft>) => void;
  /** 편집을 시작해도 되는지. 저장하지 않은 입력이 있으면 페이지가 묻고, 초안을 저장값으로 되돌린다. */
  onStart: () => boolean;
  /** 저장값과 다른 입력이 있는지. 없으면 확인을 눌러도 묻지 않고 편집만 끝낸다. */
  isDirty: boolean;
  /** 입력을 저장값으로 되돌린다. */
  onCancel: () => void;
  /** 저장에 성공하면 true. 실패하면 페이지가 알리고 입력은 그대로 둔다. */
  onSave: () => Promise<boolean>;
}

interface EvaluatorResultsTabProps {
  /** 지원자가 바뀌면 부모가 key로 새로 그린다. 그래서 읽는 중에 보이는 값은 같은 지원자의 이전 결과다. */
  applicantId: number;
  currentEvaluatorId: number;
  fetchEvaluations: (applicantIdKey: string) => Promise<EvaluatorDetailItem[]>;
  fetchInterviewQuestions: (applicantIdKey: string) => Promise<InterviewQuestionItem[]>;
  /** 바뀌면 평가 기록을 다시 읽는다. 개인 평가 탭에서 저장한 뒤 현황을 맞출 때 쓴다. */
  refreshKey: number;
  editing: OwnRowEditing;
  /** 맨 위 제목으로 보여 줄 지원자 이름. */
  applicantName: string;
  /** 이름 옆 부문 태그 글자(예: 분석). */
  trackLabel: string;
  /** 이름을 누르면 인적사항 창을 연다. 닫을 때 포커스를 돌려줄 수 있게 누른 버튼을 넘긴다. */
  onOpenProfile: (opener: HTMLElement) => void;
}

// 서류 평가 목록 표(MyEvaluationList)와 같은 방식: 짧은 열은 고정 너비, 메모·면접 추천 질문은 남는 너비를 나눠 쓴다.
const COLUMNS: { label: string; width?: string }[] = [
  { label: '평가자', width: '96px' },
  { label: '평가', width: '112px' },
  { label: '점수', width: '120px' },
  { label: '평가 의견' },
  { label: '면접 추천 질문' },
];
// 수정·확인 글자 버튼 하나만 들어가는 칸. 남는 폭은 평가 의견·면접 추천 질문이 나눠 쓴다.
const EDIT_WIDTH = '72px';

// 고를 수 있는 판정은 합격·보류·불합격이다. 미평가(null)는 처음 값으로만 보여 준다.
const DECISION_OPTIONS = SELECTABLE_DECISIONS.map((decision) => ({
  value: decision,
  label: DECISION_LABELS[decision],
}));

/**
 * 운영진 평가 현황(GROUP-05·07, REC-ADMIN-15·19). 위에 판정 수·총점, 아래 표에 운영진별 판정·점수·메모·면접 추천 질문을 둔다.
 * 로그인한 평가자의 행은 맨 위에 두고 그 행만 고칠 수 있다. 다른 운영진 행은 조회만 한다.
 * shortcut: 본인 행이면 고칠 수 있게 둔다, 평가 API 연동 때 /accounts/me의 부문 권한(EVALUATION_*_TRACK_WRITE)도 확인한다
 */
export function EvaluatorResultsTab({
  applicantId,
  currentEvaluatorId,
  fetchEvaluations,
  fetchInterviewQuestions,
  refreshKey,
  editing,
  applicantName,
  trackLabel,
  onOpenProfile,
}: EvaluatorResultsTabProps) {
  const evaluations = useLoaded(String(applicantId), fetchEvaluations);
  const questions = useLoaded(String(applicantId), fetchInterviewQuestions);
  const [isEditing, setIsEditing] = useState(false);
  const error = evaluations.error ?? questions.error;
  const isLoading = evaluations.isLoading || questions.isLoading;
  const isLoaded = evaluations.data !== null && questions.data !== null;
  const rows = orderForViewer(
    mergeEvaluatorRecords(evaluations.data ?? [], questions.data ?? []),
    currentEvaluatorId,
  );
  // 수정 열은 내 판정이 저장돼 있을 때(또는 고치는 중)만 둔다. 미정이면 열을 빼고 그 폭을 다른 열이 나눠 쓴다.
  const showEditColumn = isEditing || rows.some((row) => row.isMe && hasSavedDecision(row));
  const resize = useColumnResize({
    columnIds: ['#', ...COLUMNS.map((column) => column.label), ...(showEditColumn ? ['edit'] : [])],
    storageKey: 'boaz_table_columns:evaluator-results',
  });
  // 판정 수는 PASS·HOLD·FAIL을 저장한 평가자 수다. 미평가(null)와 미정은 세지 않고, 총점은 null 점수를 뺀 합이다.
  const aggregate = aggregateEvaluations(rows);

  const reload = () => {
    evaluations.reload();
    questions.reload();
  };

  // 처음 그릴 때는 이미 읽고 있으므로 refreshKey가 바뀔 때만 다시 읽는다.
  const handledRefreshRef = useRef(refreshKey);
  const { reload: reloadEvaluations } = evaluations;
  const { reload: reloadQuestions } = questions;
  useEffect(() => {
    if (refreshKey === handledRefreshRef.current) return;
    handledRefreshRef.current = refreshKey;
    reloadEvaluations();
    reloadQuestions();
  }, [refreshKey, reloadEvaluations, reloadQuestions]);

  // 저장하면 평가를 다시 읽는 동안 수정 버튼이 잠겨 포커스가 사라진다. 다 읽으면 수정 버튼으로 되돌린다.
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const shouldFocusEditRef = useRef(false);
  useEffect(() => {
    if (isLoading || !shouldFocusEditRef.current) return;
    shouldFocusEditRef.current = false;
    if (document.activeElement === document.body) {
      editButtonRef.current?.focus({ preventScroll: true });
    }
  }, [isLoading]);

  // 확인: 바뀐 게 없으면 편집만 끝내고, 있으면 저장할지 묻는다. 취소하면 입력을 되돌리고 편집을 끝낸다(서류 평가 앱과 같음).
  // 입력 오류는 행 안에 쓰지 않고 브라우저 알림 창으로 알린다(행 높이가 바뀌지 않게).
  const handleSave = async () => {
    if (!editing.isDirty) {
      setIsEditing(false);
      return;
    }
    if (!window.confirm('수정한 평가를 저장할까요?\n취소하면 수정한 내용이 사라집니다.')) {
      editing.onCancel();
      setIsEditing(false);
      return;
    }
    const message = Object.values(validateMyEvaluation(editing.draft))[0];
    if (message) {
      window.alert(message);
      return;
    }
    if (!(await editing.onSave())) return;
    setIsEditing(false);
    shouldFocusEditRef.current = true;
  };

  const summary: [string, string][] = [
    ['합격', `${aggregate.pass_count}`],
    ['보류', `${aggregate.hold_count}`],
    ['불합', `${aggregate.fail_count}`],
    ['총점수', `${aggregate.total_score}`],
  ];

  return (
    <section className="review-paper review-status" aria-label="운영진 평가 현황">
      {/* 지원자 이름이 제목이다. 누르면 인적사항 창이 뜬다. */}
      <div className="flex items-center justify-end gap-1">
        <h2 className="review-status-name mr-auto">
          <Tooltip label="인적사항 보기" align="start">
            <button
              type="button"
              className="review-name-button"
              aria-description="인적사항 보기"
              aria-haspopup="dialog"
              onClick={(event) => onOpenProfile(event.currentTarget)}
            >
              {applicantName}
            </button>
          </Tooltip>
          <span className="review-tag">{trackLabel}</span>
        </h2>
      </div>
      {error ? (
        <div
          role="alert"
          className="flex min-h-[240px] flex-col items-center justify-center gap-3 text-sm"
        >
          <p>
            {isApiError(error, { code: 'APPLICATION_NOT_FOUND' })
              ? '지원서를 찾을 수 없습니다.'
              : '평가 결과를 불러오지 못했습니다.'}
          </p>
          <button type="button" onClick={reload} data-keep-color className={RETRY_BTN}>
            다시 시도
          </button>
        </div>
      ) : !isLoaded ? (
        // 읽는 동안 문구 없이 영역 높이를 유지한다(서류 평가 앱과 같음). 화면 읽기 프로그램에만 알린다.
        <div className="min-h-[240px]" aria-busy="true">
          <p role="status" className="sr-only">
            평가 결과를 불러오는 중입니다.
          </p>
        </div>
      ) : (
        <>
          <dl className="review-status-summary" aria-label="운영진 평가 집계">
            {summary.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {rows.length === 0 ? (
            <p role="status">아직 등록된 평가가 없습니다.</p>
          ) : (
            <div className="overflow-hidden rounded-md border border-slate-200 bg-white">
              <ScrollTableBox>
                <table
                  className="w-full min-w-[802px] table-fixed text-xs"
                  style={resize.tableStyle}
                  aria-label="운영진별 평가 기록"
                >
                  <colgroup>
                    <col style={{ width: resize.widthOf('#') ?? '42px' }} />
                    {COLUMNS.map((column) => (
                      <col
                        key={column.label}
                        style={{ width: resize.widthOf(column.label) ?? column.width }}
                      />
                    ))}
                    {showEditColumn && (
                      <col style={{ width: resize.widthOf('edit') ?? EDIT_WIDTH }} />
                    )}
                  </colgroup>
                  <thead>
                    <tr>
                      <ResizableTh
                        scope="col"
                        resize={resize}
                        columnId="#"
                        label="#"
                        isFixedWidth
                        className="px-4 py-3 text-left"
                      />
                      {COLUMNS.map((column) => (
                        <ResizableTh
                          key={column.label}
                          scope="col"
                          resize={resize}
                          columnId={column.label}
                          label={column.label}
                          className="px-4 py-3 text-left"
                        />
                      ))}
                      {showEditColumn && (
                        <ResizableTh
                          scope="col"
                          resize={resize}
                          columnId="edit"
                          label="수정"
                          isFixedWidth
                          className="px-4 py-3"
                        >
                          <span className="sr-only">수정</span>
                        </ResizableTh>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, rowIndex) => {
                      const isRowEditing = row.isMe && isEditing;
                      const { draft } = editing;
                      return (
                        <tr key={row.admin_id}>
                          <td className="px-4">{rowIndex + 1}</td>
                          <td className="px-4 break-keep wrap-break-word">{row.displayName}</td>
                          <td className="px-4 whitespace-nowrap">
                            {isRowEditing ? (
                              <SelectDropdown
                                ariaLabel="내 판정"
                                value={draft.decision ?? ''}
                                options={
                                  draft.decision === null
                                    ? [{ value: '', label: '미정' }, ...DECISION_OPTIONS]
                                    : DECISION_OPTIONS
                                }
                                onChange={(decision) => decision && editing.onChange({ decision })}
                                // 저장 중에는 보낸 값과 화면 값이 달라지지 않게 행 입력을 모두 잠근다.
                                disabled={editing.saving}
                                buttonClassName="review-cell-select h-[30px] w-full"
                              />
                            ) : row.decision ? (
                              DECISION_LABELS[row.decision]
                            ) : (
                              '미정'
                            )}
                          </td>
                          <td className="px-4 whitespace-nowrap">
                            {isRowEditing ? (
                              <SelectDropdown
                                ariaLabel="내 점수"
                                value={draft.score === null ? '' : String(draft.score)}
                                options={SCORE_SELECT_OPTIONS}
                                onChange={(score) =>
                                  editing.onChange({ score: scoreFromSelect(score) })
                                }
                                disabled={editing.saving}
                                buttonClassName="review-cell-select h-[30px] w-full"
                              />
                            ) : (
                              <ValueText value={row.score === null ? '-' : String(row.score)} />
                            )}
                          </td>
                          <td className="review-status-text px-4">
                            {isRowEditing ? (
                              <textarea
                                aria-label="내 평가 의견"
                                disabled={editing.saving}
                                value={draft.memo}
                                onChange={(e) => editing.onChange({ memo: e.target.value })}
                              />
                            ) : (
                              row.memo
                            )}
                          </td>
                          <td className="review-status-text px-4">
                            {isRowEditing ? (
                              <textarea
                                aria-label="내 면접 추천 질문"
                                disabled={editing.saving}
                                value={draft.interview_question}
                                onChange={(e) =>
                                  editing.onChange({ interview_question: e.target.value })
                                }
                              />
                            ) : (
                              row.interview_question
                            )}
                          </td>
                          {showEditColumn && (
                            <td className="px-4 whitespace-nowrap">
                              {isRowEditing ? (
                                <button
                                  type="button"
                                  className="review-row-action review-link-button"
                                  disabled={editing.saving}
                                  onClick={() => void handleSave()}
                                >
                                  {editing.saving ? '저장 중…' : '확인'}
                                </button>
                              ) : (
                                row.isMe &&
                                hasSavedDecision(row) && (
                                  // 상자 없는 글자 버튼이다(review-design.css). 누르면 같은 자리에 확인이 나온다.
                                  // 저장된 판정이 있을 때만 보인다. 처음 평가는 개인 평가 탭에서 한다.
                                  <button
                                    ref={editButtonRef}
                                    type="button"
                                    aria-label="내 평가 수정"
                                    className="review-row-action review-link-button"
                                    disabled={editing.locked || editing.saving || isLoading}
                                    onClick={() => editing.onStart() && setIsEditing(true)}
                                  >
                                    수정
                                  </button>
                                )
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </ScrollTableBox>
            </div>
          )}
        </>
      )}
    </section>
  );
}
