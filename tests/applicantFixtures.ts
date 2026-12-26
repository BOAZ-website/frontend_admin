import initSqlJs from 'sql.js';

import type {
  ApplicantEvaluationSummaryDto,
  ApplicantSummaryDto,
} from '../src/entities/recruitment/model/applicantDto';
import { mergeApplicants } from '../src/pages/recruiting-evaluation/model/evaluationStatus';
import { recordWrite } from '../src/shared/api/mock/audit';
import { MOCK_ROUTES } from '../src/shared/api/mock/mockRoutes';
import { createRouter } from '../src/shared/api/mock/router';
import { createDatabase } from '../src/shared/db/createDatabase';
import { schemaSql, seedSql } from './dbSql';

/** 시드의 28기 공고. 지원자 6명(101~106번)이 있다. */
export const RECRUITMENT_28 = 1;
/** 차기대표진(엔지니어링). 전체 부문 평가와 최종 합불 권한이 있고 101번 지원자를 평가했다. */
export const ALL_TRACK_ID = 34;

/** 시드로 만든 임시 DB와 임시 API. 처음에는 전체 부문 권한 계정으로 로그인해 있다. */
export async function setupApplicants() {
  const db = createDatabase(await initSqlJs(), schemaSql, seedSql);
  const router = createRouter(MOCK_ROUTES, { aroundWrite: recordWrite });
  const call = <T>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
  ) => router.dispatch(db, method, path, body) as { status: number; data: T };
  const actAs = (accountId: number) => call('PUT', '/api/v1/mock/admin-session', { accountId });
  actAs(ALL_TRACK_ID);
  /** 화면이 보는 지원자 목록(REC-ADMIN-13과 14를 합친 것). */
  const applicants = () => {
    const path = `/api/v1/admin/recruitment/${RECRUITMENT_28}/applicants`;
    return mergeApplicants(
      call<ApplicantSummaryDto[]>('GET', path).data,
      call<ApplicantEvaluationSummaryDto[]>('GET', `${path}/evaluations`).data,
    );
  };
  return { db, call, actAs, applicants };
}
