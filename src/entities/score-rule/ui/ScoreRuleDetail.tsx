import { ColumnResizeHandle } from '@/shared/ui/table/ColumnResizeHandle';
import { useColumnResize } from '@/shared/ui/table/useColumnResize';
import type { ColumnResize } from '@/shared/ui/table/useColumnResize';

import {
  formatScore,
  ruleSectionsOf,
  scoreOf,
  RULE_COLUMNS,
  type RuleColumn,
  type RuleSection,
  type ScoreField,
} from '../model/ruleSections';
import type { ScoreRule } from '../model/types';
import { ScoreInput } from './ScoreInput';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';

/**
 * 열 너비(px). 표는 세 열 너비의 합까지만 넓어지고, 머리글과 칸 내용은 모두 열 가운데에 둔다.
 * 패널이 그보다 좁으면 열 비율을 지킨 채 함께 줄어들어 가로 스크롤이 생기지 않는다(긴 글자는 줄을 바꾼다).
 * 머리글 오른쪽 끝을 끌어 너비를 바꾼다(처음 그린 너비보다 좁게는 줄이지 못하고, 넓히면 가로로 넘긴다).
 */
const DEFAULT_COL_WIDTHS: Record<RuleColumn, number> = {
  item: 170,
  detail: 300,
  score: 200,
};

/**
 * 배점 칸 글자 색. 가점은 초록, 감점은 빨강, 0점은 회색, 처리 방식(글자)은 진한 회색이다.
 * 글씨는 규칙 생성 버튼과 같은 보통 굵기의 본문 글꼴로 쓴다(고정폭 글꼴·굵은 글씨를 쓰지 않는다).
 */
function scoreClassOf(score: number | string): string {
  if (typeof score === 'string') return 'text-[#4b4d52]';
  if (score > 0) return 'text-emerald-600';
  if (score < 0) return 'text-rose-600';
  return 'text-slate-500';
}

/** 규칙 생성 창에서 표의 배점·횟수 칸을 입력칸으로 바꿀 때 넘기는 값. */
export interface RuleScoreEditor {
  values: Record<ScoreField, number>;
  onChange: (field: ScoreField, value: number) => void;
}

interface ScoreRuleDetailProps {
  rule: ScoreRule;
  /** 모든 절이 함께 쓰는 열 너비. 넘기지 않으면 출결 규정 화면과 같은 저장 키로 따로 둔다. */
  columnResize?: ColumnResize;
}

/** 규칙 하나의 계산식과 절별 배점 표(읽기 전용). 출결 규정 화면과 반기 관리 점수 규칙 탭이 함께 쓴다. */
export function ScoreRuleDetail({ rule, columnResize }: ScoreRuleDetailProps) {
  const ownResize = useColumnResize({
    columnIds: RULE_COLUMNS.map((column) => column.key),
    storageKey: 'boaz_table_columns:score-rules',
  });
  const resize = columnResize ?? ownResize;
  return (
    <>
      {/* 최종 활동점수 계산식(문서 「활동점수 계산 기준」) */}
      {/* 기본점수는 '+10점'처럼 부호를 붙이면 더하기 기호와 겹쳐 읽히므로 부호 없이 '기본점수 10점'으로 쓴다.
          항목과 기호 사이를 띄워 식이 붙어 보이지 않게 한다. */}
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
        <span className="text-slate-900">최종 활동점수</span>
        <span>=</span>
        <span>기본점수 {scoreOf(rule, 'baseScore')}점</span>
        <span>+</span>
        <span>가점 합계</span>
        <span>−</span>
        <span>감점 합계</span>
      </p>

      {/* 「관리자 시스템 관련 현행 운영 방식」 문서의 절 순서대로 표를 둔다 */}
      {ruleSectionsOf(rule).map((section) => (
        <RuleSectionTable key={section.title} section={section} columnResize={resize} />
      ))}
    </>
  );
}

interface RuleSectionTableProps {
  section: RuleSection;
  /** 넘기면 배점(과 횟수) 칸이 입력칸이 된다. 표 모양은 보기와 같다. */
  editor?: RuleScoreEditor;
  /** 모든 절이 함께 쓰는 열 너비(useColumnResize). */
  columnResize: ColumnResize;
}

/** 규칙 한 절: 제목 · 기준 설명 · 항목/조건/점수 표 · 덧붙임. 열 너비는 모든 절이 함께 쓴다. */
export function RuleSectionTable({ section, editor, columnResize }: RuleSectionTableProps) {
  const widthOf = (key: RuleColumn) => columnResize.widthOf(key) ?? DEFAULT_COL_WIDTHS[key];
  const totalWidth = RULE_COLUMNS.reduce((sum, column) => sum + widthOf(column.key), 0);
  // 끌기 전에는 열 비율을 지켜 패널 폭에 맞춰 줄고, 끈 뒤에는 px 너비로 고정해 넘치면 가로로 넘긴다.
  const isResized = columnResize.tableStyle !== undefined;
  return (
    <section className="space-y-2">
      <div className="flex items-baseline gap-2">
        <h4 className="text-sm font-normal text-slate-900">{section.title}</h4>
        {section.scope && <span className="text-xs text-slate-500">{section.scope}</span>}
      </div>
      {/* 표와 기준 설명을 나란히 둔다. 패널이 좁으면 설명이 표 아래로 내려간다. */}
      <div className="flex flex-wrap items-start gap-x-5 gap-y-3">
        <div
          className="border border-slate-200/90 rounded-md overflow-hidden bg-white"
          style={{ width: totalWidth, maxWidth: '100%' }}
        >
          <ScrollTableBox>
            <table
              className="w-full table-fixed text-sm text-center border-collapse"
              style={columnResize.tableStyle}
            >
              <colgroup>
                {RULE_COLUMNS.map((column) => (
                  <col
                    key={column.key}
                    style={{
                      width: isResized
                        ? widthOf(column.key)
                        : `${(widthOf(column.key) / totalWidth) * 100}%`,
                    }}
                  />
                ))}
              </colgroup>
              <thead className="bg-slate-100 border-b border-slate-200 text-[#4b4d52] font-semibold">
                <tr className="divide-x divide-slate-200">
                  {RULE_COLUMNS.map((column) => (
                    <th
                      key={column.key}
                      data-column-id={column.key}
                      className="relative bg-slate-100 px-3 py-4 text-center text-sm font-semibold text-[#4b4d52]"
                    >
                      {column.label}
                      <ColumnResizeHandle {...columnResize.handleProps(column.key, column.label)} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {section.rows.map((row) => {
                  const editableCount =
                    editor && row.itemCount && row.itemCount.offset === 0 ? row.itemCount : null;
                  const editableField = editor && row.field ? row.field : null;
                  return (
                    <tr
                      key={`${row.item}-${row.condition}`}
                      className="divide-x divide-slate-200 hover:bg-slate-50/40"
                    >
                      <td
                        className={`px-3 text-center text-sm text-[#4b4d52] ${editableCount ? 'py-1.5' : 'py-4'}`}
                      >
                        {editableCount ? (
                          // 항목 이름 안의 횟수(예: 결석 1~N회)도 고칠 수 있다.
                          <span className="inline-flex flex-wrap items-center justify-center gap-1.5">
                            {editableCount.before.trim()}
                            <ScoreInput
                              value={editor!.values[editableCount.field]}
                              onChange={(value) => editor!.onChange(editableCount.field, value)}
                              ariaLabel={`${row.item} 횟수`}
                              unit={editableCount.after}
                              min={0}
                              isSigned={false}
                            />
                          </span>
                        ) : (
                          row.item
                        )}
                      </td>
                      <td className="px-3 py-4 text-center text-sm text-[#4b4d52]">
                        {row.condition || '-'}
                      </td>
                      <td
                        className={`px-3 text-center text-sm ${editableField ? 'py-1.5' : `py-4 ${scoreClassOf(row.score)}`}`}
                      >
                        {editableField ? (
                          <ScoreInput
                            value={editor!.values[editableField]}
                            onChange={(value) => editor!.onChange(editableField, value)}
                            ariaLabel={`${row.item} 배점`}
                          />
                        ) : typeof row.score === 'number' ? (
                          formatScore(row.score)
                        ) : (
                          row.score
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ScrollTableBox>
        </div>
        {section.notes && (
          <ul className="min-w-[220px] flex-1 list-disc space-y-1 pl-4 pt-1 text-xs leading-relaxed text-slate-500">
            {section.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        )}
      </div>
      {section.footnotes && (
        <ul className="space-y-0.5 text-xs text-slate-500">
          {section.footnotes.map((note) => (
            <li key={note}>· {note}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
