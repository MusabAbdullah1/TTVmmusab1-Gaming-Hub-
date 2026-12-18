export function apiFetch(
  locale: string,
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Accept-Language", locale);

  return fetch(input, {
    ...init,
    headers,
  });
}
