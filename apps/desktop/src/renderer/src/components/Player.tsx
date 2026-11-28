import { useEffect, useRef, useState } from "react";
import { keepSegments, outputDuration, skipTarget } from "@ave/engine/core";
import { setTime, togglePlayOriginal, useStore } from "../store";
import { clock, timecode, toOutputTime } from "../format";
import { Icon } from "./Icon";

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

function load<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : (JSON.parse(v) as T);
  } catch {
    return fallback;
  }
}
function save(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* per-viewer convenience only */
  }
}

/** Steps the media by whole frames (or seconds), used by the arrow keys. */
export function stepMedia(v: HTMLMediaElement, seconds: number) {
  v.pause();
  v.currentTime = Math.min(v.duration || Infinity, Math.max(0, v.currentTime + seconds));
}

/** Plays the source and skips cut regions live, so you hear the edit (or the original, when toggled). */
export function Player({ videoRef }: { videoRef: React.RefObject<HTMLVideoElement | null> }) {
  const opened = useStore((s) => s.opened)!;
  const project = useStore((s) => s.project)!;
  const seekReq = useStore((s) => s.seekReq);
  const time = useStore((s) => s.time);
  const playOriginal = useStore((s) => s.playOriginal);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(() => load("ave.speed", 1));
  const [volume, setVolume] = useState(() => load("ave.volume", 1));
  const [muted, setMuted] = useState(() => load("ave.muted", false));
  const wrap = useRef<HTMLDivElement>(null);
  const stateRef = useRef({ edl: project.edl, preview: useStore.getState().preview, original: playOriginal });
  stateRef.current.edl = project.edl;
  stateRef.current.original = playOriginal;
  useEffect(() => useStore.subscribe((s) => (stateRef.current.preview = s.preview)), []);
  const duration = project.media.duration;
  const fps = project.media.fps || 30;

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.playbackRate = speed;
    v.volume = volume;
    v.muted = muted;
    save("ave.speed", speed);
    save("ave.volume", volume);
    save("ave.muted", muted);
  }, [speed, volume, muted, videoRef]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || !seekReq) return;
    v.currentTime = seekReq.t;
    setTime(seekReq.t);
    if (seekReq.play) void v.play();
  }, [seekReq, videoRef]);

  useEffect(() => {
    let raf = 0;
    let lastReport = 0;
    const tick = () => {
      const v = videoRef.current;
      if (v && !v.paused) {
        const t = v.currentTime;
        const { edl, preview, original } = stateRef.current;
        if (preview && t >= preview.stopAt) {
          v.pause();
          useStore.setState({ preview: null });
        } else if (preview && t >= preview.skip.start && t < preview.skip.end) {
          v.currentTime = preview.skip.end;
        } else if (!original) {
          const target = skipTarget(t, edl, duration);
          if (target !== null) v.currentTime = Math.min(target, duration);
        }
        const now = performance.now();
        if (now - lastReport > 80) {
          lastReport = now;
          setTime(v.currentTime);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [duration, videoRef]);

  const toggle = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) void v.play();
    else v.pause();
  };
  const fullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void wrap.current?.requestFullscreen();
  };

  const segs = keepSegments(project.edl, duration);
  const outDur = outputDuration(project.edl, duration);
  const saved = duration - outDur;
  const media = {
    src: opened.mediaUrl,
    onPlay: () => setPlaying(true),
    onPause: () => setPlaying(false),
    onLoadedMetadata: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      e.currentTarget.playbackRate = speed;
      e.currentTarget.volume = volume;
      e.currentTarget.muted = muted;
    },
    onSeeked: (e: React.SyntheticEvent<HTMLMediaElement>) => setTime(e.currentTarget.currentTime),
  };
  const shownTime = playOriginal ? time : toOutputTime(time, segs);
  const shownDur = playOriginal ? duration : outDur;

  return (
    <section className="stage">
      <div className="video-wrap" ref={wrap} onClick={toggle} onDoubleClick={fullscreen}>
        {playOriginal && <span className="original-badge">Original, cuts not applied</span>}
        {project.media.hasVideo ? (
          <video ref={videoRef} {...media} />
        ) : (
          <div className="audio-only">
            <Icon name="mic" size={40} />
            <span>Audio project</span>
            <audio ref={videoRef as React.RefObject<HTMLAudioElement>} {...media} />
          </div>
        )}
      </div>
      <div className="vcontrols">
        <div className="transport">
          <button
            className="ghost icon-only sm"
            onClick={() => videoRef.current && stepMedia(videoRef.current, -1 / fps)}
            aria-label="Previous frame"
            title="Previous frame (←)"
          >
            <Icon name="stepBack" size={14} />
          </button>
          <button className="play" onClick={toggle} aria-label={playing ? "Pause" : "Play"} title="Play / pause (Space)">
            <Icon name={playing ? "pause" : "play"} size={15} />
          </button>
          <button
            className="ghost icon-only sm"
            onClick={() => videoRef.current && stepMedia(videoRef.current, 1 / fps)}
            aria-label="Next frame"
            title="Next frame (→)"
          >
            <Icon name="stepFwd" size={14} />
          </button>
        </div>
        <div className="timecode" title={`Source ${timecode(time, fps)}`}>
          {clock(shownTime)} <span>/ {clock(shownDur)}</span>
        </div>
        <span className="faint mono" style={{ fontSize: 11.5 }}>
          {timecode(time, fps)}
        </span>
        <div className="grow" />
        {saved > 0.5 && (
          <span className="tag cut mono" title={`Original length ${clock(duration)}`}>
            −{clock(saved)} · {Math.round((saved / duration) * 100)}%
          </span>
        )}
        <div className="seg" role="radiogroup" aria-label="Preview">
          <button className={!playOriginal ? "on" : ""} onClick={() => playOriginal && togglePlayOriginal()} title="Play with cuts applied">
            Edited
          </button>
          <button className={playOriginal ? "on" : ""} onClick={() => !playOriginal && togglePlayOriginal()} title="Play the untouched original">
            Original
          </button>
        </div>
        <select className="speed" value={speed} onChange={(e) => setSpeed(Number(e.target.value))} aria-label="Playback speed" title="Playback speed">
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s}×
            </option>
          ))}
        </select>
        <button className="ghost icon-only sm" onClick={() => setMuted((m) => !m)} aria-label={muted ? "Unmute" : "Mute"} title="Mute (M)">
          <Icon name={muted || volume === 0 ? "mute" : "volume"} size={15} />
        </button>
        <input
          className="vol"
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={muted ? 0 : volume}
          onChange={(e) => {
            setVolume(Number(e.target.value));
            setMuted(false);
          }}
          aria-label="Volume"
        />
        <button className="ghost icon-only sm" onClick={fullscreen} aria-label="Full screen" title="Full screen (F)">
          <Icon name="expand" size={15} />
        </button>
      </div>
    </section>
  );
}
