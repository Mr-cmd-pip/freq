import { MotionConfig } from 'framer-motion';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { RouteError } from './components/RouteError';
import { Shell } from './components/Shell';
import Home from './pages/Home';

/** Route-level code splitting: each page loads when first visited. Home stays in the main bundle (it is the landing page). */
const page = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, key: K) => async () => ({ Component: (await load())[key] });
const dflt = (load: () => Promise<{ default: React.ComponentType }>) => async () => ({ Component: (await load()).default });
const detail = () => import('./pages/Detail');

const router = createBrowserRouter([{ element: <Shell />, children: [{ errorElement: <RouteError />, children: [
  { path: '/', element: <Home /> },
  { path: '/studio', lazy: dflt(() => import('./pages/Studio')) },
  { path: '/about', lazy: page(() => import('./pages/Info'), 'About') }, { path: '/help', lazy: page(() => import('./pages/Info'), 'Help') }, { path: '/privacy', lazy: page(() => import('./pages/Info'), 'Privacy') },
  { path: '/terms', lazy: page(() => import('./pages/Info'), 'Terms') }, { path: '/feedback', lazy: page(() => import('./pages/Info'), 'Feedback') }, { path: '/changelog', lazy: page(() => import('./pages/Info'), 'Changelog') },
  { path: '/replay', lazy: dflt(() => import('./pages/Replay')) },
  { path: '/insights', lazy: dflt(() => import('./pages/Insights')) },
  { path: '/experience', lazy: dflt(() => import('./pages/Experience')) },
  { path: '/search', lazy: dflt(() => import('./pages/Search')) }, { path: '/credits', lazy: dflt(() => import('./pages/Credits')) }, { path: '/local', lazy: dflt(() => import('./pages/Local')) }, { path: '/report', lazy: dflt(() => import('./pages/Report')) },
  { path: '/album/:id', lazy: page(detail, 'AlbumPage') }, { path: '/artist/:id', lazy: page(detail, 'ArtistPage') }, { path: '/playlist/:id', lazy: page(detail, 'PlaylistPage') },
  { path: '/login', lazy: dflt(() => import('./pages/Auth')) }, { path: '/library', lazy: dflt(() => import('./pages/Library')) }, { path: '/settings', lazy: dflt(() => import('./pages/Settings')) },
  { path: '/me/playlist/:id', lazy: dflt(() => import('./pages/UserPlaylist')) }, { path: '/spotify/callback', lazy: dflt(() => import('./pages/SpotifyCallback')) },
  { path: '*', lazy: page(detail, 'NotFoundPage') },
] }] }]);

/** After first paint, fetch the remaining route chunks in idle time: navigation stays instant and the service worker caches them, so deep links open offline. */
const idle = (f: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(f) : setTimeout(f, 2000));
idle(() => { void Promise.all([import('./pages/Search'), import('./pages/Detail'), import('./pages/Library'), import('./pages/UserPlaylist'), import('./pages/Settings'), import('./pages/Credits'), import('./pages/Local'), import('./pages/Report'), import('./pages/Auth'), import('./pages/SpotifyCallback'), import('./components/NowPlaying'), import('./lyrics/LyricsPanel')]); });

export default function App() {
  return <MotionConfig reducedMotion="user"><RouterProvider router={router} /></MotionConfig>;
}
