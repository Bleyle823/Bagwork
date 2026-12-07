export async function postJson(url: string, body: unknown, signal?: AbortSignal) {
  const send = () =>
    fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  const first = await send();
  if (first.status !== 429) return first;
  return send();
}
