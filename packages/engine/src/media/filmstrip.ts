import { run } from "../util/proc.js";

/** A horizontal sprite of evenly spaced frames, drawn under the timeline. */
export interface Filmstrip {
  /** File name of the sprite (JPEG), relative to the project folder. */
  file: string;
  count: number;
  /** Seconds between frames. */
  interval: number;
  tileWidth: number;
  tileHeight: number;
}

export const TILE_W = 96;
export const TILE_H = 54;
export const MAX_FRAMES = 240;

/** About one frame per second for short clips, capped at MAX_FRAMES for long ones. */
export function planFilmstrip(duration: number): { count: number; interval: number } {
  const count = Math.max(1, Math.min(MAX_FRAMES, Math.ceil(duration)));
  return { count, interval: duration / count };
}

/** Above this length, decode keyframes only: approximate frames, but seconds instead of minutes for long 4K files. */
export const KEYFRAME_MODE_ABOVE = 120;

/**
 * Samples evenly spaced frames, letterboxes each to a fixed tile and tiles them into one row.
 * `tpad` clones the last frame to the full duration so the row always fills, even for files
 * with very few keyframes or a short video stream.
 */
export async function extractFilmstrip(ffmpeg: string, input: string, duration: number, outPath: string, signal?: AbortSignal): Promise<Filmstrip> {
  const { count, interval } = planFilmstrip(duration);
  const vf = [
    `tpad=stop_mode=clone:stop_duration=${Math.ceil(duration + interval)}`,
    `fps=1/${interval.toFixed(4)}`,
    `scale=${TILE_W}:${TILE_H}:force_original_aspect_ratio=decrease`,
    `pad=${TILE_W}:${TILE_H}:(ow-iw)/2:(oh-ih)/2:color=black`,
    `tile=${count}x1`,
  ].join(",");
  const fast = duration > KEYFRAME_MODE_ABOVE ? ["-skip_frame", "nokey"] : [];
  await run(ffmpeg, ["-y", "-v", "error", ...fast, "-i", input, "-an", "-vf", vf, "-frames:v", "1", "-q:v", "5", outPath], { signal });
  return { file: outPath.split(/[\\/]/).pop()!, count, interval, tileWidth: TILE_W, tileHeight: TILE_H };
}
