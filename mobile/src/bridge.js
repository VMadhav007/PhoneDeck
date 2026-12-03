import { useCallback, useEffect, useState } from 'react';

const port = process.env.EXPO_PUBLIC_PHONEDECK_PORT || '8765';
const address = 'http://127.0.0.1:' + port;

async function request(path, fields) {
  const controller = new AbortController();
  const timeoutMs = path === '/mouse' ? 3500 : fields && ['/monitor', '/devices'].includes(path) ? 50000 : 9000;
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const headers = { 'X-PhoneDeck': 'app' };
  const options = { headers, signal: controller.signal };
  if (fields) {
    options.method = 'POST';
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    options.body = fields.map(([key, value]) =>
      encodeURIComponent(key) + '=' + encodeURIComponent(value)
    ).join('&');
  }

  try {
    const response = await fetch(address + path, options);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'The PC could not complete that request.');
    return data;
  } catch (error) {
    if (error.name === 'AbortError' || error instanceof TypeError) {
      throw new Error('Desktop bridge unavailable. Check the USB connection.');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function send(path, fields) {
  const { token } = await request('/connection');
  return request(path, [...fields, ['token', token]]);
}

export function sendMouse(token, events) {
  return request('/mouse', [['token', token], ...events.map(event => ['event', event.join(',')])]);
}

export function useFeed(path, active, interval, canUpdate) {
  const [result, setResult] = useState({ data: null, error: '' });
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let timer;

    async function poll() {
      if (!canUpdate()) {
        timer = setTimeout(poll, 250);
        return;
      }
      try {
        const data = await request(path);
        if (!cancelled && canUpdate()) setResult({ data, error: '' });
      } catch (error) {
        if (!cancelled && canUpdate()) setResult({ data: null, error: error.message });
      } finally {
        if (!cancelled) timer = setTimeout(poll, interval);
      }
    }

    poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [active, canUpdate, interval, path, revision]);

  return { ...result, refresh };
}
