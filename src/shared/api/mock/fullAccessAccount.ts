/**
 * 개발용 시험 계정(`boaz_dev_all`, db/admin-seed-dev.sql). 권한 설계와 별개로 모든 화면을 둘러보고 시험하는 계정이라
 * 임시 API의 권한 검사와 담당 그룹(그룹장) 검사를 모두 통과한다(#267). 실제 서버에는 이런 계정이 없다.
 * 담당 팀장이 아니어도 모든 ADV 팀과 스터디의 그룹장 조회와 제출(ATT-67~71)을 할 수 있다.
 *
 * 아이디(username)는 API로 바꿀 수 있어 판별에 쓰지 않고, 바꿀 수 없는 회원 ID(member_id)로 판별한다.
 * 이 계정에 저장한 권한 예외는 효과가 없고, "마지막 관리자" 보호 계산에서는 빠진다(adminAccountRoutes.ts guardLockout).
 *
 * shortcut: 임시 API에서만 통한다. 실제 로그인 연동(PLT-SESSION) 뒤 개발용 시드(db/*-seed-dev.sql)와 함께 지운다.
 */
export const FULL_ACCESS_USER_ID = 1073;

export const isFullAccessAccount = (row: { member_id: number }): boolean =>
  row.member_id === FULL_ACCESS_USER_ID;
