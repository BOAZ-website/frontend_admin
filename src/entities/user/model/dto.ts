import type { UserProfile } from './types';

export interface UserVerifyResponse {
  name: string;
  registered: boolean;
  /** 동명이인이면 여러 명. */
  matches: UserProfile[];
}
