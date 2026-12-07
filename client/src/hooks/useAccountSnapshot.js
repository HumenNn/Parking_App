import { useEffect, useState } from 'react';
import { getErrorMessage } from '../api';

const REFRESH_MS = 15_000;

export default function useAccountSnapshot(load) {
  const [snapshot, setSnapshot] = useState({ data: null, error: null });
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let timer;

    async function refresh() {
      try {
        const data = await load(signal);
        if (!signal.aborted) setSnapshot({ data, error: null });
      } catch (error) {
        if (!signal.aborted) setSnapshot(previous => ({ ...previous, error: getErrorMessage(error) }));
      } finally {
        if (!signal.aborted) timer = window.setTimeout(refresh, REFRESH_MS);
      }
    }

    refresh();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [load, revision]);

  return { ...snapshot, retry: () => setRevision(value => value + 1) };
}
