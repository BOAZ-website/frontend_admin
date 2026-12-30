import type { MockRoute } from '../src/shared/api/mock/router';

/**
 * 아무 키나 받고 로그인·권한을 보지 않는 시험용 쓰기 경로. 감사 기록 남기기(recordWrite)만 실제 앱과 같게 거쳐,
 * 기록의 가리기 규칙과 수행자를 본다.
 */
export const ECHO_ROUTE: MockRoute = {
  method: 'PATCH',
  pattern: '/api/v1/test/echo',
  summary: '시험용: 받은 본문을 그대로 기록',
  audit: { action: 'MEMBER_UPDATE', targetType: 'USER', targets: () => ['71'] },
  handler: () => ({ status: 200, data: null }),
};
