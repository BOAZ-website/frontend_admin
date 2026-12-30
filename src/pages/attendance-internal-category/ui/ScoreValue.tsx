/** 점수 한 칸. 점수를 읽지 못했으면(null) 0점으로 보이지 않게 `-`를 적는다. */
export function ScoreValue({ score = 0, unit = '' }: { score?: number | null; unit?: '점' | '' }) {
  if (score === null) return <span className="font-normal text-slate-500">-</span>;
  return (
    <span
      className={`text-sm font-semibold font-mono whitespace-nowrap ${
        score === 0
          ? 'text-slate-500 font-normal'
          : score < 0
            ? 'text-rose-600'
            : 'text-emerald-700'
      }`}
    >
      {unit && score > 0 && '+'}
      {score}
      {unit}
    </span>
  );
}
