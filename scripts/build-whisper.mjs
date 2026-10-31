// Builds whisper.cpp's `whisper-cli` for the current OS/arch and copies it to
// apps/desktop/resources/bin/<platform>-<arch>/ where electron-builder picks it up.
// Requires: git, cmake, a C/C++ toolchain (Xcode CLT on macOS, MSVC on Windows).
// Usage: node scripts/build-whisper.mjs
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";

const TAG = process.env.WHISPER_TAG || "v1.7.6";
const root = resolve(import.meta.dirname, "..");
const work = join(tmpdir(), `whisper-${TAG}`);
const sh = (cmd, args, cwd) => execFileSync(cmd, args, { stdio: "inherit", cwd });

if (!existsSync(work)) sh("git", ["clone", "--depth", "1", "--branch", TAG, "https://github.com/ggml-org/whisper.cpp", work]);
const build = join(work, "build");
rmSync(build, { recursive: true, force: true });
// Static build → a single self-contained executable (Metal shaders are embedded on macOS).
sh("cmake", ["-B", build, "-DCMAKE_BUILD_TYPE=Release", "-DBUILD_SHARED_LIBS=OFF", "-DWHISPER_BUILD_TESTS=OFF", "-DWHISPER_BUILD_EXAMPLES=ON"], work);
sh("cmake", ["--build", build, "--config", "Release", "--target", "whisper-cli", "-j", "4"], work);

const exe = process.platform === "win32" ? "whisper-cli.exe" : "whisper-cli";
const candidates = [join(build, "bin", "Release", exe), join(build, "bin", exe)];
const built = candidates.find(existsSync);
if (!built) throw new Error(`whisper-cli not found in ${candidates.join(", ")}`);
const dest = join(root, "apps", "desktop", "resources", "bin", `${process.platform}-${process.arch}`);
mkdirSync(dest, { recursive: true });
cpSync(built, join(dest, exe));
console.log(`whisper-cli → ${join(dest, exe)}`);
