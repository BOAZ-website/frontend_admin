import type { UserRole } from '@/entities/user/model/types';

import { InputPage } from './InputPage';
import { StudyInputPage } from './StudyInputPage';

/** 출결은 각 화면이 API로 직접 읽고, 로그인·기간 같은 설정만 위에서 받는다. */
interface InputPageContainerProps {
  pageTitle?: string;
  /** HOST가 맡은 ADV 팀 id. 없으면 빈 문자열. */
  currentHostTeam: string;
  currentRole: UserRole;
  currentPeriod?: '방학' | '학기' | null;
  /** 현재 반기 기수. 스터디 탭의 부문 이름에 쓴다. */
  currentCohort?: number | null;
  /** 현재 반기의 ADV 기수. ADV 탭의 부문 이름에 쓴다. */
  advTerm?: number | null;
  canWriteStudyEntry?: boolean;
}

/** 스터디·ADV 출결 입력 탭. 제목으로 어느 화면을 열지 정한다. */
export function InputPageContainer({
  pageTitle,
  currentHostTeam,
  currentRole,
  currentPeriod = null,
  currentCohort = null,
  advTerm = null,
  canWriteStudyEntry = false,
}: InputPageContainerProps) {
  const isHost = currentRole === 'HOST';
  if (pageTitle?.includes('ADV')) {
    return (
      <InputPage
        title={pageTitle}
        isHost={isHost}
        currentHostTeam={currentHostTeam}
        currentPeriod={currentPeriod}
        advTerm={advTerm}
      />
    );
  }
  return (
    <StudyInputPage
      title={pageTitle || '스터디 출결 입력'}
      canWrite={canWriteStudyEntry}
      isHost={isHost}
      currentPeriod={currentPeriod}
      currentCohort={currentCohort}
    />
  );
}
