/** backend#291에서 합의한 부문별 파일 응답. 실제 배포 전까지 예상 계약이다. */
export interface ApplicationExportFile {
  track: 'ANALYSIS' | 'VISUALIZATION' | 'ENGINEERING';
  key: string;
  url: string;
  expires_at: string;
}

export interface ApplicationExportResponse {
  status: number;
  /** 기존 서버는 null, #291 이후 서버는 세 부문의 파일 목록을 반환한다. */
  data: ApplicationExportFile[] | null;
}

export type ExportTrack = ApplicationExportFile['track'];
