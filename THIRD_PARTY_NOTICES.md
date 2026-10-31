# Third-party notices

AI Video Editor includes or downloads the following third-party software. This file ships with the installer.

| Component                                                                          | Used for                                  | License                                               |
| ---------------------------------------------------------------------------------- | ----------------------------------------- | ----------------------------------------------------- |
| [FFmpeg](https://ffmpeg.org) (via `ffmpeg-static`, `ffprobe-static`)               | Reading, cutting and encoding video/audio | **GPL-3.0** builds (include libx264). See note below. |
| [whisper.cpp](https://github.com/ggml-org/whisper.cpp)                             | On-device speech recognition              | MIT                                                   |
| OpenAI Whisper model weights (ggml format, downloaded on first run)                | Speech recognition model                  | MIT                                                   |
| [Electron](https://www.electronjs.org)                                             | Desktop application shell                 | MIT                                                   |
| [React](https://react.dev)                                                         | User interface                            | MIT                                                   |
| [Anthropic TypeScript SDK](https://github.com/anthropics/anthropic-sdk-typescript) | Talking to Claude                         | MIT                                                   |
| [Zod](https://zod.dev)                                                             | Data validation                           | MIT                                                   |
| [Zustand](https://github.com/pmndrs/zustand)                                       | UI state                                  | MIT                                                   |
| [IBM Plex Sans / Mono](https://github.com/IBM/plex)                                | Interface typefaces                       | SIL Open Font License 1.1                             |
| [Instrument Serif](https://github.com/Instrument/instrument-serif)                 | Display typeface                          | SIL Open Font License 1.1                             |

## FFmpeg (GPL)

The bundled `ffmpeg` and `ffprobe` executables are separate programs that this app runs as child processes;
they are not linked into the app. They are distributed under the GNU General Public License v3. Their license texts
are installed next to the binaries (`ffmpeg.LICENSE`, and the `LICENSE` file of `ffprobe-static`).

If you distribute this app (for example, selling it with a course), the GPL requires that you also make the
corresponding FFmpeg source code available to recipients, for example by linking to the exact FFmpeg source release
used by the bundled build. **Have this reviewed by someone qualified before selling.** An alternative is to bundle an
LGPL-only FFmpeg build (without libx264) and encode with a different H.264 encoder.
