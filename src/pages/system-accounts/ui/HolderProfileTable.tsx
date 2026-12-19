import type { ReactNode } from 'react';

import type { AccountHolder } from '@/entities/admin-account/model/types';
import { FadeOverflowText } from '@/shared/ui/FadeOverflowText';
import { FadeTd } from '@/shared/ui/table/FadeTd';
import { TABLE_BOX, TD_CLASS, TH_CLASS } from '@/shared/ui/table/tableStyles';
import { ResizableTh } from '@/shared/ui/table/ResizableTh';
import { useColumnResize } from '@/shared/ui/table/useColumnResize';
import { trackLabelOf } from '@/entities/track/model/track';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';

/** 값이 없을 때 표시. */
const EMPTY = '-';

/** 열 너비는 비율로 나눈다. 그룹 이름이 긴 ADV·스터디 권한 열을 넓게 둔다. 합계 100%. */
const COLUMNS: readonly { label: string; width: string }[] = [
  { label: '기수', width: 'w-[10%]' },
  { label: '부문', width: 'w-[10%]' },
  { label: '소속 운영진', width: 'w-[32%]' },
  { label: 'ADV 권한', width: 'w-[24%]' },
  { label: '스터디 권한', width: 'w-[24%]' },
];

/*
 * 출결 스터디 표·운영진 계정 표와 같은 모양이다: 위쪽 회색 머리 칸, 머리 칸·줄 모두 44px(아래 운영 권한 표와 같은 높이), 세로 구분선, 가운데 정렬.
 */

/**
 * 고른 사람의 인적 사항 표: 기수, 부문, 소속 운영진(팀), ADV 권한(팀장인 ADV 팀), 스터디 권한(스터디장인 스터디).
 * 표는 한 줄이고, ADV 팀이나 스터디가 여러 개면 그 칸 안에서만 줄을 나눈다. 두 열은 서로 줄을 나눠 갖지 않아서,
 * 스터디가 두 개여도 ADV 칸은 한 칸 그대로다(가운데에 놓인다). 값이 없으면 "-"를 보인다. ADV·스터디 권한은 출결 입력 권한(맡은 그룹에서 자동)이 생기는 근거이며,
 * 출결의 그룹 계정 관리에서 바꾼다.
 */
interface HolderProfileTableProps {
  holder: AccountHolder;
  /** 소속 운영진 칸에 팀 이름 대신 넣을 내용(팀·팀장 드롭다운). 없으면 팀 이름만 보인다. */
  operatorCell?: ReactNode;
}

export function HolderProfileTable({ holder, operatorCell }: HolderProfileTableProps) {
  const groupNamesOf = (groupType: 'ADV' | 'STUDY') =>
    holder.leaderGroups.filter((group) => group.groupType === groupType).map((group) => group.name);
  const advNames = groupNamesOf('ADV');
  const studyNames = groupNamesOf('STUDY');
  const plainCells = [
    holder.term ? `${holder.term}기` : EMPTY,
    trackLabelOf(holder.track, holder.term) ?? EMPTY,
    ...(operatorCell ? [] : [holder.adminAccount?.team_name ?? EMPTY]),
  ];
  const resize = useColumnResize({
    columnIds: COLUMNS.map((column) => column.label),
    storageKey: 'boaz_table_columns:holder-profile',
  });

  return (
    <div className={TABLE_BOX}>
      <ScrollTableBox>
        <table
          className="w-full min-w-[620px] table-fixed border-collapse text-sm"
          style={resize.tableStyle}
          aria-label="인적 사항"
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
                  scope="col"
                  resize={resize}
                  columnId={column.label}
                  label={column.label}
                  className={TH_CLASS}
                />
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className="h-12 divide-x divide-slate-200">
              {plainCells.map((value, cellIndex) => (
                <FadeTd key={COLUMNS[cellIndex].label} className={`${TD_CLASS}`}>
                  <FadeOverflowText text={value} />
                </FadeTd>
              ))}
              {operatorCell && <td className="px-2 py-4 text-sm text-[#4b4d52]">{operatorCell}</td>}
              <GroupCell names={advNames} />
              <GroupCell names={studyNames} />
            </tr>
          </tbody>
        </table>
      </ScrollTableBox>
    </div>
  );
}

/**
 * ADV·스터디 권한 칸. 그룹이 여러 개면 이 칸 안에서만 44px 줄로 나누고(옅은 가로선), 다른 칸과 줄을 나눠 갖지 않는다.
 * 그룹이 하나뿐이거나 없으면("-") 칸 높이의 가운데에 놓인다.
 */
function GroupCell({ names }: { names: readonly string[] }) {
  if (names.length === 0) {
    return <FadeTd className={TD_CLASS}>{EMPTY}</FadeTd>;
  }
  return (
    <td className="p-0 align-middle text-sm text-[#4b4d52]">
      <ul className="divide-y divide-slate-200">
        {names.map((name, index) => (
          <li
            key={`${name}-${index}`}
            className="flex h-12 items-center justify-center px-3 text-center"
          >
            {name}
          </li>
        ))}
      </ul>
    </td>
  );
}
