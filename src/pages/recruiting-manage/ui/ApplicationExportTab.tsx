import { useRef, useState } from 'react';
import { Download } from 'lucide-react';

import { applicationCsvSource } from '@/entities/recruitment/api/applicationCsvSource';
import {
  canDownloadSampleCsv,
  CSV_DOWNLOAD_UNAVAILABLE,
} from '@/entities/recruitment/model/applicationCsvPolicy';
import { TRACKS, getTrackLabel, type Track } from '@/entities/track/model/track';
import { TRACK_IMAGE } from '@/entities/user/model/trackImage';
import { isApiError } from '@/shared/api/apiError';
import { alertApiError } from '@/shared/lib/alertApiError';
import { toLoadFailure } from '@/shared/lib/formatApiError';
import { useLoaded } from '@/shared/lib/useLoaded';
import { LoadFailureNotice } from '@/shared/ui/status/LoadFailureNotice';
import { MODAL_CONFIRM_BTN } from '@/shared/ui/systemStyles';

import {
  applicationCsvApplicants,
  buildApplicationCsv,
  applicationCsvFilename,
  EmptyApplicationExportError,
} from '../model/applicationCsv';

const loadDatasets = (key: string) => applicationCsvSource.load(Number(key));

interface ApplicationExportTabProps {
  recruitmentId: number | null;
  term: number | null;
  recruitmentError: Error | null;
  isLoadingRecruitments: boolean;
  reloadRecruitments: () => void;
}

export function ApplicationExportTab({
  recruitmentId,
  term,
  recruitmentError,
  isLoadingRecruitments,
  reloadRecruitments,
}: ApplicationExportTabProps) {
  const enabled = canDownloadSampleCsv(import.meta.env.DEV);
  const datasets = useLoaded(
    enabled && recruitmentId !== null ? String(recruitmentId) : null,
    loadDatasets,
  );
  const pending = useRef(false);
  const [preparingTrack, setPreparingTrack] = useState<Track | null>(null);
  const failure = recruitmentError ?? datasets.error;

  async function download(track: Track): Promise<void> {
    if (!enabled || term === null || !datasets.data || failure || pending.current) return;
    pending.current = true;
    setPreparingTrack(track);
    try {
      // 렌더링된 명단과 같은 스냅샷을 사용한다. 클릭할 때 데이터를 다시 만들지 않는다.
      const content = buildApplicationCsv(track, datasets.data[track]);
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8;' }));
      const link = document.createElement('a');
      try {
        link.href = url;
        link.download = applicationCsvFilename(track, term);
        document.body.appendChild(link);
        link.click();
      } finally {
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (error) {
      if (isApiError(error)) alertApiError(error);
      else if (error instanceof EmptyApplicationExportError) window.alert(error.message);
      else {
        console.error('CSV 파일 생성에 실패했습니다.', error);
        window.alert('CSV 파일을 만들지 못했습니다. 다시 시도해 주세요.');
      }
    } finally {
      pending.current = false;
      setPreparingTrack(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-bold tracking-tight text-slate-900">지원서 내보내기</h2>
        {term !== null && <span className="text-sm text-slate-600">제{term}기</span>}
        {enabled && (
          <span className="rounded-sm border border-slate-200 px-2 py-0.5 text-xs text-slate-600">
            예시 데이터
          </span>
        )}
      </div>
      {!enabled && (
        <p id="csv-unavailable" className="text-xs text-slate-500">
          {CSV_DOWNLOAD_UNAVAILABLE}
        </p>
      )}
      {enabled && !isLoadingRecruitments && recruitmentId === null && !recruitmentError && (
        <p className="text-xs text-slate-500">내보낼 모집 공고가 없습니다.</p>
      )}
      {enabled && failure && (
        <LoadFailureNotice
          failure={toLoadFailure(failure)}
          title="CSV 내려받기에 필요한 정보를 불러오지 못했습니다."
          isRetrying={isLoadingRecruitments || datasets.isLoading}
          onRetry={() => {
            if (recruitmentError) reloadRecruitments();
            if (datasets.error) datasets.reload();
          }}
        />
      )}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {TRACKS.map((track) => {
          const label = getTrackLabel(track, term);
          const preparing = preparingTrack === track;
          const applicants =
            failure || !datasets.data ? [] : applicationCsvApplicants(track, datasets.data[track]);
          return (
            <div key={track} className="space-y-4 rounded-md border border-slate-200 bg-white p-6">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm text-slate-600">
                  <img src={TRACK_IMAGE[track]} alt="" className="size-5 object-contain" />
                  <span>{label}</span>
                </div>
                <h3 className="mt-2 text-base font-bold text-slate-900">서류 합격자 명단</h3>
              </div>
              {enabled && datasets.data && !failure && (
                <table
                  className="w-full text-left text-xs text-slate-700"
                  aria-label={`${label} 부문 예시 합격자 명단`}
                >
                  <thead>
                    <tr>
                      <th scope="col" className="pb-2 font-semibold">
                        성명
                      </th>
                      <th scope="col" className="pb-2 text-right font-semibold">
                        user_id
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {applicants.map((applicant) => (
                      <tr key={applicant.id}>
                        <td className="py-1">{applicant.name}</td>
                        <td className="py-1 text-right">{applicant.user_id}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <button
                type="button"
                aria-label={`${label} 부문 ${preparing ? 'CSV 파일 준비 중' : 'CSV 다운로드'}`}
                aria-busy={preparing}
                aria-describedby={!enabled ? 'csv-unavailable' : undefined}
                disabled={
                  !enabled ||
                  recruitmentId === null ||
                  isLoadingRecruitments ||
                  datasets.isLoading ||
                  !!failure ||
                  !datasets.data ||
                  preparingTrack !== null
                }
                onClick={() => void download(track)}
                className={`${MODAL_CONFIRM_BTN} flex w-full items-center justify-center gap-2 active:border-slate-400 active:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400`}
              >
                <Download size={14} aria-hidden="true" />
                <span>{preparing ? '파일 준비 중…' : 'CSV 다운로드'}</span>
              </button>
            </div>
          );
        })}
      </div>
      <span role="status" className="sr-only">
        {preparingTrack === null
          ? ''
          : `${getTrackLabel(preparingTrack, term)} 부문 CSV 파일 준비 중`}
      </span>
    </div>
  );
}
