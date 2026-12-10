/** 초기화가 끝나지 않아도 화면을 그릴 수 있도록 대기 시간을 제한한다. */
export async function waitForStartup(
  prepare: () => Promise<void>,
  timeoutMs = 10_000,
): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      prepare(),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error('임시 API 초기화 대기 시간을 초과했습니다.')),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
