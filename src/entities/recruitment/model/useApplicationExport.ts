import { useRef, useState } from 'react';
import { saveAs } from 'file-saver';

import { requestApplicationExport } from '../api/applicationExportApi';
import {
  createApplicationExportBatch,
  validateApplicationExportFiles,
} from './applicationExportBatch';
import type { ApplicationExportFile, ExportTrack } from './applicationExport';

/** 서버 생성은 세 부문 버튼이 공유하고, 파일 받기 실패로 생성 요청을 반복하지 않는다. */
export function useApplicationExport() {
  const batch = useRef(createApplicationExportBatch(requestApplicationExport));
  const [busy, setBusy] = useState(false);
  const [prepared, setPrepared] = useState<{
    term: number;
    files: ApplicationExportFile[] | null;
  } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const inProgress = useRef(false);

  async function download(term: number, track: ExportTrack): Promise<void> {
    if (inProgress.current) return;
    inProgress.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const response = await batch.current.prepare(term);
      const files = validateApplicationExportFiles(response);
      setPrepared({ term, files });
      if (files === null) throw new Error('CSV 다운로드 주소를 받지 못했습니다.');
      const file = files.find((item) => item.track === track)!;
      // 주소는 로그·저장소에 남기지 않는다. S3 파일을 받을 때 앱 쿠키도 보내지 않는다.
      let responseFile: Response;
      try {
        responseFile = await fetch(file.url, {
          credentials: 'omit',
          signal: AbortSignal.timeout(60_000),
        });
      } catch {
        throw new Error(
          'CSV 파일에 접근하지 못했습니다. 네트워크와 S3 다운로드 허용 설정을 확인해 주세요.',
        );
      }
      if (!responseFile.ok)
        throw new Error('CSV 파일을 받지 못했습니다. 주소 만료 여부를 확인해 주세요.');
      const blob = await responseFile.blob();
      // 받는 동안 만료됐다면 다음 클릭 때 새 파일 생성을 안내한다. 받은 파일 자체는 저장 가능하다.
      saveAs(blob, file.key.split('/').pop()!);
      setMessage('CSV 다운로드를 시작했습니다.');
    } finally {
      inProgress.current = false;
      setBusy(false);
    }
  }

  function reset(term: number): void {
    if (inProgress.current) return;
    batch.current.reset(term);
    setPrepared(null);
    setMessage(null);
  }

  return { busy, prepared, message, download, reset };
}
