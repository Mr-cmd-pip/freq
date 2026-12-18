import { MotionConfig } from 'framer-motion';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { Shell } from './components/Shell';
import Credits from './pages/Credits';
import { AlbumPage, ArtistPage, NotFoundPage, PlaylistPage } from './pages/Detail';
import Home from './pages/Home';
import Search from './pages/Search';
import AuthPage from './pages/Auth';
import Library from './pages/Library';
import SpotifyCallback from './pages/SpotifyCallback';
import UserPlaylistPage from './pages/UserPlaylist';
import Settings from './pages/Settings';
import Report from './pages/Report';
import LocalPage from './pages/Local';

const router = createBrowserRouter([{ element: <Shell />, children: [
  { path: '/', element: <Home /> }, { path: '/search', element: <Search /> }, { path: '/credits', element: <Credits /> }, { path: '/local', element: <LocalPage /> }, { path: '/report', element: <Report /> },
  { path: '/album/:id', element: <AlbumPage /> }, { path: '/artist/:id', element: <ArtistPage /> }, { path: '/playlist/:id', element: <PlaylistPage /> },
  { path: '/login', element: <AuthPage /> }, { path: '/library', element: <Library /> }, { path: '/settings', element: <Settings /> }, { path: '/me/playlist/:id', element: <UserPlaylistPage /> }, { path: '/spotify/callback', element: <SpotifyCallback /> },
  { path: '*', element: <NotFoundPage /> },
] }]);

export default function App() {
  return <MotionConfig reducedMotion="user"><RouterProvider router={router} /></MotionConfig>;
}
