import { afterEach, expect, it, vi } from 'vitest';
import type { Shape } from '@whiteboard/shared';
import '@/canvas/shapes/register';
import { createPage } from '@/canvas/page-actions';
import { editor, loadBoard, useDocumentStore } from '@/canvas/use-document-store';
import { useToolStore } from '@/canvas/use-tool-store';
import { boardKey, hideBoardKey, setBoardAccess } from './board-access';

afterEach(() => {
  setBoardAccess('pending');
  vi.unstubAllGlobals();
});

it('a view-only link changes nothing and keeps only the looking tools', () => {
  const dispose = loadBoard('view-only-test', { persist: false, collab: false });
  const rect = (id: string) =>
    ({
      id,
      type: 'rectangle',
      x: 0,
      y: 0,
      rotation: 0,
      index: 'a1',
      props: { w: 10, h: 10, color: '#000000', fillStyle: 'none', dash: 'solid', size: 'm' },
    }) as unknown as Shape;

  setBoardAccess('view');
  editor.createShape(rect('blocked'));
  expect(editor.getShape('blocked')).toBeUndefined();
  const pages = useDocumentStore.getState().doc.pageOrder.length;
  expect(createPage('Nope')).toBe('');
  expect(useDocumentStore.getState().doc.pageOrder.length).toBe(pages);
  useToolStore.getState().setTool('draw');
  expect(useToolStore.getState().activeToolId).not.toBe('draw');
  useToolStore.getState().setTool('laser');
  expect(useToolStore.getState().activeToolId).toBe('laser');

  setBoardAccess('edit');
  editor.createShape(rect('allowed'));
  expect(editor.getShape('allowed')).toBeDefined();
  dispose();
});

/** An address bar and a storage, as `hideBoardKey` uses them. */
function stubBrowser(href: string, storage: Map<string, string> | null) {
  const go = (to: string) => {
    const { pathname, search } = new URL(to);
    vi.stubGlobal('location', { href: to, pathname, search });
  };
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('history', { replaceState: (_: unknown, __: string, to: URL) => go(to.href) });
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage?.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (!storage) throw new Error('blocked');
      storage.set(key, value);
    },
  });
  go(href);
  return go;
}

it('moves the key out of the address, and keeps one per board', () => {
  const go = stubBrowser('https://x.test/board/a?k=one&p=page-2', new Map());
  hideBoardKey();
  expect(location.href).toBe('https://x.test/board/a?p=page-2');
  expect(boardKey()).toBe('one');

  go('https://x.test/board/b');
  expect(boardKey()).toBe('');
  go('https://x.test/');
  expect(boardKey()).toBe('');

  // The link after a reset replaces the old key.
  go('https://x.test/board/a?k=two');
  hideBoardKey();
  expect(boardKey()).toBe('two');
});

it('leaves the key in the address when it cannot be stored', () => {
  stubBrowser('https://x.test/board/a?k=one', null);
  hideBoardKey();
  expect(location.href).toContain('k=one');
  expect(boardKey()).toBe('one');
});
