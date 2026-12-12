/** 초기화를 기다리되 제한 시간(기본 10초)이 지나면 실패로 처리한다. 초기화 작업 자체는 취소하지 않는다. */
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
