// Bounded network requests for every page. Failures are surfaced to callers.
export async function robustFetch(url, options = {}, {timeoutMs = 8000, retries = 2, onRetry} = {}) {
  let last;
  let lastResponse;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {...options, signal: controller.signal});
      lastResponse = response;
      if (response.ok || (response.status >= 400 && response.status < 500 && response.status !== 429)) return response;
      throw new Error(`HTTP ${response.status}`);
    } catch (error) {
      last = error;
      if (attempt < retries) { onRetry?.(attempt + 1, error); await new Promise(resolve => setTimeout(resolve, 150 * 2 ** attempt)); }
    } finally { clearTimeout(timer); }
  }
  if (lastResponse?.status === 429) return lastResponse;
  throw last;
}
