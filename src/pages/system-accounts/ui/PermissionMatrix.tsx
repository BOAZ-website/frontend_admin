import { Fragment } from 'react';

import { isInBaseOf } from '@/entities/admin-account/model/catalog';
import type { PermissionCatalog } from '@/entities/admin-account/model/types';
import { EmptyState } from '@/shared/ui/empty/EmptyState';
import { Tooltip } from '@/shared/ui/Tooltip';
import { O_MARK } from '@/shared/ui/systemStyles';
import { TABLE_BOX, TH_CLASS } from '@/shared/ui/table/tableStyles';
import { ResizableTh } from '@/shared/ui/table/ResizableTh';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';
import { useColumnResize } from '@/shared/ui/table/useColumnResize';
import { ACCOUNT_TABLE_RESERVED_PX } from './accountTableLayout';

import { PermissionLabel } from './PermissionLabel';

/**
 * 영역 열과 권한 이름 열의 너비 비율(%). 나머지 폭은 기본 권한 세트 열이 머리 글자 길이에 비례해 나눠 갖는다.
 * 예: "서비스운영팀장"(7자)은 "대표진"(3자)보다 넓다. 짧은 이름도 MIN_LABEL_WEIGHT 글자만큼은 받는다.
 */
const AREA_COLUMN_PERCENT = 10;
const PERMISSION_COLUMN_PERCENT = 28;
const MIN_LABEL_WEIGHT = 4;

/**
 * 권한 매트릭스(읽기 전용): 권한 41개 × 기본 권한 세트 7개. 칸의 O는 그 자리의 기본 권한에 들어 있다는 뜻이고, 없으면 칸을 비워 둔다.
 * 맡은 그룹에서 자동으로 붙는 권한은 그룹리더 열에 '자동'으로 보인다. 계정마다 더하고 뺀 권한은 사람을 골라서 본다.
 */
export function PermissionMatrix({ catalog }: { catalog: PermissionCatalog }) {
  const columnCount = catalog.baseSets.length + 2;
  const labelWeights = catalog.baseSets.map((column) =>
    Math.max(column.label.length, MIN_LABEL_WEIGHT),
  );
  const totalWeight = labelWeights.reduce((sum, weight) => sum + weight, 0) || 1;
  const baseSetPercent = (index: number) =>
    ((100 - AREA_COLUMN_PERCENT - PERMISSION_COLUMN_PERCENT) * labelWeights[index]) / totalWeight;
  const resize = useColumnResize({
    columnIds: ['area', 'permission', ...catalog.baseSets.map((column) => column.key)],
    storageKey: 'boaz_table_columns:permission-matrix',
  });

  return (
    <div>
      <div className={TABLE_BOX}>
        {/* 표를 화면 높이에 맞추고 머리 줄은 위에 고정한다. */}
        <ScrollTableBox reservedPx={ACCOUNT_TABLE_RESERVED_PX.plain}>
          <table
            className="w-full min-w-[1040px] table-fixed border-collapse text-sm"
            style={resize.tableStyle}
          >
            {/* 너비는 비율로 나눈다. 권한 이름 열만 남는 폭을 다 차지하지 않도록, 남는 폭을 기본 권한 세트 열에 고르게 준다. */}
            <colgroup>
              <col style={{ width: resize.widthOf('area') ?? `${AREA_COLUMN_PERCENT}%` }} />
              <col
                style={{ width: resize.widthOf('permission') ?? `${PERMISSION_COLUMN_PERCENT}%` }}
              />
              {catalog.baseSets.map((column, index) => (
                <col
                  key={column.key}
                  style={{ width: resize.widthOf(column.key) ?? `${baseSetPercent(index)}%` }}
                />
              ))}
            </colgroup>
            <thead className="bg-white select-none">
              <tr className="h-12 divide-x divide-slate-200 border-b border-slate-200">
                <ResizableTh resize={resize} columnId="area" label="영역" className={TH_CLASS} />
                <ResizableTh
                  resize={resize}
                  columnId="permission"
                  label="권한"
                  className={TH_CLASS}
                />
                {catalog.baseSets.map((column) => (
                  <ResizableTh
                    key={column.key}
                    resize={resize}
                    columnId={column.key}
                    label={column.label}
                    className={TH_CLASS}
                  >
                    <Tooltip label={column.keyLabel}>
                      <span className="cursor-help">{column.label}</span>
                    </Tooltip>
                  </ResizableTh>
                ))}
              </tr>
            </thead>
            <tbody>
              {catalog.groups.map((group) => (
                <Fragment key={group.title}>
                  {group.permissions.map((permission, index) => (
                    <tr
                      key={permission.key}
                      className={`h-12 divide-x divide-slate-200 transition-colors hover:bg-slate-50/70 ${
                        index === 0
                          ? 'border-t border-slate-200 first:border-t-0'
                          : 'border-t border-slate-200'
                      }`}
                    >
                      {index === 0 && (
                        <th
                          scope="rowgroup"
                          rowSpan={group.permissions.length}
                          className="bg-slate-50/80 px-2 py-4 text-center align-middle text-sm font-semibold text-[#4b4d52]"
                        >
                          {group.title}
                        </th>
                      )}
                      <td className="px-3 py-4 text-sm text-[#4b4d52]">
                        <PermissionLabel permission={permission} />
                      </td>
                      {catalog.baseSets.map((column) => {
                        const isAuto = Boolean(permission.ownGroup) && column.key === 'groupLeader';
                        const isIn =
                          !permission.ownGroup && isInBaseOf(catalog, permission, column.key);
                        return (
                          <td
                            key={column.key}
                            className={`py-4 text-center text-sm ${
                              isIn ? 'font-semibold text-[#4b4d52]' : 'font-normal text-[#4b4d52]'
                            }`}
                            aria-label={isIn ? '기본 권한' : isAuto ? '맡은 그룹에서 자동' : '없음'}
                          >
                            {isIn ? (
                              <span aria-hidden="true" className={O_MARK}>
                                O
                              </span>
                            ) : isAuto ? (
                              '자동'
                            ) : null}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </Fragment>
              ))}
              {catalog.groups.length === 0 && (
                <tr>
                  <td colSpan={columnCount}>
                    <EmptyState variant="table" title="등록된 권한 정보가 없습니다." />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </ScrollTableBox>
      </div>
    </div>
  );
}
