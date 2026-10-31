import { run } from "../util/proc.js";

/** Peak amplitude (0..1) per bucket; `perSecond` buckets per second of audio. */
export function computePeaks(pcm: Buffer, sampleRate: number, perSecond: number): number[] {
  const samples = Math.floor(pcm.length / 2);
  const size = Math.max(1, Math.floor(sampleRate / perSecond));
  const peaks: number[] = [];
  for (let i = 0; i < samples; i += size) {
    let max = 0;
    const end = Math.min(samples, i + size);
    for (let j = i; j < end; j++) {
      const v = Math.abs(pcm.readInt16LE(j * 2));
      if (v > max) max = v;
    }
    peaks.push(Math.round((max / 32768) * 1000) / 1000);
  }
  return peaks;
}

export async function extractPeaks(ffmpeg: string, input: string, perSecond = 50, signal?: AbortSignal): Promise<number[]> {
  const rate = 8000;
  const { stdoutBuffer } = await run(
    ffmpeg,
    ["-v", "error", "-i", input, "-vn", "-ac", "1", "-ar", String(rate), "-f", "s16le", "-acodec", "pcm_s16le", "pipe:1"],
    { binaryStdout: true, signal },
  );
  return computePeaks(stdoutBuffer, rate, perSecond);
}
