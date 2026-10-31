import type { MediaInfo } from "../project/types.js";
import { run } from "../util/proc.js";

interface FfprobeStream {
  codec_type?: string;
  width?: number;
  height?: number;
  avg_frame_rate?: string;
  r_frame_rate?: string;
  duration?: string;
}
interface FfprobeOutput {
  streams?: FfprobeStream[];
  format?: { duration?: string };
}

function parseRate(r?: string): number {
  if (!r) return 0;
  const [n, d] = r.split("/").map(Number);
  if (!d) return n || 0;
  return n / d;
}

export function parseProbe(path: string, json: FfprobeOutput): MediaInfo {
  const streams = json.streams ?? [];
  const v = streams.find((s) => s.codec_type === "video");
  const a = streams.find((s) => s.codec_type === "audio");
  const duration = Number(json.format?.duration ?? v?.duration ?? a?.duration ?? 0);
  if (!(duration > 0)) throw new Error("Could not read the video's duration. The file may be damaged or not a video.");
  if (!a) throw new Error("This file has no audio track, so there is nothing to transcribe.");
  return {
    path,
    duration,
    hasVideo: !!v,
    hasAudio: !!a,
    width: v?.width ?? 0,
    height: v?.height ?? 0,
    fps: Math.round(parseRate(v?.avg_frame_rate || v?.r_frame_rate) * 1000) / 1000,
  };
}

export async function probe(ffprobe: string, path: string): Promise<MediaInfo> {
  const { stdout } = await run(ffprobe, ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", path]);
  return parseProbe(path, JSON.parse(stdout) as FfprobeOutput);
}
