/** Single icon family: Lucide, with the project's defaults (decorative, 20px). Buttons carry their own aria-labels. */
import { AudioWaveform, ChartNoAxesColumn, ChevronDown, Folder, House, Info, ListMusic, LibraryBig, MicVocal, Pause, Play, Repeat, Repeat1, Search, Shuffle, SkipBack, SkipForward, SlidersHorizontal } from 'lucide-react';
import type { LucideProps } from 'lucide-react';

const d = (C: React.ComponentType<LucideProps>, fill = false) => (p: LucideProps) => <C size={20} strokeWidth={1.75} aria-hidden {...(fill ? { fill: 'currentColor' } : {})} {...p} />;
export const IconHome = d(House);
export const IconSearch = d(Search);
export const IconLibrary = d(LibraryBig);
export const IconFolder = d(Folder);
export const IconInfo = d(Info);
export const IconStudio = d(SlidersHorizontal);
export const IconReplay = d(AudioWaveform);
export const IconInsights = d(ChartNoAxesColumn);
export const IconShuffle = d(Shuffle);
export const IconPrev = d(SkipBack, true);
export const IconNext = d(SkipForward, true);
export const IconPlay = d(Play, true);
export const IconPause = d(Pause, true);
export const IconLyrics = d(MicVocal);
export const IconQueue = d(ListMusic);
export const IconChevronDown = d(ChevronDown);
const R = d(Repeat), R1 = d(Repeat1);
export const IconRepeat = ({ one, ...p }: LucideProps & { one?: boolean }) => (one ? <R1 {...p} /> : <R {...p} />);
