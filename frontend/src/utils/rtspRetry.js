// The FFmpeg worker can still be shutting down when the previous GET ends.
// Nine bounded retries span a short outage even if every request fails immediately.
export function streamRetryDelay(attempt, status) {
  if (attempt >= 9) return null
  if (status >= 400 && status < 500 && status !== 408 && status !== 429) return null
  const delay = Math.min(800 * 2 ** attempt, 8000)
  return status === 429 ? Math.max(2000, delay) : delay
}
