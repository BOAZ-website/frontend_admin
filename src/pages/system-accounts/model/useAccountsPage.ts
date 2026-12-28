import { type ReactNode, useEffect, useState } from 'react';

import {
  changeAdminPassword,
  createAdminAccount,
  deleteAdminAccount,
  saveAccountPermissions,
  updateAdminAccount,
} from '@/entities/admin-account/api/adminAccountApi';
import { can } from '@/entities/admin-account/model/can';
import { passwordResetBlockReasonOf } from '@/entities/admin-account/model/passwordResetBlock';
import { GROUP_LEADER_TEAM } from '@/entities/admin-account/model/teams';
import type { AccountHolder, AdminAccount } from '@/entities/admin-account/model/types';
import type { MemberOptionItem } from '@/entities/club-member/model/memberDto';
import { buildAccountDelivery } from '@/features/account-delivery/model/accountDeliveryMessages';
import { isApiError } from '@/shared/api/apiError';
import { PAGE_LABELS } from '@/shared/config/pageLabels';
import { alertApiError } from '@/shared/lib/alertApiError';
import { useToast } from '@/shared/ui/useToast';

import type { IssueCredentials } from '../ui/CredentialIssueModal';
import type { AccountActions } from '../ui/OperatorRosterTable';
import { type AdminConsoleData, useAdminConsole } from './useAdminConsole';

/** 권한 관리 화면의 주소 이름. 권한 창을 연 사람은 '/' 뒤에 붙인다. */
const ACCOUNTS_HASH = 'system-accounts';

/** 권한 없음 응답. HOST 세션으로 /admin/accounts/me를 부르면 받는다. */
const HTTP_FORBIDDEN = 403;

/** 주소 '#system-accounts/<key>'의 사람 key(회원 id). 없으면 null. */
function holderKeyOfHash(): number | null {
  const [page, key] = window.location.hash.replace(/^#/, '').split('/');
  if (page !== ACCOUNTS_HASH || !key) return null;
  const id = Number(key);
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** 계정 발급·비밀번호 재설정 뒤 띄우는 전달문. */
interface Delivery {
  title: string;
  text: string;
}

/** 읽은 데이터에서 계산한 화면 값과, 데이터가 있어야 쓰는 처리 함수. */
interface AccountsPageDerived {
  actions: AccountActions;
  pageTitle: string;
  /** 권한 창에 보일 사람. 창이 닫혀 있으면 null. */
  permissionHolder: AccountHolder | null;
  /** 그룹 리더 계정 표의 사람(이름순). 보유자 목록을 읽지 못했으면 null. */
  groupLeaders: AccountHolder[] | null;
  canManagePermissions: boolean;
  canIssueAccounts: boolean;
  /** 다른 운영진의 팀·팀장 여부를 바꿀 수 있는지(ADMIN-04, 타 계정 정보 수정 권한). */
  canChangeTeams: boolean;
  isSelf: (account: AdminAccount) => boolean;
  /** 그 사람(회원 id)의 권한 창을 연다. 창에 필요한 정보를 읽지 못했으면 알린다. */
  handleOpenPermissions: (holderKey: number) => void;
  handleResetOthersPassword: (newPassword: string) => Promise<void>;
  handleIssueCredentials: (
    member: MemberOptionItem,
    credentials: IssueCredentials | null,
    teamName: string,
    isLeader: boolean,
  ) => Promise<boolean>;
  handleDeleteAccount: (account: AdminAccount) => void;
  handleSavePermissions: (account: AdminAccount, permissions: string[]) => Promise<boolean>;
  /** 권한 창에서 운영진 팀·팀장을 바꾼다. 팀을 옮기면 개별 권한 예외는 서버가 지운다. */
  handleChangeTeam: (
    account: AdminAccount,
    teamName: string,
    isLeader: boolean,
  ) => Promise<boolean>;
}

/** useAccountsPage가 돌려주는 값. */
export interface AccountsPageState {
  /** 처음 읽는 중이면 null. 다시 읽는 동안에는 앞의 값을 그대로 둔다. */
  data: AdminConsoleData | null;
  /** 처음 읽는 중이면 true. */
  isLoading: boolean;
  error: Error | null;
  reload: () => Promise<boolean>;
  /** 그룹 리더(HOST) 세션이라 이 화면을 쓸 수 없다. */
  isForbidden: boolean;
  derive: (loaded: AdminConsoleData) => AccountsPageDerived;
  permissionTargetKey: number | null;
  setPermissionTargetKey: (key: number | null) => void;
  passwordTarget: AdminAccount | null;
  setPasswordTarget: (account: AdminAccount | null) => void;
  isIssueOpen: boolean;
  setIsIssueOpen: (isOpen: boolean) => void;
  delivery: Delivery | null;
  setDelivery: (delivery: Delivery | null) => void;
  handleChangeDeliveryText: (text: string) => void;
  /** 성공 안내 토스트. 화면이 한 번 그린다. */
  toastNode: ReactNode;
}

/**
 * 권한 관리 화면 상태와 처리 함수. 쓰기는 API로 보내고 성공하면 목록을 다시 읽는다(R7-6).
 * 데이터에서 계산하는 값(권한별 버튼 막기 이유, 권한 창 대상 등)은 derive(data)로 얻는다.
 */
export function useAccountsPage(onSelfDeleted: () => void): AccountsPageState {
  const { data, error, reload } = useAdminConsole();
  const { showToast, toastNode } = useToast();
  /**
   * 권한 창을 연 사람(AccountHolder.key, 회원 id). 주소 '#system-accounts/<key>'에 남겨,
   * 새로고침하거나 다른 화면(감사 로그의 이름)에서 그 주소로 들어와도 창이 열린 채 시작한다.
   * 창을 닫으면 주소를 '#system-accounts'로 되돌린다.
   */
  const [permissionTargetKey, setPermissionTargetKey] = useState<number | null>(holderKeyOfHash);
  useEffect(() => {
    const hash = permissionTargetKey
      ? `#${ACCOUNTS_HASH}/${encodeURIComponent(permissionTargetKey)}`
      : `#${ACCOUNTS_HASH}`;
    if (window.location.hash !== hash) window.history.replaceState(null, '', hash);
  }, [permissionTargetKey]);
  const [passwordTarget, setPasswordTarget] = useState<AdminAccount | null>(null);
  /** "+ 계정"으로 여는 계정 발급 창. */
  const [isIssueOpen, setIsIssueOpen] = useState(false);
  /** 계정을 발급하거나 다른 계정의 비밀번호를 재설정한 뒤 띄우는 전달문. */
  const [delivery, setDelivery] = useState<Delivery | null>(null);

  /**
   * 이 화면은 운영진 계정 전용이다. 그룹 리더(HOST) 세션은 /me(ADMIN-07)가 소속 '그룹리더'로 답하고,
   * 그 밖에 읽기가 403이면 같은 안내를 보인다.
   */
  const isForbidden =
    data?.me.team_name === GROUP_LEADER_TEAM ||
    (!data && isApiError(error, { status: HTTP_FORBIDDEN }));

  /** 읽은 데이터에서 화면이 쓰는 값과 처리 함수를 만든다. */
  const derive = (loaded: AdminConsoleData): AccountsPageDerived => {
    const { me, accounts, holders } = loaded;
    const isSelf = (account: AdminAccount) => account.admin_id === me.admin_id;
    const canManagePermissions = can(me, 'ADMIN_PERMISSION_WRITE');
    const canIssueAccounts = can(me, 'ADMIN_ACCOUNT_CREATE_DELETE');
    const canChangeTeams = can(me, 'ADMIN_ACCOUNT_WRITE');
    const actions: AccountActions = {
      // 본인은 내 계정 창에서만 바꾸고(#92), MASTER는 서버도 400 CANNOT_MODIFY_MASTER_CREDENTIALS로 막는다.
      // 본인·MASTER는 HOST 계정 탭과 같은 판단·문구를 쓴다. 그 밖의 계정은 이 화면 기준(ADMIN_ACCOUNT_WRITE)으로만 연다.
      // HOST_ACCOUNT_WRITE만으로는 열지 않는다(06-system.md "비밀번호를 바꾸는 곳").
      passwordResetBlockReason: (account) => {
        if (isSelf(account) || account.role === 'MASTER')
          return passwordResetBlockReasonOf(me, account);
        return can(me, 'ADMIN_ACCOUNT_WRITE')
          ? null
          : '다른 운영진의 비밀번호를 재설정할 권한이 없습니다.';
      },
      // 본인 계정도 지울 수 있다(ADMIN-05). 마지막 MASTER 삭제는 서버가 400 LAST_MASTER로 막는다.
      deleteBlockReason: () =>
        can(me, 'ADMIN_ACCOUNT_CREATE_DELETE') ? null : '운영진 계정을 삭제할 권한이 없습니다.',
    };
    const pageTitle = accounts ? PAGE_LABELS['system-accounts'] : '내 계정 정보';
    /** 권한 창에 보일 사람(운영진 또는 HOST 계정만 있는 사람). 계정 목록에 없으면 창을 열지 않는다. */
    const permissionHolder = holders?.find((holder) => holder.key === permissionTargetKey) ?? null;
    /** 그룹 리더 계정 표의 사람: 그룹을 맡았거나 HOST 계정이 있는 사람(운영진 여부와 관계없이), 이름순. */
    const groupLeaders =
      holders
        ?.filter((holder) => holder.leaderGroups.length > 0 || holder.hostLogins.length > 0)
        .sort((a, b) => a.name.localeCompare(b.name, 'ko')) ?? null;
    // 주소에 계정이 없는 사람이 들어오면 창 없이 권한 관리 화면만 열고, 주소도 '#system-accounts'로 되돌린다.
    if (permissionTargetKey !== null && holders && !permissionHolder) {
      setPermissionTargetKey(null);
    }

    const handleOpenPermissions = (holderKey: number) => {
      if (!loaded.catalog || !holders) {
        window.alert(
          '권한 정보를 불러오지 못해 권한 창을 열 수 없습니다. 위쪽 "다시 시도"를 눌러 주세요.',
        );
        return;
      }
      setPermissionTargetKey(holderKey);
    };

    /**
     * API 요청을 보내고 성공하면 데이터를 다시 읽는다. 실패하면 서버가 돌려준 사유를 알린다.
     * 다시 읽기가 끝난 뒤에 돌아가므로, 화면은 갱신된 데이터로 다음 동작을 받는다.
     */
    const run = async (work: () => Promise<unknown>, successMessage?: string): Promise<boolean> => {
      try {
        await work();
      } catch (requestError) {
        alertApiError(requestError);
        return false;
      }
      // 저장은 끝났으므로 true를 돌려준다. 목록을 다시 읽지 못했으면 화면이 최신이 아니라는 것을 따로 알린다.
      const isReloaded = await reload();
      if (!isReloaded) {
        window.alert(
          `${successMessage ?? '저장했습니다.'} 목록을 새로 불러오지 못했으니 위쪽 "다시 시도"를 눌러 주세요.`,
        );
      } else if (successMessage) {
        showToast(successMessage);
      }
      return true;
    };

    /**
     * 다른 계정의 비밀번호 재설정. 출결의 그룹 계정 관리와 같은 흐름이다:
     * 새 비밀번호 입력 → 한 번 더 확인 → 재설정 → 본인에게 보낼 전달문 창.
     * 비밀번호 규칙 검사는 서버가 한다.
     */
    const handleResetOthersPassword = async (newPassword: string) => {
      if (!passwordTarget) return;
      const target = passwordTarget;
      const message = `${target.display_name}님 계정의 비밀번호를 재설정할까요?\n기존 로그인이 모두 해제되고, 계정·권한은 그대로 남습니다.`;
      if (!window.confirm(message)) return;
      const isReset = await run(() =>
        changeAdminPassword(target.admin_id, { new_password: newPassword }),
      );
      if (!isReset) return;
      setPasswordTarget(null);
      setDelivery(
        buildAccountDelivery('passwordReset', {
          name: target.display_name,
          username: target.username,
          password: newPassword,
        }),
      );
    };

    /**
     * 운영진 계정 발급(ADMIN-02). 계정이 없는 회원은 아이디·초기 비밀번호로 새로 만들고 본인에게 보낼 전달문 창을 띄운다.
     * HOST 계정이 있는 회원은 그 계정을 운영진 계정으로 바꾸므로 아이디·비밀번호를 보내지 않고 완료만 알린다.
     * 아이디 형식·중복과 비밀번호 규칙 검사는 서버가 한다.
     */
    const handleIssueCredentials = async (
      member: MemberOptionItem,
      credentials: IssueCredentials | null,
      teamName: string,
      isLeader: boolean,
    ) => {
      const isIssued = await run(
        () =>
          createAdminAccount({
            member_id: member.member_id,
            team_name: teamName,
            is_leader: isLeader,
            ...(credentials ?? {}),
          }),
        credentials
          ? undefined
          : `${member.display_name}님의 HOST 계정을 ${teamName} 운영진 계정으로 바꿨습니다. 아이디와 비밀번호는 그대로입니다.`,
      );
      if (isIssued && credentials) {
        setDelivery(
          buildAccountDelivery('issue', {
            name: member.display_name,
            username: credentials.username,
            password: credentials.password,
          }),
        );
      }
      return isIssued;
    };

    /** 계정 삭제(ADMIN-05). 본인 계정을 지우면 세션이 끝나므로 바로 로그인 화면으로 보낸다. */
    const handleDeleteAccount = (account: AdminAccount) => {
      const isOwn = isSelf(account);
      const message = isOwn
        ? `본인 계정 '${account.username} (${account.display_name})'을(를) 삭제할까요?\n삭제하면 바로 로그아웃되고 이 계정으로 다시 로그인할 수 없습니다.`
        : `운영진 '${account.username} (${account.display_name})'을(를) 삭제할까요?\n로그인 계정과 개별 권한이 지워지고, 동아리원 정보와 감사 로그는 그대로 남습니다.`;
      if (!window.confirm(message)) {
        return;
      }
      if (!isOwn) {
        void run(() => deleteAdminAccount(account.admin_id), '계정을 삭제했습니다.');
        return;
      }
      void deleteAdminAccount(account.admin_id).then(() => {
        window.alert('계정을 삭제했습니다. 로그인 화면으로 이동합니다.');
        onSelfDeleted();
      }, alertApiError);
    };

    const handleSavePermissions = (account: AdminAccount, permissions: string[]) =>
      run(() => saveAccountPermissions(account.admin_id, { permissions }));

    return {
      actions,
      pageTitle,
      permissionHolder,
      groupLeaders,
      canManagePermissions,
      canIssueAccounts,
      canChangeTeams,
      isSelf,
      handleOpenPermissions,
      handleResetOthersPassword,
      handleIssueCredentials,
      handleDeleteAccount,
      handleSavePermissions,
      // 팀을 옮기면 개별 권한 예외는 서버가 지운다. 팀장 여부는 팀을 옮길 때도 함께 보낸다(ADMIN-04).
      handleChangeTeam: (account, teamName, isLeader) =>
        run(() =>
          updateAdminAccount(
            account.admin_id,
            teamName === account.team_name
              ? { is_leader: isLeader }
              : { team_name: teamName, is_leader: isLeader },
          ),
        ),
    };
  };

  return {
    data,
    error,
    reload,
    isLoading: !data && !error,
    isForbidden,
    derive,
    permissionTargetKey,
    setPermissionTargetKey,
    passwordTarget,
    setPasswordTarget,
    isIssueOpen,
    setIsIssueOpen,
    delivery,
    setDelivery,
    handleChangeDeliveryText: (text: string) =>
      setDelivery((current) => (current ? { ...current, text } : current)),
    toastNode,
  };
}
