import { useCallback, useEffect, useRef, useState } from 'react';

import {
  fetchAccountHolders,
  fetchAdminAccounts,
  fetchMyAccount,
  fetchMyAccountDetail,
  fetchPermissionCatalog,
} from '@/entities/admin-account/api/adminAccountApi';
import { can } from '@/entities/admin-account/model/can';
import { GROUP_LEADER_TEAM } from '@/entities/admin-account/model/teams';
import type {
  AccountHolder,
  AdminAccount,
  MyAccount,
  PermissionCatalog,
} from '@/entities/admin-account/model/types';

export interface AdminConsoleData {
  me: MyAccount;
  /**
   * 본인 계정 상세(ADMIN-03). 계정 목록 조회 권한이 없어 내 계정 카드를 보일 때만 읽는다.
   * 목록이 있거나 상세를 읽지 못했으면 null이다.
   */
  myDetail: AdminAccount | null;
  /** 권한 카탈로그. 읽지 못했으면 null. */
  catalog: PermissionCatalog | null;
  /** 계정 목록 조회 권한이 없으면 null(요청하지 않는다). */
  accounts: AdminAccount[] | null;
  /** 계정을 가진 사람 전체(운영진 + HOST). 계정 목록 조회 권한이 없거나 읽지 못했으면 null. */
  holders: AccountHolder[] | null;
  /** 카탈로그·보유자 목록·본인 상세를 읽다 난 첫 오류. 모두 읽었으면 null. */
  auxiliaryError: Error | null;
}

export interface AdminConsoleState {
  /** 처음 읽는 중이면 null. 다시 읽다 실패하면 이전 값을 그대로 둔다. */
  data: AdminConsoleData | null;
  /** 마지막으로 읽기에 실패한 사유. 다시 읽기를 시작하면 비운다. */
  error: Error | null;
  /**
   * 모두 다시 읽는다. 다시 읽었으면 true, 실패했으면 false를 돌려준다(실패 사유는 error에 둔다).
   * 쓰기 요청 뒤에 부르는 쪽은 false면 "저장은 됐지만 목록이 최신이 아니다"를 따로 알린다.
   */
  reload: () => Promise<boolean>;
}

const toError = (error: unknown): Error =>
  error instanceof Error ? error : new Error(String(error));

/**
 * 로그인한 계정(/me)의 유효 권한을 먼저 읽고, 권한이 있는 데이터(계정 목록)만 요청한다.
 * /me와 계정 목록을 못 읽으면 실패하고, 그 밖의 읽기는 실패해도 null로 두고 화면을 연다.
 */
async function loadAdminConsole(): Promise<AdminConsoleData> {
  let auxiliaryError: Error | null = null;
  const optional = <T>(request: Promise<T>): Promise<T | null> =>
    request.catch((error: unknown) => {
      auxiliaryError ??= toError(error);
      return null;
    });
  const [me, catalog] = await Promise.all([fetchMyAccount(), optional(fetchPermissionCatalog())]);
  const canReadAccounts = can(me, 'ADMIN_ACCOUNT_READ');
  const [accounts, holders, myDetail] = await Promise.all([
    canReadAccounts ? fetchAdminAccounts() : null,
    canReadAccounts ? optional(fetchAccountHolders()) : null,
    // 상세를 못 읽어도 카드는 /me 값으로 보인다. HOST는 상세를 읽을 권한이 없어 요청하지 않는다.
    canReadAccounts || me.team_name === GROUP_LEADER_TEAM
      ? null
      : optional(fetchMyAccountDetail(me.admin_id)),
  ]);
  return { me, myDetail, catalog, accounts, holders, auxiliaryError };
}

/** 이번에 읽지 못한 보조 값은 전에 읽은 값으로 둔다. 비우면 열려 있던 권한 창이 닫힌다. */
export function keepUnread(
  loaded: AdminConsoleData,
  previous: AdminConsoleData | null,
): AdminConsoleData {
  if (!loaded.auxiliaryError || !previous) return loaded;
  return {
    ...loaded,
    myDetail: loaded.myDetail ?? previous.myDetail,
    catalog: loaded.catalog ?? previous.catalog,
    // 목록을 볼 권한이 없어졌으면 전에 읽은 보유자도 보이지 않는다.
    holders: loaded.accounts && (loaded.holders ?? previous.holders),
  };
}

/**
 * 시스템·계정 화면의 데이터. 쓰기 요청 뒤에는 reload로 모두 다시 읽는다.
 * 처음 읽기·reload·"다시 시도"가 겹쳐도 마지막으로 보낸 요청의 결과만 반영한다(늦게 온 이전 응답은 버린다).
 */
export function useAdminConsole(): AdminConsoleState {
  const [data, setData] = useState<AdminConsoleData | null>(null);
  const [error, setError] = useState<Error | null>(null);
  /** 마지막으로 보낸 읽기 요청 번호. 화면을 떠나면 -1로 두어 남은 응답을 모두 버린다. */
  const latestRequestRef = useRef(0);

  const load = useCallback(async (): Promise<boolean> => {
    const requestId = latestRequestRef.current + 1;
    latestRequestRef.current = requestId;
    setError(null);
    try {
      const loaded = await loadAdminConsole();
      if (latestRequestRef.current !== requestId) return false;
      setData((previous) => keepUnread(loaded, previous));
      return loaded.auxiliaryError === null;
    } catch (loadError) {
      if (latestRequestRef.current === requestId) setError(toError(loadError));
      return false;
    }
  }, []);

  useEffect(() => {
    void load();
    return () => {
      latestRequestRef.current = -1;
    };
  }, [load]);

  return { data, error, reload: load };
}
