import { boardHeaders } from './board-access';

/** Read a picture of a handwritten calculation as LaTeX, on this server. */
export async function readHandwriting(
  picture: Blob,
  signal: AbortSignal,
): Promise<string> {
  const res = await fetch('/api/handwriting', {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'image/png', ...boardHeaders() },
    body: picture,
    signal,
  });
  const reply = (await res.json().catch(() => null)) as {
    latex?: string;
    error?: string;
  } | null;
  if (!res.ok || !reply?.latex) {
    throw new Error(reply?.error ?? "Couldn't read the handwriting");
  }
  return reply.latex;
}
