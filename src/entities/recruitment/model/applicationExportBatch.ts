import type {
  ApplicationExportFile,
  ApplicationExportResponse,
  ExportTrack,
} from './applicationExport';

const TRACKS: readonly ExportTrack[] = ['ANALYSIS', 'VISUALIZATION', 'ENGINEERING'];

/** 기수별 생성 요청을 공유한다. 실패·기존 서버 응답·만료 시에도 자동 재생성하지 않는다. */
export function createApplicationExportBatch(
  request: (term: number) => Promise<ApplicationExportResponse>,
) {
  const batches = new Map<number, Promise<ApplicationExportResponse>>();
  return {
    prepare(term: number): Promise<ApplicationExportResponse> {
      const current = batches.get(term);
      if (current) return current;
      const pending = request(term);
      batches.set(term, pending);
      return pending;
    },
    /** 사용자가 다시 생성을 명시했을 때만 이전 요청을 비운다. */
    reset(term: number): void {
      batches.delete(term);
    },
  };
}

/** 잘못된 응답이나 지난 링크를 파일 다운로드로 처리하지 않는다. */
export function validateApplicationExportFiles(
  response: ApplicationExportResponse,
  now = Date.now(),
): ApplicationExportFile[] | null {
  if (response.status !== 200) throw new Error('CSV 생성 응답이 올바르지 않습니다.');
  if (response.data === null) return null;
  if (!Array.isArray(response.data) || response.data.length !== TRACKS.length) {
    throw new Error('세 부문의 CSV 다운로드 정보가 필요합니다.');
  }
  const files = response.data;
  if (!TRACKS.every((track) => files.filter((file) => file.track === track).length === 1)) {
    throw new Error('CSV 부문 정보가 올바르지 않습니다.');
  }
  for (const file of files) {
    let url: URL;
    try {
      url = new URL(file.url);
    } catch {
      throw new Error('CSV 다운로드 주소가 올바르지 않습니다.');
    }
    if (url.protocol !== 'https:' || url.username || url.password || !file.key?.endsWith('.csv')) {
      throw new Error('CSV 다운로드 정보가 올바르지 않습니다.');
    }
    // #291은 만료 일시 문자열을 반환한다. 시간대가 없으면 서버 한국 시각으로 해석한다.
    const expiry = /(?:Z|[+-]\d{2}:\d{2})$/i.test(file.expires_at)
      ? file.expires_at
      : `${file.expires_at}+09:00`;
    if (!Number.isFinite(Date.parse(expiry)) || Date.parse(expiry) <= now) {
      throw new Error('CSV 다운로드 주소가 만료되었습니다. 파일을 다시 생성해 주세요.');
    }
  }
  return files;
}
