'use client'
// Interview proctoring, kept for the pages that import it. The recorder now lives in components/integrity/useIntegrity.js:
// it still returns the same cumulative counters (report()) and also writes a timestamped event log for the
// integrity timeline. Everything runs on the device: video never leaves it. Nothing auto-fails.
// Pass kind ('interview' | 'technical') and sessionId so the events land on the right session.
import { useIntegrity } from './integrity/useIntegrity'

export function useProctor(opts) {
  return useIntegrity({ mode: 'full', ...opts })
}
