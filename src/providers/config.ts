export interface ServerConfig { deezer: boolean; jamendo: boolean }

let promise: Promise<ServerConfig | null> | undefined;

/** Возможности сервера. null — приложение открыто как статический файл или хостинг без /api. */
export function serverConfig(): Promise<ServerConfig | null> {
  if (__SINGLE__ || !location.protocol.startsWith('http')) return Promise.resolve(null);
  return (promise ??= fetch('api/config', { signal: AbortSignal.timeout(6000) })
    .then((r) => (r.ok && r.headers.get('content-type')?.includes('json') ? (r.json() as Promise<ServerConfig>) : null))
    .catch(() => {
      promise = undefined; // сеть могла пропасть временно — спросим ещё раз
      return null;
    }));
}
