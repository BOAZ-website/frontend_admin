import { useState } from 'react';
import { saveAs } from 'file-saver';
import { Download } from 'lucide-react';

import { useQuestions } from '@/entities/recruitment/model/useQuestions';
import { useRecruitments } from '@/entities/recruitment/model/useRecruitments';
import { useDirectApplicationExport } from '@/entities/recruitment/model/useDirectApplicationExport';
import type { QuestionCategory } from '@/entities/recruitment/model/types';
import { TRACK_IMAGE } from '@/entities/user/model/trackImage';
import { getTrackFullLabel, getTrackLabel } from '@/entities/track/model/track';
import { formatPhone } from '@/shared/lib/inputFormat';
import { toLoadFailure, formatApiError } from '@/shared/lib/formatApiError';
import { LoadFailureNotice } from '@/shared/ui/status/LoadFailureNotice';
import { EmptyState } from '@/shared/ui/empty/EmptyState';
import { FadeTd } from '@/shared/ui/table/FadeTd';
import { TABLE_BOX, TD_CLASS, TH_CLASS } from '@/shared/ui/table/tableStyles';
import { SegmentedToggle } from '@/shared/ui/tabs/SegmentedToggle';
import { useToast } from '@/shared/ui/useToast';
import { MODAL_CONFIRM_BTN } from '@/shared/ui/systemStyles';

import { buildApplicationCsv, applicationCsvFilename } from '../model/applicationCsv';
import { NotificationsTab } from './NotificationsTab';
import { PostsTab } from './PostsTab';
import { QuestionsTab } from './QuestionsTab';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';

type TrackType = Exclude<QuestionCategory, 'COMMON'>;
type RecruitingTab = 'posts' | 'questions' | 'preview' | 'csv' | 'notifications';

const TRACKS = ['ANALYSIS', 'ENGINEERING', 'VISUALIZATION'] as const satisfies readonly TrackType[];

/** 문항 분류의 긴 이름과 짧은 이름. 공고 기수로 부문 이름을 고른다(28기부터 분석은 AI). */
const categoryMetaOf = (
  category: QuestionCategory,
  term: number | null,
): { label: string; short: string } =>
  category === 'COMMON'
    ? { label: '전체 공통 문항', short: '공통' }
    : { label: `${getTrackFullLabel(category, term)} 트랙`, short: getTrackLabel(category, term) };

/** 트랙 표시 배지. 트랙마다 색을 나누지 않고 보조 면(slate-100)에 둔다. */
const TRACK_BADGE = 'rounded-sm bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700';

/**
 * 리크루팅 관리 화면. 탭은 사이드바 화면(activePage)과 1:1이라 App이 initialTab으로 정하고,
 * 화면 바꾸기는 사이드바가 맡는다. 모집 공고와 고른 공고의 문항은 여러 탭이 함께 쓴다.
 */
export function RecruitmentManagePage({
  initialTab = 'posts',
}: {
  initialTab?: RecruitingTab | 'leads';
}) {
  const activeTab: RecruitingTab = initialTab === 'leads' ? 'notifications' : initialTab;
  const recruitmentsState = useRecruitments();
  const recruitments = recruitmentsState.recruitments ?? [];
  const [pickedRecruitmentId, setPickedRecruitmentId] = useState<number | null>(null);
  // 고른 공고가 없거나 지워졌으면 가장 최근 기수 공고를 쓴다.
  const selectedRecruitment =
    recruitments.find((r) => r.recruitment_id === pickedRecruitmentId) ?? recruitments[0] ?? null;
  const questionsState = useQuestions(selectedRecruitment?.recruitment_id ?? null);
  const questions = questionsState.questions ?? [];
  const previewTermNumber = selectedRecruitment?.term ?? null;
  const previewTerm = selectedRecruitment ? `제${selectedRecruitment.term}기` : '';
  const [previewTrack, setPreviewTrack] = useState<TrackType>('ANALYSIS');
  const csvRecruitment = recruitments[0] ?? null;
  const csvTerm = csvRecruitment?.term ?? null;
  const directExport = useDirectApplicationExport();
  const csvBusy = directExport.busy;
  // 알림 문구 초안. 저장하지 않은 편집은 다른 탭에 다녀와도 남는다(null이면 저장된 양식을 쓴다).
  const [notifyDraft, setNotifyDraft] = useState<string | null>(null);
  const { showToast, toastNode } = useToast();

  async function handleCsvDownload(track: TrackType): Promise<void> {
    if (!csvRecruitment || csvTerm === null || csvBusy) return;
    try {
      const data = await directExport.load(csvRecruitment.recruitment_id, track);
      if (!data) return;
      const content = buildApplicationCsv(track, data);
      saveAs(
        new Blob([content], { type: 'text/csv;charset=utf-8;' }),
        applicationCsvFilename(track),
      );
    } catch (error) {
      window.alert(
        error instanceof Error && error.name === 'Error' ? error.message : formatApiError(error),
      );
    }
  }
  const previewQuestions = [
    ...questions.filter((q) => q.category === 'COMMON'),
    ...questions.filter((q) => q.category === previewTrack),
  ];
  /**
   * 미리보기 문항 목록의 상태. 문항 수와 빈 목록 안내는 두 조회가 모두 끝나고 성공했을 때만 보인다.
   * 다시 읽는 중(다시 불러오기 포함)이면 이전 목록·이전 오류가 남아 있어도 불러오는 중으로 보고,
   * 다시 읽다 실패하면 이전 목록이 남아 있어도 실패로 본다. 지난 결과를 지금 상태로 보이지 않기 위해서다.
   */
  const previewStatus: 'failed' | 'loading' | 'noRecruitment' | 'ready' =
    recruitmentsState.isLoading || questionsState.isLoading
      ? 'loading'
      : recruitmentsState.error || questionsState.error
        ? 'failed'
        : recruitmentsState.recruitments === null
          ? 'loading'
          : selectedRecruitment === null
            ? 'noRecruitment'
            : questionsState.questions === null
              ? 'loading'
              : 'ready';

  return (
    <div className="space-y-6 w-full">
      {toastNode}

      {activeTab === 'posts' && <PostsTab state={recruitmentsState} onToast={showToast} />}

      {activeTab === 'questions' && (
        <QuestionsTab
          key={selectedRecruitment?.recruitment_id ?? 'none'}
          recruitmentsState={recruitmentsState}
          recruitments={recruitments}
          recruitmentId={selectedRecruitment?.recruitment_id ?? null}
          onSelectRecruitment={setPickedRecruitmentId}
          state={questionsState}
          onToast={showToast}
        />
      )}

      {/* ─── TAB 3: 지원자 화면 미리보기 (Preview) ─── */}
      {activeTab === 'preview' && (
        <div className="space-y-4 max-w-4xl mx-auto">
          {previewStatus === 'failed' && (
            <LoadFailureNotice
              failure={toLoadFailure(recruitmentsState.error ?? questionsState.error)}
              title="미리보기를 불러오지 못했습니다."
              onRetry={() => {
                recruitmentsState.reload();
                questionsState.reload();
              }}
            />
          )}
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <h2 className="text-lg font-bold tracking-tight text-slate-900">
                지원자 화면 실시간 미리보기
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                실제 신입 지원자가 보게 될 공통 및 트랙별 지원서 입력 화면입니다.
              </p>
            </div>
            <SegmentedToggle<TrackType>
              label="미리볼 트랙"
              value={previewTrack}
              onChange={setPreviewTrack}
              items={TRACKS.map((t) => ({
                id: t,
                label: `${categoryMetaOf(t, previewTermNumber).short} 트랙 뷰`,
              }))}
            />
          </div>

          {/* Form Preview Container */}
          <div className="rounded-md bg-white border border-slate-200 p-8 space-y-6">
            <div className="border-b border-slate-200 pb-4 space-y-1">
              <span className={TRACK_BADGE}>{previewTerm} 신입 지원서</span>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                BOAZ {previewTerm} 정규 부원 지원서 (
                {categoryMetaOf(previewTrack, previewTermNumber).label})
              </h1>
              <p className="text-xs text-slate-500">
                작성 중인 내용은 임시저장(DRAFT)되며, 최종 제출(SUBMITTED) 전까지 자유롭게 수정할 수
                있습니다.
              </p>
            </div>

            {/* Basic Info Mock */}
            <div className="p-4 rounded-md bg-slate-50 border border-slate-200 space-y-3">
              <h3 className="text-xs font-bold text-slate-700">1. 기본 인적 사항 (자동 기재)</h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <span className="text-slate-500 block text-xs">이름</span>
                  <span className="font-bold text-slate-800">홍길동</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-xs">지원 트랙</span>
                  <span className="font-bold text-slate-800">
                    {categoryMetaOf(previewTrack, previewTermNumber).label}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-xs">이메일</span>
                  <span className="font-mono text-slate-800">gildong@univ.ac.kr</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-xs">전화번호</span>
                  <span className="font-mono text-slate-800">{formatPhone('01000000003')}</span>
                </div>
              </div>
            </div>

            {/* Dynamic Application Questions List */}
            <div className="space-y-6">
              <h3 className="text-xs font-bold text-slate-700">
                2. 자기소개 및 전공 역량 문항
                {previewStatus === 'ready' && ` (${previewQuestions.length}문항)`}
              </h3>

              {previewStatus === 'loading' && (
                <p role="status" className="text-xs text-slate-500">
                  문항을 불러오는 중입니다.
                </p>
              )}
              {previewStatus === 'noRecruitment' && (
                <EmptyState
                  variant="group"
                  title="등록된 모집 공고가 없습니다."
                  description="모집 공고를 먼저 등록해 주세요."
                />
              )}
              {previewStatus === 'ready' && previewQuestions.length === 0 && (
                <EmptyState variant="group" title="등록된 문항이 없습니다." />
              )}
              {(previewStatus === 'ready' ? previewQuestions : []).map((q, idx) => {
                const meta = categoryMetaOf(q.category, previewTermNumber);
                return (
                  <div
                    key={q.question_id}
                    className="p-5 rounded-md border border-slate-200 bg-slate-50/50 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className={TRACK_BADGE}>{meta.short}</span>
                        <span className="font-bold text-slate-900 text-sm">
                          Q{idx + 1}. {q.label}
                        </span>
                        {q.is_required && <span className="text-red-600 font-bold text-xs">*</span>}
                      </div>
                      {q.type === 'TEXT' && (
                        <span className="text-xs text-slate-500 font-mono">
                          0 / {q.limit_length}자
                        </span>
                      )}
                    </div>

                    <p className="text-xs font-semibold text-slate-800 leading-relaxed whitespace-pre-wrap">
                      {q.content}
                    </p>

                    {q.type === 'TABLE' ? (
                      <div className={TABLE_BOX}>
                        <ScrollTableBox>
                          <table className="w-full">
                            <thead>
                              <tr className="divide-x divide-slate-200">
                                <th className={`w-44 ${TH_CLASS}`}>구분 / 항목</th>
                                {q.metadata?.columns?.map((c, i) => (
                                  <th key={i} className={TH_CLASS}>
                                    {c}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {(q.metadata?.rows && q.metadata.rows.length > 0
                                ? q.metadata.rows
                                : ['항목 1']
                              ).map((rowLabel, rIdx) => (
                                <tr key={rIdx} className="divide-x divide-slate-200">
                                  <FadeTd className={`${TD_CLASS} font-semibold text-slate-900`}>
                                    {rowLabel}
                                  </FadeTd>
                                  {q.metadata?.columns?.map((_, cIdx) => (
                                    <FadeTd key={cIdx} className={TD_CLASS}>
                                      <input
                                        placeholder="내용 입력..."
                                        aria-label={`${rowLabel} ${q.metadata?.columns?.[cIdx] ?? ''}`}
                                        className="w-full rounded-sm border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 outline-none transition-colors"
                                      />
                                    </FadeTd>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </ScrollTableBox>
                      </div>
                    ) : (
                      <textarea
                        rows={4}
                        placeholder="답변을 작성해 주세요..."
                        aria-label={`Q${idx + 1}. ${q.label} 답변`}
                        className="w-full p-3 rounded-sm bg-white border border-slate-200 text-xs text-slate-800 outline-none transition-colors"
                      />
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
              <button
                type="button"
                className="h-9 px-4 rounded-sm border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer"
              >
                임시 저장 (DRAFT)
              </button>
              <button
                type="button"
                className="h-9 px-4 rounded-sm bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
              >
                지원서 최종 제출 (SUBMITTED)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── TAB 4: 지원서 내보내기 ─── */}
      {activeTab === 'csv' && (
        <div className="space-y-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900 tracking-tight">지원서 내보내기</h2>
          </div>

          {recruitmentsState.error && (
            <LoadFailureNotice
              failure={toLoadFailure(recruitmentsState.error)}
              title="CSV 내려받기에 필요한 정보를 불러오지 못했습니다."
              isRetrying={recruitmentsState.isLoading}
              onRetry={() => {
                if (recruitmentsState.error) recruitmentsState.reload();
              }}
            />
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {(['ANALYSIS', 'VISUALIZATION', 'ENGINEERING'] as const).map((track) => {
              const meta = categoryMetaOf(track, csvTerm);
              return (
                <div
                  key={track}
                  className="p-6 rounded-md border border-slate-200 bg-white space-y-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-sm text-slate-600">
                      <img src={TRACK_IMAGE[track]} alt="" className="size-5 object-contain" />
                      <span>{meta.short}</span>
                    </div>
                    <h3 className="text-base font-bold text-slate-900 mt-2">서류 합격자 명단</h3>
                  </div>

                  <button
                    aria-label={`${meta.short} 부문 CSV 다운로드`}
                    onClick={() => void handleCsvDownload(track)}
                    disabled={csvBusy || !csvRecruitment || recruitmentsState.isLoading}
                    type="button"
                    className={`${MODAL_CONFIRM_BTN} flex w-full items-center justify-center gap-2 active:border-slate-400 active:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400`}
                  >
                    <Download size={14} aria-hidden="true" />
                    <span>{csvBusy ? '파일 준비 중…' : 'CSV 다운로드'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {activeTab === 'notifications' && (
        <NotificationsTab
          recruitmentsState={recruitmentsState}
          draft={notifyDraft}
          onDraftChange={setNotifyDraft}
          onToast={showToast}
        />
      )}
    </div>
  );
}
