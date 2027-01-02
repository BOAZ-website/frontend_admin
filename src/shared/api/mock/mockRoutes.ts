/**
 * 임시 API 전체 경로 목록. 경로·설명은 리소스별 routes 파일에 함께 적혀 있다.
 * DB를 불러오지 않는 모듈이라 테스트에서도 그대로 가져다 쓴다.
 */
import type { MockRoute } from './router';
import { adminAccountRoutes } from './routes/adminAccountRoutes';
import { advAttendanceRoutes } from './routes/advAttendanceRoutes';
import { attendanceOverviewRoutes } from './routes/attendanceOverviewRoutes';
import { auditLogRoutes } from './routes/auditLogRoutes';
import { authRoutes } from './routes/authRoutes';
import { baseAttendanceRoutes } from './routes/baseAttendanceRoutes';
import { commonRoutes } from './routes/commonRoutes';
import { eventRoutes } from './routes/eventRoutes';
import { eventScoreRoutes } from './routes/eventScoreRoutes';
import { hostRoutes } from './routes/hostRoutes';
import { memberRoutes } from './routes/memberRoutes';
import { applicantRoutes } from './routes/applicantRoutes';
import { recruitmentRoutes } from './routes/recruitmentRoutes';
import { archiveRoutes } from './routes/archiveRoutes';
import { curriculumRoutes } from './routes/curriculumRoutes';
import { faqRoutes } from './routes/faqRoutes';
import { reviewRoutes } from './routes/reviewRoutes';
import { groupRoutes } from './routes/groupRoutes';
import { seasonRoutes } from './routes/seasonRoutes';
import { scoreRoutes } from './routes/scoreRoutes';
import { scoreRuleRoutes } from './routes/scoreRuleRoutes';
import { seasonScoreRoutes } from './routes/seasonScoreRoutes';
import { studyAttendanceRoutes } from './routes/studyAttendanceRoutes';
import { studyScoreRoutes } from './routes/studyScoreRoutes';
import { teamAttendanceRoutes } from './routes/teamAttendanceRoutes';
import { userRoutes } from './routes/userRoutes';

export const MOCK_ROUTES: readonly MockRoute[] = [
  ...authRoutes,
  ...commonRoutes,
  ...seasonRoutes,
  ...groupRoutes,
  ...baseAttendanceRoutes,
  ...advAttendanceRoutes,
  ...studyAttendanceRoutes,
  ...userRoutes,
  ...teamAttendanceRoutes,
  ...scoreRoutes,
  ...seasonScoreRoutes,
  ...scoreRuleRoutes,
  ...attendanceOverviewRoutes,
  ...studyScoreRoutes,
  ...hostRoutes,
  ...eventRoutes,
  ...eventScoreRoutes,
  ...memberRoutes,
  ...adminAccountRoutes,
  ...auditLogRoutes,
  ...recruitmentRoutes,
  ...applicantRoutes,
  ...archiveRoutes,
  ...curriculumRoutes,
  ...faqRoutes,
  ...reviewRoutes,
];
