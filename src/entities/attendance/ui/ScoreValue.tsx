import { scoreText, type ScoreUnit } from '@/entities/attendance/model/scoreText';

interface ScoreValueProps {
  score?: number | null;
  unit?: ScoreUnit;
}

/** 점수 한 칸. 0점과 읽지 못한 점수(null, `-`)는 흐린 보통 굵기로 적는다. */
export function ScoreValue({ score = 0, unit = '' }: ScoreValueProps) {
  const toneClass = !score
    ? 'font-normal text-slate-500'
    : `font-semibold ${score < 0 ? 'text-rose-600' : 'text-slate-700'}`;
  return (
    <span className={`text-sm font-mono whitespace-nowrap ${toneClass}`}>
      {scoreText(score, unit)}
    </span>
  );
}
