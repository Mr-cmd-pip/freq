// shortcut: the bearer token lives in localStorage (readable by any XSS). Fine for this app's threat model; move to an HttpOnly cookie + CSRF token if it ever handles anything sensitive.
const K = 'freq-token';
export const getToken = () => localStorage.getItem(K);
export const setToken = (t: string | null) => (t ? localStorage.setItem(K, t) : localStorage.removeItem(K));
