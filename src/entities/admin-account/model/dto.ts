/**
 * 계정 만들기(POST /api/v1/admin/accounts, 백엔드 ADMIN-02). 필드 이름은 명세 그대로(snake_case)다.
 * 계정이 없는 회원은 username·password가 필수이고, HOST 계정이 있는 회원(MEM-05의 admin_id가 있음)은 둘을 보내지 않는다.
 * HOST 계정이 있으면 새 계정을 만들지 않고 그 계정을 운영진 계정으로 바꾼다.
 */
export interface AdminCreateRequest {
  member_id: number;
  username?: string;
  password?: string;
  team_name: string;
  is_leader: boolean;
}

/** 계정 만들기 응답. HOST 계정을 바꿨으면 그 계정의 기존 id다. */
export interface AdminCreateResponse {
  admin_id: number;
}

/**
 * 팀·팀장 여부 수정(PATCH /api/v1/admin/accounts/{id}, 백엔드 ADMIN-04). 하나 이상 보내고, 생략한 값은 유지한다.
 * 팀을 실제로 바꿀 때는 is_leader도 함께 보낸다.
 */
export interface AdminUpdateRequest {
  team_name?: string;
  is_leader?: boolean;
}

/**
 * 비밀번호 변경(PATCH .../password, 백엔드 ADMIN-06). 필드 이름은 백엔드 명세 그대로(snake_case)다.
 * 본인 계정이면 현재 비밀번호가 필요하다(없으면 400, 틀리면 400 INVALID_CURRENT_PASSWORD).
 */
export interface AdminPasswordRequest {
  new_password: string;
  current_password?: string;
}

/** 계정별 권한 저장(PUT .../permissions). 체크된 최종 집합을 보내고 기본 세트와의 차이는 서버가 계산한다. */
export interface AdminPermissionsRequest {
  permissions: string[];
}
