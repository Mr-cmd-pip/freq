import type { PagesFunction } from '@cloudflare/workers-types';
// Cloudflare Pages Function: the whole API lives under /api/* on the same origin as the web app.
import { getApp, type Env } from '../../apps/api/src/worker';

export const onRequest: PagesFunction<Env> = (ctx) => getApp(ctx.env).fetch(ctx.request, ctx.env, ctx);
