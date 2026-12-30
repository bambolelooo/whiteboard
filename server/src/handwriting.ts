import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { requireBoardEdit } from './boards/access';
import { env } from './env';
import { clientIp, rateLimiter } from './rate-limit';

/**
 * The calculator's handwriting reader: a small service of its own (`reader/`)
 * that holds a model of about 700 MB, so it is only kept loaded while someone
 * has a board open. It unloads itself once these calls stop coming.
 */

/** Well inside the reader's own five idle minutes. */
const KEEP_WARM_MS = 60_000;
/** Opening one board connects several documents; one call covers them. */
const WARM_GAP_MS = 10_000;
/** The first reading after a load waits for the model. */
const READ_TIMEOUT_MS = 40_000;
const MAX_PICTURE_BYTES = 2 * 1024 ** 2;

let lastWarm = 0;

/** Have the reader load its model, ahead of the first time it is needed. */
export function warmReader(): void {
  if (!env.handwritingUrl || Date.now() - lastWarm < WARM_GAP_MS) return;
  lastWarm = Date.now();
  // Not essential: a reading loads the model too, just slower.
  fetch(`${env.handwritingUrl}/warm`, {
    method: 'POST',
    signal: AbortSignal.timeout(5000),
  }).catch((error: unknown) => console.warn('[handwriting] reader is away', error));
}

/** Keep the model loaded for as long as `connections` says someone is here. */
export function keepReaderWarm(connections: () => number): void {
  setInterval(() => {
    if (connections() > 0) warmReader();
  }, KEEP_WARM_MS).unref();
}

export const handwritingRoutes = new Hono();

const clientLimit = rateLimiter(30, 60_000);

/** A PNG of one handwritten calculation in, its LaTeX out. */
handwritingRoutes.post(
  '/',
  requireBoardEdit,
  bodyLimit({ maxSize: MAX_PICTURE_BYTES }),
  async (c) => {
    if (!env.handwritingUrl) {
      return c.json({ error: 'Handwriting is not set up on this server' }, 503);
    }
    if (!clientLimit(clientIp(c))) return c.json({ error: 'Too many requests' }, 429);
    try {
      const reply = await fetch(`${env.handwritingUrl}/read`, {
        method: 'POST',
        body: await c.req.arrayBuffer(),
        signal: AbortSignal.timeout(READ_TIMEOUT_MS),
      });
      const body = (await reply.json()) as { latex?: string; error?: string };
      if (reply.ok) return c.json({ latex: body.latex });
      return c.json({ error: body.error }, reply.status === 422 ? 422 : 502);
    } catch (error) {
      console.error('[handwriting] reading failed', error);
      return c.json({ error: "Couldn't reach the handwriting reader" }, 502);
    }
  },
);
