import type { ComponentProps } from 'react';

import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { toLoadFailure } from '@/shared/lib/formatApiError';
import { PageLoadingState } from '@/shared/ui/status/PageLoadingState';

import { useEventPageData } from '../model/useEventPageData';
import { EventAttendanceManagePage } from './EventAttendanceManagePage';

type PageProps = ComponentProps<typeof EventAttendanceManagePage>;
type ContainerProps = Pick<PageProps, 'cohorts' | 'currentCohort' | 'cohortLabels' | 'listRequest'>;

/**
 * 행사 출결 탭. 탭을 열면 행사·참가자를 API로 읽어 표를 그리고,
 * 화면이 바꾼 항목을 API로 저장한다.
 */
export function EventAttendanceContainer(props: ContainerProps) {
  const data = useEventPageData(props.cohorts, props.cohortLabels);

  if (data.status !== 'ready') {
    return (
      <PageLoadingState
        className="space-y-6 w-full"
        header={
          // 다 읽은 뒤 '행사 전체 목록' 제목 줄과 같은 높이(제목 + 행사 추가 버튼 40px + 아래 여백 + 테두리).
          <div className="flex min-h-[48px] items-center pb-2 border-b border-slate-200/80">
            <h1 className="min-w-0 text-2xl font-bold tracking-tight text-slate-900">
              <FadeOverflowText text="행사 전체 목록" />
            </h1>
          </div>
        }
        failure={data.status === 'error' ? toLoadFailure(data.error) : null}
        onRetry={data.reload}
        loadingMessage="행사 정보를 불러오는 중입니다."
        errorMessage="행사 정보를 불러오지 못했습니다."
      />
    );
  }

  return (
    <EventAttendanceManagePage
      {...props}
      events={data.events}
      setEvents={data.setEvents}
      attendees={data.attendees}
      setAttendees={data.setAttendees}
      loadEventTerms={data.loadEventTerms}
      loadEvent={data.loadEvent}
      loadEventScores={data.loadEventScores}
      patchAttendee={data.patchAttendee}
      createAttendee={data.createAttendee}
    />
  );
}
