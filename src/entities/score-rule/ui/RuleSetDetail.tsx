import { useId } from 'react';
import type { RequiredRuleKeys, RulePoints } from '../model/ruleSet';
import { ruleSetSectionsOf, type RuleSetSection } from '../model/ruleSetPresentation';
import { ScrollTableBox } from '@/shared/ui/table/ScrollTableBox';

export interface RuleSetEditor {
  values: Record<string, string>;
  onChange: (id: string, value: string) => void;
  disabled?: boolean;
}
interface Props {
  rules: readonly RulePoints[];
  required?: readonly RequiredRuleKeys[];
  editor?: RuleSetEditor;
}
const format = (value: number) => `${value > 0 ? '+' : ''}${value}점`;

export function RuleSetDetail({ rules, required, editor }: Props) {
  return (
    <>
      {ruleSetSectionsOf(rules, required).map((section) => (
        <RuleTable key={section.id} section={section} editor={editor} />
      ))}
    </>
  );
}

function RuleTable({ section, editor }: { section: RuleSetSection; editor?: RuleSetEditor }) {
  const headingId = useId();
  const columns = section.conference
    ? ['항목', '조건', '1차 점수', '2차 점수']
    : ['항목', '조건', '점수'];
  return (
    <section className="space-y-2" aria-labelledby={headingId}>
      <h4 id={headingId} className="text-sm font-normal text-slate-900">
        {section.title}
      </h4>
      <div className="max-w-full overflow-hidden rounded-md border border-slate-200/90 bg-white">
        <ScrollTableBox>
          <table
            className="w-full min-w-[560px] table-fixed border-collapse text-center text-sm"
            aria-labelledby={headingId}
          >
            <colgroup>
              <col className="w-[24%]" />
              <col className={section.conference ? 'w-[36%]' : 'w-[46%]'} />
              {section.conference ? (
                <>
                  <col className="w-[20%]" />
                  <col className="w-[20%]" />
                </>
              ) : (
                <col className="w-[30%]" />
              )}
            </colgroup>
            <thead className="border-b border-slate-200 bg-slate-100 text-[#4b4d52]">
              <tr className="divide-x divide-slate-200">
                {columns.map((col) => (
                  <th key={col} scope="col" className="px-3 py-4 font-semibold">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {section.rows.map((row) => (
                <tr key={row.id} className="divide-x divide-slate-200 hover:bg-slate-50/40">
                  <th scope="row" className="px-3 py-4 font-normal text-[#4b4d52]">
                    {row.label}
                  </th>
                  <td className="px-3 py-4 text-[#4b4d52]">{row.condition}</td>
                  {(section.conference ? ['1차', '2차'] : ['']).map((check) => (
                    <td key={check} className="px-2 py-3">
                      {editor && !row.fixed ? (
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.01"
                          min="-999.99"
                          max="999.99"
                          required
                          aria-label={`${section.title} ${row.label} ${check} 점수`}
                          value={editor.values[row.id] ?? ''}
                          disabled={editor.disabled}
                          onChange={(e) => editor.onChange(row.id, e.target.value)}
                          className="h-8 w-full max-w-28 rounded-sm border border-slate-500 bg-white px-2 text-center text-sm text-slate-900 disabled:opacity-50"
                        />
                      ) : (
                        <span
                          className={
                            row.value === null
                              ? 'text-slate-500'
                              : row.value > 0
                                ? 'text-emerald-700'
                                : row.value < 0
                                  ? 'text-rose-700'
                                  : 'text-slate-500'
                          }
                        >
                          {row.value === null ? '미등록' : format(row.value)}
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollTableBox>
      </div>
    </section>
  );
}
