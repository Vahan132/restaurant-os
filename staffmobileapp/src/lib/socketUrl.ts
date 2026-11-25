/**
 * Socket.IO origin + path for an API base URL. nginx maps https://host/res/api
 * to the API and https://host/res/socket.io to the socket server.
 */
export function socketFromApiBase(apiBase: string): { url: string; path?: string } {
  const m = /^(https?:\/\/[^/]+)(\/.*)?$/i.exec(apiBase);
  if (!m) return { url: apiBase };
  const origin = m[1]!;
  const pathname = (m[2] ?? '').replace(/\/+$/, '');
  if (!pathname) return { url: origin };
  if (pathname.endsWith('/api')) {
    return { url: origin, path: `${pathname.slice(0, -4)}/socket.io` };
  }
  return { url: origin, path: `${pathname}/socket.io` };
}
