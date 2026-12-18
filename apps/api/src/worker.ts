import type { D1Database } from '@cloudflare/workers-types';
import { drizzle } from 'drizzle-orm/d1';
import { buildApp } from './app';
import { loadConfig } from './config';
import type { Db } from './db';

export interface Env { DB: D1Database; [k: string]: unknown }

let app: ReturnType<typeof buildApp> | undefined;
/** One app per isolate (so HTTP lanes/caches persist across requests); bindings don't change within an isolate. */
export function getApp(env: Env) {
  return (app ??= buildApp(loadConfig(env), drizzle(env.DB) as unknown as Db));
}
