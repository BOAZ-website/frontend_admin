/** 개발용 예시를 운영 합격자 명단으로 오인하지 않도록 운영 다운로드를 막는다. */
export const CSV_DOWNLOAD_UNAVAILABLE = '실제 지원서 CSV 다운로드가 아직 연결되지 않았습니다.';

export function canDownloadSampleCsv(isDevelopment: boolean): boolean {
  return isDevelopment;
}
