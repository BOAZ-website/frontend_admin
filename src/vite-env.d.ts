interface ImportMetaEnv {
  /** 백엔드 API 서버 주소. 없으면 개발 모드는 임시 API, 운영 빌드는 요청 불가 */
  readonly VITE_API_BASE_URL?: string;
}
