/** 팀장 제출(ATT-69·71)의 첨부 파일 기준. 서버 한도와 같다. */
import { BYTES_PER_MB } from '@/shared/lib/file';

const MAX_FILE_MB = 5;
const MAX_TOTAL_MB = 6;
/** 서버의 요청 크기 한도는 JSON과 multipart 구분자까지 세므로 파일 합계에서 그만큼 비워 둔다. */
const REQUEST_OVERHEAD_BYTES = 64 * 1024;

export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const sizeError = (kind: '사진은' | 'PDF는', size: number): string | null =>
  size > MAX_FILE_MB * BYTES_PER_MB ? `${kind} ${MAX_FILE_MB}MB 이하만 첨부할 수 있습니다.` : null;

/** 첨부할 수 없는 사진이면 안내 문구, 첨부할 수 있으면 null. */
export const photoFileError = ({ type, size }: Pick<File, 'type' | 'size'>): string | null =>
  PHOTO_TYPES.includes(type) ? sizeError('사진은', size) : '사진 파일만 첨부할 수 있습니다.';

/** PDF 크기 안내. 내용이 PDF인지는 hasPdfSignature로 따로 본다. */
export const pdfSizeError = ({ size }: Pick<File, 'size'>): string | null =>
  sizeError('PDF는', size);

/** 한 번에 내는 파일의 합계가 한도를 넘으면 안내 문구. 이미 낸 파일은 다시 보내지 않으므로 세지 않는다. */
export const totalSizeError = (
  files: readonly (Pick<File, 'size'> | undefined)[],
): string | null =>
  files.reduce((sum, file) => sum + (file?.size ?? 0), 0) >
  MAX_TOTAL_MB * BYTES_PER_MB - REQUEST_OVERHEAD_BYTES
    ? `사진과 PDF는 합해서 ${MAX_TOTAL_MB}MB까지 제출할 수 있습니다.`
    : null;
