import type { Track } from '@/entities/track/model/track';
import type { ApplicationExportData } from '../model/applicationExportData';
import { fetchQuestions } from './recruitmentApi';

export type ApplicationCsvDatasets = Record<Track, ApplicationExportData>;
/**
 * 실제 API 공급자도 같은 계약을 반환하면 CSV 생성기는 그대로 쓴다.
 * 파일명의 SAMPLE, 예시 데이터 배지, 개발 환경 조건은 공급자를 바꿀 때 함께 바꾼다.
 */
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
