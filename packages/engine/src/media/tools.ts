/** Absolute paths to bundled binaries; injected by the host app (or tests). */
export interface ToolPaths {
  ffmpeg: string;
  ffprobe: string;
  /** whisper.cpp CLI (`whisper-cli`). */
  whisper: string;
}
