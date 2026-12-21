import { useRef, useState } from 'react';
import { loadApplicationCsvData } from '../api/applicationCsvSource';
import type { ExportTrack } from './applicationExport';

export function useDirectApplicationExport() {
  const inProgress = useRef(false);
  const [busy, setBusy] = useState(false);
  async function load(recruitmentId: number, track: ExportTrack) {
    if (inProgress.current) return null;
    inProgress.current = true;
    setBusy(true);
    try {
      return await loadApplicationCsvData(recruitmentId, track);
    } finally {
      inProgress.current = false;
      setBusy(false);
    }
  }
  return { busy, load };
}
