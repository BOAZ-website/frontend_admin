/**
 * 회원 API 호출. 화면은 경로를 직접 쓰지 않고 이 함수들을 부른다.
 */
import { api, withQuery } from '@/shared/api/client';

import type { UserVerifyResponse } from '../model/dto';

/** 등록된 회원인지 이름으로 확인한다. 동명이인이면 후보를 모두 돌려준다. */
export function verifyUserName(name: string): Promise<UserVerifyResponse> {
  return api.get(withQuery('/api/v1/users/verify', { name }));
}
