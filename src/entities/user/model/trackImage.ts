import trackAnalysis from '@/shared/assets/tracks/track-analysis.png';
import trackEngineering from '@/shared/assets/tracks/track-engineering.png';
import trackVisualization from '@/shared/assets/tracks/track-visualization.png';
import { toTrackCode, type Track } from '@/entities/track/model/track';

/** 부문 캐릭터 이미지. 반기 관리 달력, 내 계정 창, 서류 평가 지표·제목, 후기 카드가 함께 쓴다. */
export const TRACK_IMAGE: Record<Track, string> = {
  ANALYSIS: trackAnalysis,
  VISUALIZATION: trackVisualization,
  ENGINEERING: trackEngineering,
};

/** 부문 코드(ENGINEERING 등)나 이름으로 캐릭터 이미지를 찾는다. 세 부문이 아니면(전부문·빈 값 등) null. */
export const trackImageOf = (track: string | null | undefined): string | null => {
  const code = toTrackCode(track);
  return code ? TRACK_IMAGE[code] : null;
};
