import { Fragment, type ReactNode } from 'react';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { EmptyState } from '@/shared/ui/empty/EmptyState';
import { TrashIcon } from '@/shared/ui/TrashIcon';

import { TEAMS_WITHOUT_LEAD } from '@/entities/admin-account/model/teams';
import type { AdminAccount } from '@/entities/admin-account/model/types';
import { trackLabelOf } from '@/entities/track/model/track';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { Tooltip } from '@/shared/ui/Tooltip';
import { ICON_BTN } from '@/shared/ui/systemStyles';
import { FadeTd } from '@/shared/ui/table/FadeTd';
import { TABLE_BOX, TD_CLASS, TH_CLASS } from '@/shared/ui/table/tableStyles';
import { ResizableTh } from '@/shared/ui/table/ResizableTh';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';
import { useColumnResize } from '@/shared/ui/table/useColumnResize';
import { ACCOUNT_TABLE_RESERVED_PX, ID_CHIP } from './accountTableLayout';

/**
 * 운영진 행의 관리 버튼(비밀번호 재설정·삭제)을 쓸 수 없는 사유. null이면 쓸 수 있다.
 * 버튼은 줄마다 같은 자리에 늘 보이고, 쓸 수 없으면 흐리게 두어 마우스를 올리면 사유를 보인다.
 * 권한 버튼은 늘 쓸 수 있다(권한을 바꿀 수 없는 사람에게는 권한 창이 보기 전용으로 열린다).
 */
export interface AccountActions {
  passwordResetBlockReason: (account: AdminAccount) => string | null;
  deleteBlockReason: (account: AdminAccount) => string | null;
}

/** 쓸 수 없을 때 흐리게 두는 아이콘 버튼. */
const ACTION_BTN = `${ICON_BTN} disabled:cursor-not-allowed disabled:text-slate-300 disabled:hover:bg-transparent`;

interface IconActionProps {
  label: string;
  /** 쓸 수 없는 사유. 있으면 버튼을 흐리게 두고 말풍선에 사유를 보인다. */
  blockReason: string | null;
  onClick: () => void;
  children: ReactNode;
  isDanger?: boolean;
  align?: 'center' | 'end';
}

/** 관리 칸의 아이콘 버튼 하나. 줄마다 같은 자리에 두어 버튼 위치가 어긋나지 않게 한다. */
function IconAction({ label, blockReason, onClick, children, isDanger, align }: IconActionProps) {
  const isBlocked = blockReason !== null;
  return (
    <Tooltip label={blockReason ?? label} isBlocked={isBlocked} align={align}>
      <button
        type="button"
        onClick={onClick}
        disabled={isBlocked}
        aria-label={isBlocked ? `${label}: ${blockReason}` : label}
        className={`${ACTION_BTN} ${isDanger ? 'enabled:hover:bg-red-50 enabled:hover:text-red-600' : ''}`}
      >
        {children}
      </button>
    </Tooltip>
  );
}

interface OperatorRosterTableProps {
  /** 팀 순서대로 묶은 운영진. 팀 안의 순서도 부르는 쪽이 정한다. */
  teamGroups: readonly { teamName: string; members: readonly AdminAccount[] }[];
  actions: AccountActions;
  /** 이름이나 권한 버튼을 누르면 그 사람의 권한 창을 연다. */
  onPermissions: (account: AdminAccount) => void;
  onResetPassword: (account: AdminAccount) => void;
  onDelete: (account: AdminAccount) => void;
}

/** 열 너비는 비율로 나눈다. 합계 100%. 관리 열은 오른쪽 끝이다. */
const COLUMNS: readonly { label: string; width: string }[] = [
  { label: '#', width: 'w-[5%]' },
  { label: '팀', width: 'w-[12%]' },
  { label: '구분', width: 'w-[12%]' },
  { label: '이름', width: 'w-[15%]' },
  { label: '기수', width: 'w-[8%]' },
  { label: '부문', width: 'w-[12%]' },
  { label: '아이디', width: 'w-[20%]' },
  { label: '관리', width: 'w-[16%]' },
];

/**
 * 구분 칸의 글자. 팀장을 두지 않는 팀(대표진·차기대표진)은 그 팀 이름, 다른 팀은 팀장·팀원이다.
 * 팀 이름·팀장은 진하게, 팀원은 옅게 쓴다(배지 없이 글자만).
 */
function seatOf(account: AdminAccount, hasLead: boolean): { label: string; isPrimary: boolean } {
  // 팀장을 두지 않는 팀(대표진·차기대표진)은 팀 이름을 그대로 쓴다.
  if (!hasLead) return { label: account.team_name, isPrimary: true };
  return account.is_leader
    ? { label: '팀장', isPrimary: true }
    : { label: '팀원', isPrimary: false };
}

/*
 * 출결 스터디 표(InternalCategoryAttendancePage의 스터디별 표)와 같은 모양이다:
 * 회색 머리 칸, 44px 줄, 세로 구분선, 묶음(팀)이 끝나는 줄 아래의 진한 가로선, 이름만 굵게.
 */
/** 팀이 끝나는 줄 아래 선. 출결 표에서 한 사람(멘멘·친바 두 줄)이 끝날 때 긋는 선과 같다. */
const GROUP_END = 'border-b border-b-slate-300';
/** 팀 열 오른쪽 선. 다른 세로선과 같은 색이다. 팀 칸이 여러 줄에 걸쳐 있어 줄마다 붙는 세로선(divide-x)이 닿지 않는 곳까지 긋는다. */
const DIVIDER_RIGHT = 'border-r border-r-slate-200';

/**
 * 운영진 계정: 모든 팀의 운영진을 한 표로 본다. 왼쪽 팀 칸이 소속 인원 수만큼 세로로 이어지고,
 * 팀 사이는 진한 선으로 나눈다. 구분 칸은 대표진·차기대표진이면 팀 이름, 다른 팀이면 팀장·팀원이다.
 * 이름이나 권한 버튼을 누르면 그 사람의 권한 창이 열리고, 관리 칸에서 비밀번호 재설정·계정 삭제를 한다.
 */
export function OperatorRosterTable({
  teamGroups,
  actions,
  onPermissions,
  onResetPassword,
  onDelete,
}: OperatorRosterTableProps) {
  const resize = useColumnResize({
    columnIds: COLUMNS.map((column) => column.label),
    storageKey: 'boaz_table_columns:operator-roster:v2',
  });
  if (teamGroups.length === 0) {
    return <EmptyState variant="first" title="등록된 운영진 계정이 없습니다." />;
  }

  // 번호는 팀이 바뀌어도 이어진다.
  const orderedIds = teamGroups.flatMap(({ members }) => members.map((m) => m.admin_id));

  return (
    <div className={TABLE_BOX}>
      {/* 표를 화면 높이에 맞추고 머리 줄은 위에 고정한다. */}
      <ScrollTableBox reservedPx={ACCOUNT_TABLE_RESERVED_PX.withFilter}>
        <table
          className="w-full min-w-[760px] table-fixed border-collapse text-sm"
          style={resize.tableStyle}
        >
          <colgroup>
            {COLUMNS.map((column) => (
              <col
                key={column.label}
                className={column.width}
                style={{ width: resize.widthOf(column.label) }}
              />
            ))}
          </colgroup>
          <thead className="select-none">
            <tr className="h-12 divide-x divide-slate-200 border-b border-slate-200">
              {COLUMNS.map((column) => (
                <ResizableTh
                  key={column.label}
                  resize={resize}
                  columnId={column.label}
                  label={column.label}
                  isFixedWidth={column.label === '#'}
                  className={`${TH_CLASS} ${column.label === '팀' ? DIVIDER_RIGHT : ''}`}
                />
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {teamGroups.map(({ teamName, members }, groupIndex) => {
              const isLastGroup = groupIndex === teamGroups.length - 1;
              const hasLead = !TEAMS_WITHOUT_LEAD.includes(teamName);
              return (
                <Fragment key={teamName}>
                  {members.map((account, index) => {
                    const isGroupEnd = !isLastGroup && index === members.length - 1;
                    const seat = seatOf(account, hasLead);
                    return (
                      <tr
                        key={account.admin_id}
                        className={`h-12 divide-x divide-slate-200 transition-colors hover:bg-slate-50/70 ${
                          isGroupEnd ? '[&>td]:border-b [&>td]:border-b-slate-300' : ''
                        }`}
                      >
                        <td className={`${TD_CLASS} tabular-nums`}>
                          {orderedIds.indexOf(account.admin_id) + 1}
                        </td>
                        {/* 팀 칸: 팀 이름이 소속 인원 수만큼 세로로 이어진다. */}
                        {index === 0 && (
                          <th
                            scope="rowgroup"
                            rowSpan={members.length}
                            className={`bg-white px-2 py-4 text-center align-middle text-sm font-semibold break-keep wrap-anywhere text-[#4b4d52] ${DIVIDER_RIGHT} ${
                              isLastGroup ? '' : GROUP_END
                            }`}
                          >
                            {teamName}
                          </th>
                        )}
                        <FadeTd className={`${TD_CLASS}`}>
                          <FadeOverflowText text={seat.label} />
                        </FadeTd>
                        <FadeTd className={`${TD_CLASS} font-semibold`}>
                          <button
                            type="button"
                            onClick={() => onPermissions(account)}
                            aria-label={`${account.display_name} 권한 보기`}
                            className="cursor-pointer text-sm font-semibold leading-normal text-slate-900 underline-offset-2 hover:underline"
                          >
                            {account.display_name}
                          </button>
                        </FadeTd>
                        <FadeTd className={`${TD_CLASS} tabular-nums`}>{account.term}기</FadeTd>
                        <FadeTd className={`${TD_CLASS}`}>
                          <FadeOverflowText
                            text={trackLabelOf(account.track, account.term) ?? '-'}
                          />
                        </FadeTd>
                        <FadeTd className={TD_CLASS}>
                          <span className={ID_CHIP}>{account.username}</span>
                        </FadeTd>
                        <FadeTd className={TD_CLASS}>
                          <div className="flex items-center justify-center gap-1">
                            <IconAction
                              label="권한"
                              blockReason={null}
                              onClick={() => onPermissions(account)}
                            >
                              <ShieldCheck size={14} aria-hidden="true" />
                            </IconAction>
                            <IconAction
                              label="비밀번호 재설정"
                              blockReason={actions.passwordResetBlockReason(account)}
                              onClick={() => onResetPassword(account)}
                            >
                              <KeyRound size={14} aria-hidden="true" />
                            </IconAction>
                            <IconAction
                              label="계정 삭제"
                              blockReason={actions.deleteBlockReason(account)}
                              onClick={() => onDelete(account)}
                              isDanger
                              align="end"
                            >
                              <TrashIcon size={14} aria-hidden="true" />
                            </IconAction>
                          </div>
                        </FadeTd>
                      </tr>
                    );
                  })}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </ScrollTableBox>
    </div>
  );
}
