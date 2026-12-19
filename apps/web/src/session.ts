import { create } from 'zustand';
import { api, ApiError, type User } from './api';
import { useLibrary } from './library';
import { getToken, setToken } from './token';

interface Session {
  user: User | null; ready: boolean; demo: boolean; spotify: { clientId: string; redirectUri: string; content?: boolean } | null;
  /** Set when the Spotify SDK reports account_error: this account can't stream (Premium only). */
  premiumDenied: boolean;
  init(): Promise<void>;
  setSession(token: string, user: User): void;
  logout(): Promise<void>;
}

export const useSession = create<Session>((set) => ({
  user: null, ready: false, demo: false, spotify: null, premiumDenied: false,
  async init() {
    const [cfg, me] = await Promise.allSettled([api.config(), getToken() ? api.me() : Promise.reject(null)]);
    if (me.status === 'rejected' && me.reason instanceof ApiError && me.reason.status === 401) setToken(null); // expired/revoked
    set({ spotify: cfg.status === 'fulfilled' ? cfg.value.spotify : null, demo: cfg.status === 'fulfilled' && cfg.value.demo, user: me.status === 'fulfilled' ? me.value.user : null, ready: true });
    void useLibrary.getState().load();   // signed in: the account's library; signed out: this device's
  },
  setSession(token, user) { setToken(token); set({ user, premiumDenied: false }); void useLibrary.getState().load(); },
  async logout() {
    await api.logout().catch(() => {}); // token is dropped locally either way
    setToken(null); set({ user: null, premiumDenied: false }); useLibrary.getState().reset(); void useLibrary.getState().load();
  },
}));
