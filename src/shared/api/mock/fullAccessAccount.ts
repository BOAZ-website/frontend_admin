/**
 * 개발용 시험 계정(`boaz_dev_all`, db/seed-dev.sql). 권한 설계와 별개로 모든 화면을 둘러보고 시험하는 계정이라
 * 임시 API의 권한 검사와 담당 그룹(그룹장) 검사를 모두 통과한다(#267). 실제 서버에는 이런 계정이 없다.
 *
 * shortcut: 임시 API에서만 통한다. 실제 로그인 연동(PLT-SESSION) 뒤 db/seed-dev.sql과 함께 지운다.
 */
export const FULL_ACCESS_USERNAME = 'boaz_dev_all';

export const isFullAccessAccount = (row: { username: string }): boolean =>
  row.username === FULL_ACCESS_USERNAME;
