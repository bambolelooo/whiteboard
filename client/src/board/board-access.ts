import { create } from 'zustand';
import type { AgentHelp, BoardShare, ShareMode } from '@whiteboard/shared';
import { parseBoardId } from '@/router';

/**
 * What this client may do on the open board, as the collaboration server last
 * said. The server is the authority (it refuses a view-only connection's
 * updates); this is what the UI follows so it never offers what will be
 * refused.
 *
 * - `pending`: not yet answered — editing is not held back meanwhile, since a
 *   board can be drawn on offline and synced later.
 * - `denied`: the link was reset or turned off.
 * - `removed`: the tutor took this student out of the room.
 */
export type BoardAccess = 'pending' | 'edit' | 'view' | 'denied' | 'removed';

export const useBoardAccessStore = create<{ access: BoardAccess }>(() => ({
  access: 'pending',
}));

export const setBoardAccess = (access: BoardAccess) =>
  useBoardAccessStore.setState({ access });

export const isViewOnly = () => useBoardAccessStore.getState().access === 'view';

const storageKey = (boardId: string) => `whiteboard:board-key:${boardId}`;

/**
 * The share key this browser holds for the open board: the one it came in by,
 * which {@link hideBoardKey} moved out of the address bar. Empty for a tutor
 * who never used the link.
 */
export function boardKey(): string {
  // No address bar in the node test environment.
  const inUrl = new URLSearchParams(globalThis.location?.search).get('k');
  if (inUrl) return inUrl;
  const boardId = parseBoardId(globalThis.location?.pathname ?? '');
  try {
    return (boardId && localStorage.getItem(storageKey(boardId))) || '';
  } catch {
    return '';
  }
}

/**
 * Keep the key of the link being opened in this browser and take it out of the
 * address bar, where a shared screen would show it to anyone watching. A reload
 * or a bookmark still works here, and the Share button still gives the link.
 */
export function hideBoardKey(): void {
  const url = new URL(window.location.href);
  const boardId = parseBoardId(url.pathname);
  const key = url.searchParams.get('k');
  if (!boardId || !key) return;
  try {
    localStorage.setItem(storageKey(boardId), key);
  } catch {
    return; // Nowhere to keep it, so it has to stay where it is.
  }
  url.searchParams.delete('k');
  window.history.replaceState({}, '', url);
}

/** Headers that let the server check this client may edit the open board. */
export function boardHeaders(): Record<string, string> {
  const boardId = parseBoardId(globalThis.location?.pathname ?? '');
  return boardId ? { 'X-Board-Id': boardId, 'X-Board-Key': boardKey() } : {};
}

// --- The tutor's controls over a board's link (all tutor-gated server-side) ---

async function shareRequest(
  path: string,
  init?: RequestInit,
): Promise<BoardShare> {
  const res = await fetch(`/api/boards/${path}`, {
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    ...init,
  });
  if (!res.ok) throw new Error(`Share settings failed (${res.status})`);
  return (await res.json()) as BoardShare;
}

export const fetchBoardShare = (boardId: string) =>
  shareRequest(`${encodeURIComponent(boardId)}/access`);

export const setShareMode = (boardId: string, mode: ShareMode) =>
  shareRequest(`${encodeURIComponent(boardId)}/access`, {
    method: 'PATCH',
    body: JSON.stringify({ mode }),
  });

export const setAgentHelp = (boardId: string, agentHelp: AgentHelp) =>
  shareRequest(`${encodeURIComponent(boardId)}/access`, {
    method: 'PATCH',
    body: JSON.stringify({ agentHelp }),
  });

export const resetShareLink = (boardId: string) =>
  shareRequest(`${encodeURIComponent(boardId)}/access/reset`, { method: 'POST' });

export async function removeStudent(boardId: string, clientId: number): Promise<void> {
  await fetch(`/api/boards/${encodeURIComponent(boardId)}/remove`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ clientId }),
  });
}
