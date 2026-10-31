// electron-builder configuration. Run: npx electron-builder --config electron-builder.config.cjs --win|--mac
/** Each platform ships only its own ffprobe binary. A platform-level `files` replaces the top-level one. */
const files = (otherPlatforms) => [
  "out/**",
  "package.json",
  "!**/node_modules/ffprobe-static/bin/*/ia32/**",
  `!**/node_modules/ffprobe-static/bin/{${otherPlatforms}}/**`,
];

/** @type {import("electron-builder").Configuration} */
module.exports = {
  electronVersion: "38.2.0",
  appId: "com.aivideoeditor.app",
  productName: "AI Video Editor",
  executableName: "ai-video-editor",
  copyright: `Copyright © ${new Date().getFullYear()}`,
  directories: { output: "release", buildResources: "build" },
  asarUnpack: ["**/node_modules/ffmpeg-static/**", "**/node_modules/ffprobe-static/**"],
  extraResources: [
    { from: "../../THIRD_PARTY_NOTICES.md", to: "THIRD_PARTY_NOTICES.md" },
    // whisper-cli for the target platform, placed by scripts/build-whisper.mjs
    { from: "resources/bin/${platform}-${arch}", to: "bin/${platform}-${arch}", filter: ["**/*"] },
  ],
  win: { files: files("darwin,linux"), target: [{ target: "nsis", arch: ["x64"] }] },
  nsis: { oneClick: false, allowToChangeInstallationDirectory: true, shortcutName: "AI Video Editor" },
  mac: {
    files: files("win32,linux"),
    target: [{ target: "dmg", arch: ["arm64", "x64"] }],
    category: "public.app-category.video",
    hardenedRuntime: true,
  },
  linux: { files: files("win32,darwin"), target: ["AppImage"], category: "AudioVideo" },
};
