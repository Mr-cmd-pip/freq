import { isStamped, lineText, toELRC, toLRC, toTTML, validate, type Lyrics } from '@freq/shared';
import { Download, Pause, Play, Redo2, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PageHeader } from '../components/PageHeader';
import { LyricsView } from '../lyrics/LyricsView';
import { playbackClock } from '../player/clockLoop';
import { usePlayer } from '../player/store';
import { ops, useStudio } from '../studio/store';
import { analyse, Waveform } from '../studio/Waveform';

const fmt = (t: number) => (t < 0 ? '--:--.--' : `${String(Math.floor(t / 60)).padStart(2, '0')}:${(t % 60).toFixed(2).padStart(5, '0')}`);
const parseT = (s: string) => { const m = /^\s*(?:(\d+):)?(\d+(?:\.\d+)?)\s*$/.exec(s); return m ? Number(m[1] ?? 0) * 60 + Number(m[2]) : NaN; };
const btn = 'inline-flex h-9 items-center gap-1.5 rounded-lg border border-field px-3 text-sm hover:bg-hover disabled:opacity-40';

function download(name: string, mime: string, body: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([body], { type: mime })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/** Freq Studio: a local editor for synced lyrics. Audio and lyric files are read in the browser and never uploaded. */
export default function Studio() {
  const { doc, duration, fileName, past, future, edit, undo, redo, load, setDuration } = useStudio();
  const audio = useRef<HTMLAudioElement>(null), [src, setSrc] = useState<string>(), [audioName, setAudioName] = useState(''), [time, setTime] = useState(0), [playing, setPlaying] = useState(false);
  const [peaks, setPeaks] = useState<Float32Array>(), [wfNote, setWfNote] = useState(''), [sel, setSel] = useState(0), [open, setOpen] = useState<number | null>(null), [offset, setOffset] = useState('0.0'), [paste, setPaste] = useState('');
  const [tab, setTab] = useState<'edit' | 'preview'>('edit'), [msg, setMsg] = useState('');

  // the preview reuses the app's lyrics renderer, so feed it this page's audio clock, and give the app's clock back on leaving
  useEffect(() => {
    const prev = playbackClock.getSource();
    playbackClock.setSource(() => ({ time: audio.current?.currentTime ?? 0, playing: !!audio.current && !audio.current.paused }));
    if (usePlayer.getState().status === 'playing') usePlayer.getState().togglePlay();   // the app's player and this page's audio never play together
    return () => { playbackClock.setSource(prev); if (src) URL.revokeObjectURL(src); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { let raf = 0; const f = () => { if (audio.current) setTime(audio.current.currentTime); raf = requestAnimationFrame(f); }; if (playing) raf = requestAnimationFrame(f); else if (audio.current) setTime(audio.current.currentTime); return () => cancelAnimationFrame(raf); }, [playing]);

  const pickAudio = async (f: File) => {
    if (src) URL.revokeObjectURL(src);
    setSrc(URL.createObjectURL(f)); setAudioName(f.name); setPeaks(undefined); setWfNote('Drawing waveform…'); setPlaying(false);
    const r = await analyse(f); if ('peaks' in r) { setPeaks(r.peaks); setWfNote(''); } else setWfNote(r.error);
  };
  const pickLyrics = async (f: File) => { if (f.size > 2_000_000) { setMsg('That file is too large to be a lyrics file.'); return; } try { load(await f.text(), f.name); setMsg(''); setSel(0); } catch (e) { setMsg(`Couldn’t read it: ${(e as Error).message}`); } };
  const seek = useCallback((t: number) => { if (audio.current) { audio.current.currentTime = t; setTime(t); playbackClock.wake(); } }, []);
  const toggle = useCallback(() => { const a = audio.current; if (!a || !src) return; if (a.paused) void a.play(); else a.pause(); }, [src]);
  const stamp = useCallback((i: number) => { const t = audio.current?.currentTime ?? 0; edit((d, dur) => ops.setLineStart(d, i, t, dur), `stamp${i}`); }, [edit]);
  const nudge = useCallback((i: number, dt: number) => edit((d, dur) => ops.setLineStart(d, i, Math.max(0, d.lines[i]!.start + dt), dur), `nudge${i}`), [edit]);

  // keyboard: Space play/pause, Enter stamp the selected line and move on, [ ] nudge, arrows select, Ctrl/Cmd+Z undo, +Shift redo
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement, typing = /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y' && !typing) { e.preventDefault(); redo(); return; }
      if (typing || e.metaKey || e.ctrlKey || e.altKey || !doc) return;
      if (e.key === ' ' && el.tagName !== 'BUTTON') { e.preventDefault(); toggle(); }
      else if (e.key === 'Enter' && el.tagName !== 'BUTTON') { e.preventDefault(); stamp(sel); setSel(Math.min(doc.lines.length - 1, sel + 1)); }
      else if (e.key === '[') nudge(sel, -0.1); else if (e.key === ']') nudge(sel, 0.1);
      else if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(doc.lines.length - 1, s + 1)); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [doc, sel, toggle, stamp, nudge, undo, redo]);

  const issues = useMemo(() => (doc ? validate(doc, duration || undefined) : []), [doc, duration]);
  const marks = useMemo(() => (doc ? doc.lines.filter(isStamped).map((l) => l.start) : []), [doc]);
  const errors = issues.filter((i) => i.level === 'error').length;
  const active = doc ? doc.lines.findLastIndex((l) => isStamped(l) && !l.isBackground && l.start <= time) : -1;
  const base = (fileName || audioName || 'lyrics').replace(/\.[^.]+$/, '');
  const preview: Lyrics | null = doc && doc.lines.some(isStamped) ? { ...doc, lines: doc.lines.filter(isStamped) } : null;

  return (
    <div>
      <PageHeader eyebrow="Freq Studio" title="Lyrics editor" subtitle="Time lyrics to your own music, line by line or word by word. Your audio and lyric files stay in this browser tab: nothing is uploaded, and it is all gone when you close the tab." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label className={`${btn} cursor-pointer focus-within:outline focus-within:outline-2`}>Open audio<input type="file" accept="audio/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void pickAudio(f); }} /></label>
        <label className={`${btn} cursor-pointer focus-within:outline focus-within:outline-2`}>Import lyrics (.lrc .ttml .txt)<input type="file" accept=".lrc,.ttml,.xml,.txt" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void pickLyrics(f); }} /></label>
        <span className="text-sm text-dim">{audioName || 'No audio yet'}{doc ? ` · ${fileName}` : ''}</span>
      </div>
      {msg && <p role="alert" className="mb-3 text-sm text-amber-500">{msg}</p>}
      <audio ref={audio} src={src} preload="auto" onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)} onPlay={() => { setPlaying(true); playbackClock.wake(); }} onPause={() => { setPlaying(false); playbackClock.wake(); }} onEnded={() => setPlaying(false)}
        onError={() => setMsg('This browser can’t play that audio file.')} />
      <Waveform peaks={peaks} duration={duration} time={time} marks={marks} onSeek={seek} />
      {wfNote && <p className="mt-1 text-xs text-dim" role="status">{wfNote}</p>}
      <div className="my-3 flex flex-wrap items-center gap-2">
        <button className={btn} onClick={toggle} disabled={!src} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause size={16} aria-hidden /> : <Play size={16} aria-hidden />}{playing ? 'Pause' : 'Play'}</button>
        <output className="w-32 text-sm tabular-nums" aria-label="Position">{fmt(time)} / {fmt(duration)}</output>
        <label className="flex items-center gap-1 text-sm">Speed<select className="rounded border border-field bg-surface px-1 py-1" onChange={(e) => { if (audio.current) audio.current.playbackRate = Number(e.target.value); }} defaultValue="1">{[0.5, 0.75, 1, 1.25].map((r) => <option key={r} value={r}>{r}×</option>)}</select></label>
        <span className="mx-1 h-5 w-px bg-line" />
        <button className={btn} onClick={undo} disabled={!past.length} aria-label="Undo"><Undo2 size={16} aria-hidden />Undo</button>
        <button className={btn} onClick={redo} disabled={!future.length} aria-label="Redo"><Redo2 size={16} aria-hidden />Redo</button>
        <label className="flex items-center gap-1 text-sm">Shift all by<input aria-label="Global offset in seconds" className="w-16 rounded border border-field bg-surface px-2 py-1 tabular-nums" value={offset} onChange={(e) => setOffset(e.target.value)} />s</label>
        <button className={btn} disabled={!doc || !Number.isFinite(Number(offset)) || Number(offset) === 0} onClick={() => edit((d) => ops.shiftAll(d, Number(offset)))}>Apply</button>
      </div>

      {!doc ? (
        <section aria-label="Start with text" className="max-w-2xl rounded-xl border border-line bg-surface p-4">
          <p className="text-sm text-dim">Import a lyrics file above, or paste plain text here (one line per sung line) and then play the audio, pressing Enter as each line starts.</p>
          <textarea aria-label="Paste lyrics" value={paste} onChange={(e) => setPaste(e.target.value)} rows={6} className="mt-3 w-full rounded-lg border border-field bg-bg p-2 text-sm" />
          <button className={`${btn} mt-2`} disabled={!paste.trim()} onClick={() => { load(paste, 'pasted text'); setSel(0); }}>Use this text</button>
        </section>
      ) : (
        <>
          <div role="tablist" aria-label="Editor view" className="mb-3 flex gap-1">
            {(['edit', 'preview'] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`rounded-lg px-3 py-1.5 text-sm ${tab === t ? 'bg-hover font-medium' : 'text-dim hover:bg-hover'}`}>{t === 'edit' ? 'Edit lines' : 'Preview'}</button>)}
          </div>
          {tab === 'edit' ? (
            <ol aria-label="Lyric lines" className="space-y-1">
              {doc.lines.map((l, i) => (
                <li key={i} className={`rounded-lg border px-2 py-1.5 ${i === sel ? 'border-accent' : 'border-line'} ${i === active ? 'bg-hover' : ''}`} onClick={() => setSel(i)}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="w-6 text-right text-xs text-faint">{i + 1}</span>
                    <input aria-label={`Line ${i + 1} time`} className={`w-24 rounded border bg-bg px-2 py-1 text-sm tabular-nums ${isStamped(l) ? 'border-field' : 'border-dashed border-faint'}`} defaultValue={fmt(l.start)} key={`${l.start}`}
                      onBlur={(e) => { const t = parseT(e.target.value); if (Number.isFinite(t) && t !== l.start) edit((d, dur) => ops.setLineStart(d, i, t, dur)); else e.target.value = fmt(l.start); }} />
                    <button className={btn} onClick={() => stamp(i)} aria-label={`Stamp line ${i + 1} at the playhead`}>Stamp</button>
                    <button className={btn} onClick={() => nudge(i, -0.1)} aria-label={`Line ${i + 1} 0.1 seconds earlier`}>−0.1</button>
                    <button className={btn} onClick={() => nudge(i, 0.1)} aria-label={`Line ${i + 1} 0.1 seconds later`}>+0.1</button>
                    <input aria-label={`Line ${i + 1} text`} className="min-w-[10rem] flex-1 rounded border border-field bg-bg px-2 py-1 text-sm" value={lineText(l)} onChange={(e) => { const v = e.target.value; edit((d, dur) => ops.setLineText(d, i, v, dur), `text${i}`); }} />
                    <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={l.agent === 'v2'} onChange={(e) => edit((d) => ops.setLineFlags(d, i, { agent: e.target.checked ? 'v2' : 'v1' }))} />Second voice</label>
                    <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={l.isBackground} onChange={(e) => edit((d) => ops.setLineFlags(d, i, { isBackground: e.target.checked }))} />Backing</label>
                    <button className={btn} aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>Words</button>
                    <button className={btn} aria-label={`Add a line after line ${i + 1}`} onClick={() => edit((d) => ops.insertLine(d, i + 1))}>+</button>
                    <button className={btn} aria-label={`Delete line ${i + 1}`} onClick={() => edit((d, dur) => ops.removeLine(d, i, dur))}>×</button>
                  </div>
                  {open === i && (
                    <div className="mt-2 flex flex-wrap gap-2 pl-8">
                      {!isStamped(l) ? <p className="text-xs text-dim">Time this line first.</p> : l.words.map((w, k) => (
                        <fieldset key={k} className="rounded border border-line p-1 text-xs"><legend className="px-1">{w.text.trim()}</legend>
                          {(['start', 'end'] as const).map((f) => <input key={`${f}${w[f]}`} aria-label={`Line ${i + 1} word ${k + 1} ${f}`} className="mr-1 w-16 rounded border border-field bg-bg px-1 py-0.5 tabular-nums" defaultValue={w[f].toFixed(2)}
                            onBlur={(e) => { const t = parseT(e.target.value); if (Number.isFinite(t)) edit((d) => ops.setWordTime(d, i, k, f === 'start' ? t : w.start, f === 'end' ? t : w.end)); }} />)}
                        </fieldset>))}
                      {isStamped(l) && l.estimated && <p className="basis-full text-xs text-dim">These word times are estimated from the line. Editing one marks the line as hand-timed.</p>}
                    </div>
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <section aria-label="Synchronization preview" data-theme="dark" className="ly-immersive relative h-[26rem] overflow-hidden rounded-2xl border border-line bg-bg px-4 pt-3 text-ink">
              {preview ? <LyricsView key={doc.lines.length} lyrics={preview} offset={0} onSeek={seek} /> : <p className="p-6 text-dim">Time at least one line to preview it.</p>}
            </section>
          )}

          <section aria-label="Validation" className="mt-4">
            <h2 className="text-sm font-medium">{errors ? `${errors} problem${errors > 1 ? 's' : ''} to fix` : issues.length ? 'Looks fine, with notes' : 'No problems found'}</h2>
            {!!issues.length && <ul className="mt-1 space-y-0.5 text-sm">{issues.slice(0, 12).map((x, n) => <li key={n}><button className={`text-left ${x.level === 'error' ? 'text-red-400' : 'text-dim'} hover:underline`} onClick={() => x.line !== undefined && setSel(x.line)}>{x.level === 'error' ? 'Error: ' : ''}{x.message}</button></li>)}{issues.length > 12 && <li className="text-dim">…and {issues.length - 12} more</li>}</ul>}
          </section>
          <section aria-label="Export" className="mt-4 flex flex-wrap items-center gap-2">
            <button className={btn} onClick={() => download(`${base}.lrc`, 'text/plain', toLRC(doc))}><Download size={16} aria-hidden />LRC</button>
            <button className={btn} onClick={() => download(`${base}.enhanced.lrc`, 'text/plain', toELRC(doc))}><Download size={16} aria-hidden />Enhanced LRC</button>
            <button className={btn} onClick={() => download(`${base}.ttml`, 'application/ttml+xml', toTTML(doc))}><Download size={16} aria-hidden />TTML</button>
            <span className="text-xs text-dim">Lines without a time are left out. Duets and backing vocals are kept in Freq-style LRC and in TTML; other players may show them as plain text.</span>
          </section>
          <p className="mt-3 text-xs text-faint">Keys: Space play/pause · Enter stamp the selected line, then move on · [ and ] nudge ∓0.1 s · ↑ ↓ select · Ctrl/⌘+Z undo · Shift+Ctrl/⌘+Z redo</p>
        </>
      )}
    </div>
  );
}
