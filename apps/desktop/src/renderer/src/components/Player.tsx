import { useEffect, useRef, useState } from "react";
import { outputDuration, skipTarget } from "@ave/engine/core";
import { setTime, useStore } from "../store";
import { clock, toOutputTime } from "../format";
import { keepSegments } from "@ave/engine/core";

/** Source-video player that skips cut regions live, so you hear the edit. */
export function Player({ videoRef }: { videoRef: React.RefObject<HTMLVideoElement | null> }) {
  const opened = useStore((s) => s.opened)!;
  const project = useStore((s) => s.project)!;
  const seekReq = useStore((s) => s.seekReq);
  const time = useStore((s) => s.time);
  const [playing, setPlaying] = useState(false);
  const stateRef = useRef({ edl: project.edl, preview: useStore.getState().preview });
  stateRef.current.edl = project.edl;
  useEffect(() => useStore.subscribe((s) => (stateRef.current.preview = s.preview)), []);

  const duration = project.media.duration;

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
        const { edl, preview } = stateRef.current;
        if (preview && t >= preview.stopAt) {
          v.pause();
          useStore.setState({ preview: null });
        } else if (preview && t >= preview.skip.start && t < preview.skip.end) {
          v.currentTime = preview.skip.end;
        } else {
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

  const segs = keepSegments(project.edl, duration);
  const outDur = outputDuration(project.edl, duration);

  return (
    <div className="stage">
      <div className="video-wrap" onClick={toggle}>
        {project.media.hasVideo ? (
          <video
            ref={videoRef}
            src={opened.mediaUrl}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onSeeked={(e) => setTime(e.currentTarget.currentTime)}
          />
        ) : (
          <>
            <div className="muted" style={{ fontSize: 40 }}>🎙</div>
            <audio ref={videoRef as React.RefObject<HTMLAudioElement>} src={opened.mediaUrl} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
          </>
        )}
      </div>
      <div className="vcontrols">
        <button className="primary" onClick={toggle} title="Play / pause (Space)" style={{ width: 44, justifyContent: "center" }}>
          {playing ? "❚❚" : "▶"}
        </button>
        <span style={{ fontVariantNumeric: "tabular-nums" }}>
          {clock(toOutputTime(time, segs))} / {clock(outDur)}
        </span>
        <span className="faint">edited · original {clock(duration)}</span>
        <div className="grow" />
        {outDur < duration - 0.5 && <span className="pill ok">−{clock(duration - outDur)} removed</span>}
        <span className="faint">
          <kbd>Space</kbd> play · <kbd>J</kbd>/<kbd>L</kbd> ±5s
        </span>
      </div>
    </div>
  );
}
