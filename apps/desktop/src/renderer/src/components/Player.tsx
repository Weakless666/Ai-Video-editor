import { useEffect, useRef, useState } from "react";
import { keepSegments, outputDuration, skipTarget } from "@ave/engine/core";
import { setTime, useStore } from "../store";
import { clock, toOutputTime } from "../format";
import { Icon } from "./Icon";

/** Plays the source video and skips cut regions live, so you hear the edit. */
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
  const saved = duration - outDur;
  const media = {
    src: opened.mediaUrl,
    onPlay: () => setPlaying(true),
    onPause: () => setPlaying(false),
    onSeeked: (e: React.SyntheticEvent<HTMLMediaElement>) => setTime(e.currentTarget.currentTime),
  };

  return (
    <section className="stage">
      <div className="video-wrap" onClick={toggle}>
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
        <button className="play" onClick={toggle} aria-label={playing ? "Pause" : "Play"} title="Play / pause (Space)">
          <Icon name={playing ? "pause" : "play"} size={15} />
        </button>
        <div className="timecode">
          {clock(toOutputTime(time, segs))} <span>/ {clock(outDur)}</span>
        </div>
        <div className="grow" />
        {saved > 0.5 ? (
          <span className="tag cut mono" title={`Original length ${clock(duration)}`}>
            −{clock(saved)} cut · {Math.round((saved / duration) * 100)}%
          </span>
        ) : (
          <span className="faint">Original {clock(duration)}</span>
        )}
      </div>
    </section>
  );
}
