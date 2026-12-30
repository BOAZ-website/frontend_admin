import { resolveImageUrl, toImagePath } from './imagePath';

/** 첨부 PDF 최대 크기(20MB). */
export const MAX_PDF_SIZE_BYTES = 20 * 1024 * 1024;
export const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024;

const BYTES_PER_KB = 1024;
const BYTES_PER_MB = 1024 * 1024;

/** 파일 크기를 화면에 보이는 문자열로 바꾼다(1MB 초과는 MB, 그 외는 KB). */
export function formatFileSize(bytes: number): string {
  return bytes > BYTES_PER_MB
    ? `${(bytes / BYTES_PER_MB).toFixed(1)} MB`
    : `${Math.round(bytes / BYTES_PER_KB)} KB`;
}

const PDF_HEADER = [37, 80, 68, 70, 45]; // %PDF-

async function hasPdfHeader(blob: Blob): Promise<boolean> {
  const header = new Uint8Array(await blob.slice(0, PDF_HEADER.length).arrayBuffer());
  return PDF_HEADER.every((byte, index) => header[index] === byte);
}

/** 확장자와 MIME, 파일 헤더가 모두 PDF인 경우에만 미리보기를 허용한다. */
export async function hasPdfSignature(file: File): Promise<boolean> {
  if (file.type !== 'application/pdf' || !file.name.toLowerCase().endsWith('.pdf')) return false;
  return hasPdfHeader(file);
}

/**
 * 같은 출처의 주소나 data: 주소에서 파일을 읽어, 내용이 PDF일 때만 형식을 application/pdf로 고정해 돌려준다.
 * 원래 주소의 형식을 믿지 않으므로, 이 결과로 만든 blob 주소는 HTML이나 SVG 문서로 열리지 않는다.
 */
export async function readPdf(url: string, pageUrl: string): Promise<Blob> {
  const target = new URL(url, pageUrl);
  if (target.protocol !== 'data:' && target.origin !== new URL(pageUrl).origin) {
    throw new Error('허용되지 않은 PDF 주소입니다.');
  }
  const response = await fetch(target, { mode: 'same-origin' });
  const blob = await response.blob();
  if (!response.ok || !(await hasPdfHeader(blob))) throw new Error('PDF 파일이 아닙니다.');
  return new Blob([blob], { type: 'application/pdf' });
}

/** blob URL 대신 임시 로컬 DB에 보관할 수 있는 문자열로 파일을 읽는다. */
function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('파일을 읽지 못했습니다.'));
    reader.readAsDataURL(blob);
  });
}

/** 임시 업로드 계층. 서버 저장소가 연결되면 이 함수가 영속 경로와 공개 URL을 반환한다. */
export async function uploadFile(blob: Blob): Promise<{ path: string; url: string }> {
  const url = await readBlobAsDataUrl(blob);
  return { path: url, url };
}

/** DB에 저장된 파일 경로를 화면에서 열 수 있는 주소로 바꾼다(업로드한 blob 주소는 그대로 둔다). */
export function resolveFileUrl(path: string): string {
  return resolveImageUrl({ path });
}

/** resolveFileUrl의 반대. 화면 주소를 DB에 저장할 경로로 되돌린다. */
export function toFilePath(url: string): string {
  return toImagePath(url);
}
