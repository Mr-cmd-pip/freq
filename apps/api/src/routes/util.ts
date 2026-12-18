import type { Context } from 'hono';
import { userFromRequest, type User } from '../auth';
import type { Db } from '../db';

/** Runs the handler only for a signed-in user; otherwise 401. */
export const withUser = (db: Db, h: (c: Context, u: User) => Promise<Response> | Response) => async (c: Context) => {
  const u = await userFromRequest(db, c.req.raw);
  return u ? h(c, u) : c.json({ error: 'Please sign in.' }, 401);
};
/** JSON body or {} (never throws on a missing/invalid body; handlers validate fields). */
export const body = async <T extends object>(c: Context): Promise<Partial<T>> => ((await c.req.json().catch(() => null)) ?? {}) as Partial<T>;
