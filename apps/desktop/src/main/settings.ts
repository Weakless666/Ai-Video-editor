import { safeStorage } from "electron";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { settingsFile } from "./paths";
import type { EditableSettings, PublicSettings } from "../shared/api";

interface StoredSettings extends EditableSettings {
  /** base64 of safeStorage-encrypted key (or plain text when encryption is unavailable). */
  apiKey: string | null;
  keyEncrypted: boolean;
}

const DEFAULTS: StoredSettings = {
  apiKey: null,
  keyEncrypted: false,
  aiQuality: "standard",
  modelQuality: "balanced",
  language: "auto",
  silenceMinGap: 0.7,
  setupDone: false,
};

let cache: StoredSettings | null = null;

async function load(): Promise<StoredSettings> {
  if (cache) return cache;
  try {
    cache = { ...DEFAULTS, ...JSON.parse(await readFile(settingsFile(), "utf8")) };
  } catch {
    cache = { ...DEFAULTS };
  }
  return cache!;
}

async function persist(s: StoredSettings) {
  cache = s;
  const f = settingsFile();
  await mkdir(dirname(f), { recursive: true });
  await writeFile(f + ".tmp", JSON.stringify(s, null, 2), "utf8");
  await rename(f + ".tmp", f);
}

export async function getApiKey(): Promise<string | null> {
  const s = await load();
  if (!s.apiKey) return null;
  if (!s.keyEncrypted) return s.apiKey;
  try {
    return safeStorage.decryptString(Buffer.from(s.apiKey, "base64"));
  } catch {
    return null; // keychain changed (e.g. new OS user) → ask for the key again
  }
}

export async function getPublic(): Promise<PublicSettings> {
  const s = await load();
  const key = await getApiKey();
  return {
    hasApiKey: !!key,
    apiKeyHint: key ? key.slice(-4) : null,
    keyEncrypted: s.keyEncrypted,
    aiQuality: s.aiQuality,
    modelQuality: s.modelQuality,
    language: s.language,
    silenceMinGap: s.silenceMinGap,
    setupDone: s.setupDone,
  };
}

export async function getSettings(): Promise<StoredSettings> {
  return load();
}

export async function updateSettings(patch: Partial<EditableSettings>): Promise<PublicSettings> {
  const s = await load();
  const allowed: (keyof EditableSettings)[] = ["aiQuality", "modelQuality", "language", "silenceMinGap", "setupDone"];
  const next = { ...s };
  for (const k of allowed) if (patch[k] !== undefined) (next as Record<string, unknown>)[k] = patch[k];
  next.silenceMinGap = Math.min(3, Math.max(0.3, Number(next.silenceMinGap) || 0.7));
  await persist(next);
  return getPublic();
}

export async function storeApiKey(key: string | null): Promise<void> {
  const s = await load();
  if (!key) return persist({ ...s, apiKey: null, keyEncrypted: false });
  if (safeStorage.isEncryptionAvailable()) {
    await persist({ ...s, apiKey: safeStorage.encryptString(key).toString("base64"), keyEncrypted: true });
  } else {
    await persist({ ...s, apiKey: key, keyEncrypted: false });
  }
}
