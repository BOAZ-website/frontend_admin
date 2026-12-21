import { api, withQuery } from '@/shared/api/client';

import type { ApplicationExportResponse } from '../model/applicationExport';

/** 부문을 넘기지 않는다. 한 번 호출하면 세 부문이 모두 S3에 저장된다. */
export function requestApplicationExport(term: number): Promise<ApplicationExportResponse> {
  return api.post(
    withQuery('/api/v1/admin/recruitment/applications/download', {
      term,
      decision: 'PASS',
    }),
  );
}
