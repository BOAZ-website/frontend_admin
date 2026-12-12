/**
 * 오류 경계가 알림창에 쓸 문구를 만든다. 오류 이름(`TypeError` 등)만 보이고 오류 메시지는 넣지 않는다(R10-13).
 * 메시지에는 회원 정보 같은 내용이 섞일 수 있다.
 * 되풀이되어 자동 새로고침을 멈춘 경우(`isRepeated`)는 안내 문구가 다르다.
 */
export function boundaryAlertText(error: unknown, isRepeated: boolean): string {
  const name = error instanceof Error ? error.name : 'Error';
  const guide = isRepeated
    ? '화면을 열 수 없습니다.\n같은 오류가 되풀이되어 자동 새로고침을 멈췄습니다.\n잠시 뒤 새로고침하고, 문제가 계속되면 서비스운영팀에 문의해 주세요.'
    : '오류가 발생했습니다.\n문제가 계속되면 서비스운영팀에 문의해 주세요.';
  return `${guide}\n\n오류: ${name}`;
}
