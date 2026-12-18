import { api } from '../api';
import { usePlayer } from './store';

/** Play (or shuffle-play) an album from a card, without opening its page. Failures surface through the player's notice. */
export async function playAlbum(id: string, o: { shuffle?: boolean } = {}) {
  try {
    const { tracks } = await api.album(id);
    const playable = tracks.map((t, i) => (t.playback.kind === 'none' ? -1 : i)).filter((i) => i >= 0);
    if (!playable.length) throw new Error('None of this album’s tracks can be played here.');
    const p = usePlayer.getState();
    if (o.shuffle && !p.shuffle) p.toggleShuffle();
    p.playTracks(tracks, o.shuffle ? playable[Math.floor(Math.random() * playable.length)] : playable[0]);
  } catch (e) { usePlayer.setState({ notice: (e as Error).message }); }
}
