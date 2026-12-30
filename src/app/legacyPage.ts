/** 이름이 바뀌거나 나뉜 화면. 예전 주소(북마크)와 저장해 둔 마지막 화면을 지금 화면으로 잇는다. */
const LEGACY_PAGES: Readonly<Record<string, string>> = {
  // 권한 설정 화면은 권한 관리 화면의 권한 편집 창으로 합쳤다.
  'system-permissions': 'system-accounts',
  // 아카이빙 화면은 프로젝트·기술블로그·활동사진 메뉴로 나눴다. 프로젝트로 연다.
  'content-archive': 'content-archive-project',
  // 부문 구분 없던 서류 평가 화면은 부문별 메뉴로 나눴다. 첫 부문(분석)으로 연다.
  'evaluation-group': 'evaluation-analysis',
  'evaluation-my': 'evaluation-analysis',
  'evaluation-evals': 'evaluation-analysis',
};

/** 주소의 화면 이름만 지금 이름으로 바꾼다. '/' 뒤의 화면 안 위치(고른 계정 등)는 그대로 둔다. */
export function currentHash(hash: string): string {
  const [page, ...rest] = hash.replace(/^#/, '').split('/');
  return [Object.hasOwn(LEGACY_PAGES, page) ? LEGACY_PAGES[page] : page, ...rest].join('/');
}
