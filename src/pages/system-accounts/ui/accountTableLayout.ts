/**
 * 권한 관리 패널 표의 위·아래 영역 높이(px, ScrollTableBox). 1440×900에서 잰 표 위쪽 위치와 패널 아래 여백을 더한 값이다.
 * 운영진 계정 표는 위에 필터 줄이 있어 표가 274px에서, 그룹 리더·권한 매트릭스 표는 220px에서 시작한다.
 */
export const ACCOUNT_TABLE_RESERVED_PX = { withFilter: 336, plain: 282 } as const;
