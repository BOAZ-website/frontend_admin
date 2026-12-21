import type { ApplicationExportData } from '../model/applicationExportData';
import type { ExportTrack } from '../model/applicationExport';
import { createSampleApplicationExportData } from '../model/sampleApplicationExportData';
import { fetchApplicationExportData } from './applicationExportDataApi';
import { fetchQuestions } from './recruitmentApi';

/** 실제 인증 연결 뒤 이 값만 api로 변경한다. 런타임 오류 시 예시로 대체하지 않는다. */
export const APPLICATION_CSV_DATA_SOURCE: 'sample' | 'api' = 'sample';

type DataLoader = (recruitmentId: number, track: ExportTrack) => Promise<ApplicationExportData>;
const sources: Record<'sample' | 'api', DataLoader> = {
  sample: async (recruitmentId, track) =>
    createSampleApplicationExportData(track, await fetchQuestions(recruitmentId)),
  api: fetchApplicationExportData,
};

export const loadApplicationCsvData: DataLoader = sources[APPLICATION_CSV_DATA_SOURCE];
