import type { Track } from '@/entities/track/model/track';
import type { ApplicationExportData } from '../model/applicationExportData';
import { fetchQuestions } from './recruitmentApi';

export type ApplicationCsvDatasets = Record<Track, ApplicationExportData>;
/** 실제 API 공급자도 같은 계약을 반환하면 화면과 CSV 생성기를 바꾸지 않는다. */
export interface ApplicationCsvSource {
  load: (recruitmentId: number) => Promise<ApplicationCsvDatasets>;
}

export const applicationCsvSource: ApplicationCsvSource = {
  async load(recruitmentId) {
    if (!import.meta.env?.DEV) throw new Error('예시 CSV는 개발 환경에서만 사용할 수 있습니다.');
    const { createSampleApplicationExportData } =
      await import('../model/sampleApplicationExportData');
    const questions = await fetchQuestions(recruitmentId);
    return {
      ANALYSIS: createSampleApplicationExportData('ANALYSIS', questions),
      VISUALIZATION: createSampleApplicationExportData('VISUALIZATION', questions),
      ENGINEERING: createSampleApplicationExportData('ENGINEERING', questions),
    };
  },
};
