import { getTopLines, searchBestMove } from './chessEngine.js';
import { analyzeGameAsync } from './gameAnalyzer.js';

let cancelled = false;
let activeJobId = null;

function isJobCancelled(jobId) {
  return cancelled || (jobId !== null && activeJobId !== jobId);
}

self.onmessage = async (event) => {
  const data = event.data || {};
  const { id, type, fen, pgn, options = {} } = data;

  if (type === 'CANCEL') {
    cancelled = true;
    activeJobId = null;
    return;
  }

  // Start new job (cancels any prior running job)
  cancelled = false;
  activeJobId = id ?? null;
  const currentId = activeJobId;

  try {
    if (type === 'EVAL_BEST') {
      const result = searchBestMove(fen, {
        ...options,
        shouldCancel: () => isJobCancelled(currentId),
      });
      if (!isJobCancelled(currentId)) {
        self.postMessage({ id, type: 'RESULT', result });
      } else {
        self.postMessage({ id, type: 'ERROR', error: 'Cancelled' });
      }
      return;
    }

    if (type === 'TOP_LINES') {
      const result = getTopLines(fen, {
        ...options,
        shouldCancel: () => isJobCancelled(currentId),
      });
      if (!isJobCancelled(currentId)) {
        self.postMessage({ id, type: 'RESULT', result });
      } else {
        self.postMessage({ id, type: 'ERROR', error: 'Cancelled' });
      }
      return;
    }

    if (type === 'ANALYZE_GAME') {
      const result = await analyzeGameAsync(pgn, {
        ...options,
        shouldCancel: () => isJobCancelled(currentId),
        onProgress: ({ progress, current, total, move }) => {
          if (!isJobCancelled(currentId)) {
            self.postMessage({ id, type: 'PROGRESS', progress, current, total, move });
          }
        },
      });
      if (!isJobCancelled(currentId)) {
        self.postMessage({ id, type: 'RESULT', result });
      } else {
        self.postMessage({ id, type: 'ERROR', error: 'Cancelled' });
      }
      return;
    }

    self.postMessage({ id, type: 'ERROR', error: `Unknown worker message type: ${type}` });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    self.postMessage({ id, type: 'ERROR', error: message });
  } finally {
    if (activeJobId === currentId) {
      activeJobId = null;
    }
  }
};
