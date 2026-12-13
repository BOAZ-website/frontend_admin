import { useState } from 'react';
import { CheckCircle2, Download } from 'lucide-react';

import { useQuestions } from '@/entities/recruitment/model/useQuestions';
import { useRecruitments } from '@/entities/recruitment/model/useRecruitments';
import type { Question, QuestionCategory } from '@/entities/recruitment/model/types';
import { getTrackFullLabel, getTrackLabel } from '@/entities/track/model/track';
import { LoadFailureNotice } from '@/shared/ui/status/LoadFailureNotice';
import { TABLE_BOX, TD_CLASS, TH_CLASS } from '@/shared/ui/systemStyles';
import { SegmentedToggle } from '@/shared/ui/tabs/SegmentedToggle';
import { UnderlineTabs } from '@/shared/ui/tabs/UnderlineTabs';
import { Toast, type ToastMessage } from '@/shared/ui/Toast';

import { NotificationsTab } from './NotificationsTab';
import { PostsTab } from './PostsTab';
import { QuestionsTab } from './QuestionsTab';

type TrackType = Exclude<QuestionCategory, 'COMMON'>;
type RecruitingTab = 'posts' | 'questions' | 'preview' | 'csv' | 'notifications';

const TAB_PAGE: Record<RecruitingTab, string> = {
  posts: 'recruiting-posts',
  questions: 'recruiting-questions',
  preview: 'recruiting-preview',
  csv: 'recruiting-csv',
  notifications: 'recruiting-leads',
};

const TABS = [
  { id: 'posts', label: '모집 공고 관리' },
  { id: 'questions', label: '지원서 문항 설정' },
  { id: 'preview', label: '지원자 화면 미리보기' },
  { id: 'csv', label: '지원서 CSV 추출' },
  { id: 'notifications', label: '사전 알림 명단' },
] as const satisfies readonly { id: RecruitingTab; label: string }[];

const TRACKS = ['ANALYSIS', 'ENGINEERING', 'VISUALIZATION'] as const satisfies readonly TrackType[];

// 지원서 CSV 추출(REC-CSV)은 백엔드가 파일을 돌려주지 않아 아직 고정 예시 지원자로 동작한다(#90 범위 밖).
export interface LocalApplicant {
  id: number;
  term: number;
  status: 'DRAFT' | 'SUBMITTED';
  track: TrackType;
  name: string;
}

const INITIAL_LOCAL_APPLICANTS: LocalApplicant[] = [
  ...Array.from({ length: 52 }, (_, i) => ({
    id: 100 + i,
    term: 28,
    status: 'SUBMITTED' as const,
    track: (i % 3 === 0 ? 'ANALYSIS' : i % 3 === 1 ? 'ENGINEERING' : 'VISUALIZATION') as TrackType,
    name: `지원자_${i + 1}`,
  })),
  ...Array.from({ length: 24 }, (_, i) => ({
    id: 200 + i,
    term: 28,
    status: 'DRAFT' as const,
    track: (i % 3 === 0 ? 'ANALYSIS' : i % 3 === 1 ? 'ENGINEERING' : 'VISUALIZATION') as TrackType,
    name: `작성중_${i + 1}`,
  })),
  ...Array.from({ length: 110 }, (_, i) => ({
    id: 300 + i,
    term: 27,
    status: 'SUBMITTED' as const,
    track: (i % 3 === 0 ? 'ANALYSIS' : i % 3 === 1 ? 'ENGINEERING' : 'VISUALIZATION') as TrackType,
    name: `27기수료_${i + 1}`,
  })),
];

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

const FIXED_CSV_HEADERS = [
  '지원자 식별자(user_id)',
  '지원 트랙',
  '이름',
  '이메일',
  '전화번호',
  '1차 합불결과',
  '대학교',
  '전공',
  '복수전공',
  '재학 학기',
  '병역',
  '생년월일',
  '졸업예정연월',
  '향후계획',
  '제출일시',
];

function sanitizeCsvValue(val: any): string {
  if (val === null || val === undefined) {
    return '';
  }
  let str = String(val).trim();
  if (
    str.startsWith('=') ||
    str.startsWith('+') ||
    str.startsWith('-') ||
    str.startsWith('@') ||
    str.startsWith('\t') ||
    str.startsWith('\r')
  ) {
    str = "'" + str;
  }
  return str;
}

/**
 * 리크루팅 관리 화면. 탭은 사이드바 화면(activePage)과 1:1이라 App이 initialTab으로 정하고,
 * 탭을 누르면 onTabChange로 화면을 바꾼다. 모집 공고와 고른 공고의 문항은 여러 탭이 함께 쓴다.
 */
export function RecruitmentManagePage({
  initialTab = 'posts',
  onTabChange,
}: {
  initialTab?: RecruitingTab | 'leads';
  onTabChange?: (tab: string) => void;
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
  const [csvTerm] = useState<number>(28);
  const [csvDecision] = useState<'ALL' | 'PASS' | 'FAIL' | 'PENDING'>('ALL');
  // CSV 머리글은 문항 탭에서 고른 공고가 아니라 CSV 대상 기수(예시 지원자의 기수)의 문항으로 만든다.
  const csvRecruitment = recruitments.find((r) => r.term === csvTerm) ?? null;
  const csvQuestionsState = useQuestions(csvRecruitment?.recruitment_id ?? null);
  // 조회가 끝나 성공했을 때만 문항을 준다. 공고 목록을 읽었는데 그 기수 공고가 없으면 문항 없이 고정 열만 쓴다.
  const csvQuestions: Question[] | null =
    csvQuestionsState.isLoading || csvQuestionsState.error
      ? null
      : csvRecruitment
        ? csvQuestionsState.questions
        : recruitmentsState.recruitments && !recruitmentsState.isLoading
          ? []
          : null;
  // 알림 문구 초안. 저장하지 않은 편집은 다른 탭에 다녀와도 남는다(null이면 저장된 양식을 쓴다).
  const [notifyDraft, setNotifyDraft] = useState<string | null>(null);
  const [downloadSuccess, setDownloadSuccess] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  function showToast(message: string) {
    setToast({ id: Date.now(), message, tone: 'success' });
  }

  function handleDownloadTrackCsv(track: TrackType) {
    if (csvQuestions === null) return;
    const commonQuestions = csvQuestions
      .filter((q) => q.category === 'COMMON')
      .sort((a, b) => a.order_num - b.order_num);
    const trackQuestions = csvQuestions
      .filter((q) => q.category === track)
      .sort((a, b) => a.order_num - b.order_num);
    const allHeaders = [
      ...FIXED_CSV_HEADERS,
      ...commonQuestions.map((q) => q.label),
      ...trackQuestions.map((q) => q.label),
    ];
    const headerRow = allHeaders
      .map((h) => `"${sanitizeCsvValue(h).replace(/"/g, '""')}"`)
      .join(',');

    const mockRows = [
      [
        'usr_101',
        track,
        '이도현',
        'dohyun@snu.ac.kr',
        '010-3819-2910',
        '합격',
        '서울대학교',
        '통계학과',
        '컴퓨터공학 복전',
        '4학년 1학기',
        '군필',
        '2001-05-14',
        '2027-02',
        '미정',
        '2026-08-15 19:20',
        '통계적 가설 검정과 ML을 응용한 데이터 분석가가 되고 싶어 지원했습니다.',
        '해커톤에서 결측치 처리 기준 갈등을 EDA 차트로 설득하여 최우수상을 수상했습니다.',
        track === 'ANALYSIS'
          ? '과목/라이브러리명: Scikit-learn, PyTorch\n프로젝트 내용: 뉴스 텍스트 감성 분류'
          : 'RDBMS 인덱스 최적화 및 데이터 파이프라인 구축',
        '가설 설정부터 LightGBM 모델링, A/B 테스트 검증까지 진행했습니다.',
      ],
      [
        'usr_102',
        track,
        '김서하',
        'seoha@yonsei.ac.kr',
        '010-5519-8821',
        csvDecision === 'FAIL' ? '불합격' : '합격',
        '연세대학교',
        '경영학과',
        '빅데이터 응용',
        '3학년 2학기',
        '해당없음',
        '2002-09-22',
        '2027-08',
        '진학 예정',
        '2026-08-16 11:30',
        '비즈니스 관점의 그로스 데이터 분석가가 되고 싶습니다.',
        '홍보 예산 집행 시 A/B 테스트로 전환율 개선 경험',
        track === 'ANALYSIS'
          ? '과목/라이브러리: Pandas, SQL\n프로젝트 경험: 코호트 분석'
          : 'Docker 컨테이너 인프라 관리',
        '이커머스 고객 이탈 예측 모델링 수행',
      ],
    ];

    // 예시 답변은 고정이므로 머리글 수에 맞춰 자르거나 빈 칸으로 채운다(문항 수가 바뀌어도 열이 밀리지 않게).
    const dataRows = mockRows.map((row) =>
      allHeaders
        .map((_header, index) => row[index] ?? '')
        .map((v) => `"${sanitizeCsvValue(v).replace(/"/g, '""')}"`)
        .join(','),
    );
    const csvContent = '\uFEFF' + [headerRow, ...dataRows].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `applicants_${track}_${csvDecision}_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    setDownloadSuccess(
      `${categoryMetaOf(track, csvTerm).short} 트랙 지원서 CSV가 성공적으로 다운로드되었습니다.`,
    );
    setTimeout(() => setDownloadSuccess(null), 4000);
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
      <Toast toast={toast} onClose={() => setToast(null)} />

      <UnderlineTabs<RecruitingTab>
        label="리크루팅 공고 화면"
        items={TABS}
        value={activeTab}
        onChange={(tab) => onTabChange?.(TAB_PAGE[tab])}
      />

      {activeTab === 'posts' && (
        <PostsTab
          state={recruitmentsState}
          onToast={showToast}
          onPreview={(recruitmentId) => {
            setPickedRecruitmentId(recruitmentId);
            onTabChange?.(TAB_PAGE.preview);
          }}
        />
      )}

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
              error={recruitmentsState.error ?? questionsState.error}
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
                  <span className="font-mono text-slate-800">010-1234-5678</span>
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
                <p className="text-xs text-slate-500">
                  등록된 모집 공고가 없습니다. 모집 공고를 먼저 등록해 주세요.
                </p>
              )}
              {previewStatus === 'ready' && previewQuestions.length === 0 && (
                <p className="text-xs text-slate-500">등록된 문항이 없습니다.</p>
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
                      <div className={`${TABLE_BOX} overflow-x-auto`}>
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
                                <td className={`${TD_CLASS} font-semibold text-slate-900`}>
                                  {rowLabel}
                                </td>
                                {q.metadata?.columns?.map((_, cIdx) => (
                                  <td key={cIdx} className={TD_CLASS}>
                                    <input
                                      placeholder="내용 입력..."
                                      aria-label={`${rowLabel} ${q.metadata?.columns?.[cIdx] ?? ''}`}
                                      className="w-full rounded-sm border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 outline-none transition-colors"
                                    />
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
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

      {/* ─── TAB 4: 지원서 CSV 추출 (CSV Download) ─── */}
      {activeTab === 'csv' && (
        <div className="space-y-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900 tracking-tight">지원서 CSV 추출</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              기수 및 트랙별 지원서 데이터를 UTF-8 BOM 엑셀 호환 CSV 형식으로 브라우저에서 즉시
              다운로드합니다.
            </p>
          </div>

          {downloadSuccess && (
            <div className="p-4 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2.5">
              <CheckCircle2 size={16} className="text-emerald-600" aria-hidden="true" />
              <span>{downloadSuccess}</span>
            </div>
          )}

          {(recruitmentsState.error || csvQuestionsState.error) && (
            <LoadFailureNotice
              error={recruitmentsState.error ?? csvQuestionsState.error}
              title="CSV 내려받기에 필요한 정보를 불러오지 못했습니다."
              isRetrying={recruitmentsState.isLoading || csvQuestionsState.isLoading}
              onRetry={() => {
                if (recruitmentsState.error) recruitmentsState.reload();
                if (csvQuestionsState.error) csvQuestionsState.reload();
              }}
            />
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {TRACKS.map((track) => {
              const meta = categoryMetaOf(track, csvTerm);
              const applicants = INITIAL_LOCAL_APPLICANTS.filter(
                (a) => a.track === track && a.term === csvTerm,
              );
              return (
                <div
                  key={track}
                  className="p-6 rounded-md border border-slate-200 bg-white space-y-4"
                >
                  <div className="space-y-1">
                    <span className={TRACK_BADGE}>{meta.label}</span>
                    <h3 className="text-base font-bold text-slate-900 mt-2">
                      {meta.short} 트랙 지원서
                    </h3>
                    <p className="text-xs text-slate-500 font-mono">
                      제{csvTerm}기 지원자: {applicants.length}명
                    </p>
                  </div>

                  <button
                    onClick={() => handleDownloadTrackCsv(track)}
                    disabled={csvQuestions === null}
                    type="button"
                    className="h-9 w-full rounded-sm bg-slate-900 text-xs font-semibold text-white flex items-center justify-center gap-2 cursor-pointer transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Download size={14} aria-hidden="true" />
                    <span>{meta.short} 트랙 CSV 즉시 받기</span>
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
