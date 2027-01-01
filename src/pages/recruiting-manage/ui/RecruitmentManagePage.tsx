import { useEffect, useState } from 'react';

import { useQuestions } from '@/entities/recruitment/model/useQuestions';
import { useRecruitments } from '@/entities/recruitment/model/useRecruitments';
import { nowKst } from '@/shared/lib/clock';
import { useToast } from '@/shared/ui/useToast';

import { selectExportRecruitment } from '../model/exportRecruitment';
import { ApplicationExportTab } from './ApplicationExportTab';
import { NotificationsTab } from './NotificationsTab';
import { PostsTab } from './PostsTab';
import { QuestionsTab } from './QuestionsTab';

const NOW_REFRESH_MS = 60_000;
type RecruitingTab = 'posts' | 'questions' | 'csv' | 'notifications';

/**
 * 리크루팅 관리 화면. 탭은 사이드바 화면(activePage)과 1:1이라 App이 initialTab으로 정하고,
 * 화면 바꾸기는 사이드바가 맡는다. 모집 공고는 여러 탭이 함께 쓴다.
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
  // CSV 탭을 열어 둔 채 다음 기수 접수가 시작되면 대상이 바뀌도록 1분마다 지금 시각을 다시 읽는다.
  const [now, setNow] = useState(nowKst);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(nowKst()), NOW_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);
  const csvRecruitment = selectExportRecruitment(recruitments, now);
  const { showToast, toastNode } = useToast();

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

      {activeTab === 'csv' && (
        <ApplicationExportTab
          recruitmentId={csvRecruitment?.recruitment_id ?? null}
          term={csvRecruitment?.term ?? null}
          recruitmentError={recruitmentsState.error}
          isLoadingRecruitments={recruitmentsState.isLoading}
          reloadRecruitments={recruitmentsState.reload}
        />
      )}
      {activeTab === 'notifications' && <NotificationsTab onToast={showToast} />}
    </div>
  );
}
