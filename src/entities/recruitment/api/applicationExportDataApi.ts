import { api, shouldUseMockApi } from '@/shared/api/client';
import { ApiError } from '@/shared/api/apiError';

import { loadApplicationExportData } from '../model/applicationExportData';
import type {
  ApplicationExportReader,
  ExportAccount,
  ExportApplicant,
  ExportAnswersResponse,
} from '../model/applicationExportData';
import type { ExportTrack } from '../model/applicationExport';
import type { Question } from '../model/types';

interface ResponseEnvelope<T> {
  status: number;
  data: T;
}
async function getData<T>(path: string): Promise<T> {
  const response = await api.get<ResponseEnvelope<T>>(path);
  if (!response || response.status !== 200 || response.data == null) {
    throw new Error('실제 서버의 조회 응답이 올바르지 않습니다.');
  }
  return response.data;
}
const BASE = '/api/v1/admin/recruitment';
const reader: ApplicationExportReader = {
  account: () => getData<ExportAccount>('/api/v1/admin/accounts/me'),
  applicants: (id) => getData<ExportApplicant[]>(`${BASE}/${id}/applicants/evaluations`),
  questions: (id) => getData<Question[]>(`${BASE}/${id}/questions`),
  answers: (id) => getData<ExportAnswersResponse>(`${BASE}/applicants/${id}/answers`),
};

export function fetchApplicationExportData(recruitmentId: number, track: ExportTrack) {
  if (shouldUseMockApi()) {
    return Promise.reject(
      new ApiError(0, 'REAL_API_REQUIRED', '지원서 데이터를 불러오지 못했습니다.'),
    );
  }
  return loadApplicationExportData(reader, recruitmentId, track);
}
