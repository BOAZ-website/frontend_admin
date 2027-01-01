/** 개발 서버의 `/api` 프록시 대상(DEV_API_PROXY_TARGET)을 검사한다. */

const ALLOWED_HOSTS = ['dev.bigdataboaz.com', 'localhost', '127.0.0.1'];

/**
 * 값이 없으면 undefined, 허용한 대상이면 origin을 돌려주고 그 밖에는 던진다.
 * 프록시는 Origin 헤더를 지워 백엔드 CORS 검사를 거치지 않으므로, 운영 서버로는 연결하지 않는다.
 */
export function resolveDevApiProxyTarget(value: string | undefined): string | undefined {
  if (!value?.trim()) return undefined;
  const reject = (reason: string): never => {
    throw new Error(`DEV_API_PROXY_TARGET을 사용할 수 없습니다. ${reason}`);
  };
  const url =
    URL.parse(value.trim()) ?? reject('URL 형식이 아닙니다. 예: https://dev.bigdataboaz.com');
  if (url.protocol !== 'https:' && url.protocol !== 'http:')
    reject('http 또는 https 주소만 됩니다.');
  if (!ALLOWED_HOSTS.includes(url.hostname))
    reject(
      `허용하지 않은 호스트입니다(${url.hostname}). ${ALLOWED_HOSTS.join(', ')}만 연결할 수 있고 운영 서버에는 연결할 수 없습니다.`,
    );
  if (url.hostname === 'dev.bigdataboaz.com' && url.protocol !== 'https:')
    reject('dev.bigdataboaz.com은 https만 됩니다.');
  return url.origin;
}
