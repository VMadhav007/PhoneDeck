import { useCallback, useEffect, useState } from 'react';

const port = process.env.EXPO_PUBLIC_PHONEDECK_PORT || '8765';
const usbAddress = 'http://127.0.0.1:' + port;
let wifi = null;

export function wifiConnection() {
  return wifi;
}

export function setWifiConnection(connection) {
  wifi = connection;
}

export function checkWifiConnection(connection) {
  return request('/connection', undefined, connection);
}

async function request(path, fields, connection = wifi, controller = new AbortController(), canRead) {
  const timeoutMs = path.startsWith('/media/events') ? 18000 : path === '/mouse' ? 3500 :
    fields && ['/monitor', '/devices'].includes(path) ? 50000 : 9000;
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const headers = { 'X-PhoneDeck': 'app' };
  if (connection) headers['X-PhoneDeck-Key'] = connection.key;
  const address = connection ? 'http://' + connection.address : usbAddress;
  const options = { headers, redirect: 'error', signal: controller.signal };
  if (fields) {
    options.method = 'POST';
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    options.body = fields.map(([key, value]) =>
      encodeURIComponent(key) + '=' + encodeURIComponent(value)
    ).join('&');
  }

  try {
    const response = await fetch(address + path, options);
    if (canRead && !canRead()) return;
    const data = await response.json();
    if (!response.ok) {
      const error = new Error(data.error || 'The PC could not complete that request.');
      error.status = response.status;
      throw error;
    }
    return data;
  } catch (error) {
    if (error.name === 'AbortError' || error instanceof TypeError) {
      throw new Error(connection ? 'Desktop bridge unavailable. Check the PC address and Wi-Fi network.' : 'Desktop bridge unavailable. Check USB or open Desktop connection to use Wi-Fi.');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export function usePlayback(active, canUpdate) {
  const [result, setResult] = useState({ data: null, error: '' });
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const connection = wifi;
    const canPublish = () => !controller.signal.aborted && canUpdate();
    let timer;
    let since = '';
    let legacy = false;

    async function receive() {
      if (!canUpdate()) {
        timer = setTimeout(receive, 350);
        return;
      }
      let next = 0;
      // A new controller lets a timed-out connection retry without reviving a
      // request that was stopped by navigation or a transport command.
      const pending = new AbortController();
      const stop = () => pending.abort();
      controller.signal.addEventListener('abort', stop);
      try {
        const path = legacy ? '/media' : '/media/events?since=' + encodeURIComponent(since);
        const reading = await request(path, undefined, connection, pending, canPublish);
        if (reading && canPublish()) {
          since = reading.event || '';
          setResult({ data: { ...reading, receivedAt: performance.now() }, error: '' });
        }
        next = legacy ? 1500 : since ? 0 : 350;
      } catch (error) {
        if (!legacy && error.status === 404) {
          legacy = true;
        } else {
          since = '';
          if (canPublish()) setResult(previous => previous.error === error.message ? previous :
            { data: null, error: error.message });
          next = 3500;
        }
      } finally {
        controller.signal.removeEventListener('abort', stop);
        if (!controller.signal.aborted) timer = setTimeout(receive, next);
      }
    }

    receive();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [active, canUpdate, revision]);

  return { ...result, refresh };
}

export function useTrackLyrics(track, palette = false) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    setResult(null);
    if (!track) return;
    const controller = new AbortController();
    let current = true;
    request((palette ? '/media/lyrics/palette?track=' : '/media/lyrics?track=') + encodeURIComponent(track), undefined, wifi,
      controller, () => current).then(data => {
      if (current) setResult({ track, data });
    }).catch(() => {
      if (current) setResult({ track, data: { status: 'offline' } });
    });
    return () => {
      current = false;
      controller.abort();
    };
  }, [palette, track]);
  return track && result?.track === track ? result.data : null;
}

export async function send(path, fields) {
  const connection = wifi;
  if (connection && path === '/devices' && fields.some(([key]) => key === 'password')) {
    throw new Error('Use USB to enter a new desktop Wi-Fi password.');
  }
  const { token } = await request('/connection', undefined, connection);
  return request(path, [...fields, ['token', token]], connection);
}

export function sendMouse(token, events) {
  return request('/mouse', [['token', token], ...events.map(event => ['event', event.join(',')])]);
}

export function useFeed(path, active, interval, canUpdate, { skipUnchanged = false } = {}) {
  const [result, setResult] = useState({ data: null, error: '' });
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let timer;
    let controller;
    let lastSnapshot;
    const canPublish = () => !cancelled && canUpdate();

    async function poll() {
      if (!canUpdate()) {
        timer = setTimeout(poll, 250);
        return;
      }
      let nextPoll = interval;
      controller = new AbortController();
      try {
        const data = await request(path, undefined, wifi, controller, canPublish);
        if (data === undefined || !canPublish()) {
          nextPoll = 250;
        } else if (!skipUnchanged) {
          setResult({ data, error: '' });
        } else {
          const snapshot = JSON.stringify(data);
          if (snapshot !== lastSnapshot) {
            lastSnapshot = snapshot;
            setResult({ data, error: '' });
          }
        }
      } catch (error) {
        lastSnapshot = undefined;
        if (canPublish()) setResult(previous => previous.error === error.message && previous.data === null
          ? previous : { data: null, error: error.message });
        else nextPoll = 250;
      } finally {
        controller = undefined;
        if (!cancelled) timer = setTimeout(poll, nextPoll);
      }
    }

    poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller?.abort();
    };
  }, [active, canUpdate, interval, path, revision, skipUnchanged]);

  return { ...result, refresh };
}
