/**
 * 권한 관리 패널 표의 위·아래 영역 높이(px, ScrollTableBox). 1440×900에서 잰 표 위쪽 위치와 패널 아래 여백을 더한 값이다.
 * 운영진 계정 표는 위에 필터 줄이 있어 표가 274px에서, 그룹 리더·권한 매트릭스 표는 220px에서 시작한다.
 */
export const ACCOUNT_TABLE_RESERVED_PX = { withFilter: 336, plain: 282 } as const;

/** 운영진·그룹 계정 표의 아이디 칸. 칩 없이 다른 칸과 같은 서체·크기(Pretendard 14px)로 둔다. */
export const ID_CHIP = 'text-sm text-[#4b4d52]';
