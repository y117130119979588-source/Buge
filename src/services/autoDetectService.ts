import * as Clipboard from 'expo-clipboard';
import * as MediaLibrary from 'expo-media-library';
import * as SecureStore from 'expo-secure-store';

const AUTO_DETECT_PREF_KEY = 'campus_auto_detect_prefs_v1';

export interface AutoDetectPrefs {
  clipboardDetectEnabled: boolean;
  screenshotDetectEnabled: boolean;
}

export const DEFAULT_AUTO_DETECT_PREFS: AutoDetectPrefs = {
  clipboardDetectEnabled: true,
  screenshotDetectEnabled: true,
};

export interface DetectedClipboardCandidate {
  kind: 'clipboard';
  text: string;
  preview: string;
}

export interface DetectedScreenshotCandidate {
  kind: 'screenshot';
  assetId: string;
  uri: string;
  width: number;
  height: number;
  filename: string;
}

export type AutoDetectedCandidate =
  | DetectedClipboardCandidate
  | DetectedScreenshotCandidate;

let lastSeenClipboardText = '';
let lastSeenScreenshotId = '';

const NOTICE_KEYWORD_RE =
  /(作业|实验|报告|考试|测验|答辩|截止|ddl|提交|补交|顺延|改期|调课|停课|补课|会议|例会|组会|讲座|面试|报名|通知|提醒|闹钟|教室|地点|楼|明天|后天|今晚|今天|本周|下周|周[一二三四五六日天]|星期[一二三四五六日天]|\d{1,2}\s*[:：点时]\s*\d{0,2}|\d{1,2}\s*月\s*\d{1,2}\s*[日号])/i;

export function looksLikeScheduleNotice(rawText: string): boolean {
  const text = rawText.trim();
  if (text.length < 4 || text.length > 3000) return false;
  // Ignore pure bare URLs or single tokens
  if (/^https?:\/\/\S+$/i.test(text)) return false;
  return NOTICE_KEYWORD_RE.test(text);
}

export async function loadAutoDetectPrefs(): Promise<AutoDetectPrefs> {
  try {
    const raw = await SecureStore.getItemAsync(AUTO_DETECT_PREF_KEY);
    if (!raw) return DEFAULT_AUTO_DETECT_PREFS;
    const parsed = JSON.parse(raw) as Partial<AutoDetectPrefs>;
    return {
      clipboardDetectEnabled:
        parsed.clipboardDetectEnabled ?? DEFAULT_AUTO_DETECT_PREFS.clipboardDetectEnabled,
      screenshotDetectEnabled:
        parsed.screenshotDetectEnabled ?? DEFAULT_AUTO_DETECT_PREFS.screenshotDetectEnabled,
    };
  } catch {
    return DEFAULT_AUTO_DETECT_PREFS;
  }
}

export async function saveAutoDetectPrefs(
  prefs: AutoDetectPrefs
): Promise<void> {
  try {
    await SecureStore.setItemAsync(AUTO_DETECT_PREF_KEY, JSON.stringify(prefs));
  } catch {
    // Non-fatal
  }
}

export function markClipboardTextSeen(text: string): void {
  lastSeenClipboardText = text.trim();
}

export function markScreenshotSeen(assetId: string): void {
  lastSeenScreenshotId = assetId;
}

export async function checkNewClipboardNotice(): Promise<DetectedClipboardCandidate | null> {
  try {
    const hasStr = await Clipboard.hasStringAsync();
    if (!hasStr) return null;
    const raw = (await Clipboard.getStringAsync()) ?? '';
    const trimmed = raw.trim();
    if (!trimmed || trimmed === lastSeenClipboardText) return null;
    if (!looksLikeScheduleNotice(trimmed)) return null;

    lastSeenClipboardText = trimmed;
    const oneLine = trimmed.replace(/\s+/g, ' ');
    return {
      kind: 'clipboard',
      text: trimmed,
      preview: oneLine.length > 52 ? `${oneLine.slice(0, 52)}...` : oneLine,
    };
  } catch {
    return null;
  }
}

export async function requestScreenshotDetectPermission(): Promise<boolean> {
  try {
    const res = await MediaLibrary.requestPermissionsAsync();
    return Boolean(res.granted);
  } catch {
    return false;
  }
}

export async function checkRecentScreenshot(): Promise<DetectedScreenshotCandidate | null> {
  try {
    const perm = await MediaLibrary.getPermissionsAsync();
    if (!perm.granted) return null;

    const recentAssets = await new MediaLibrary.Query()
      .eq(MediaLibrary.AssetField.MEDIA_TYPE, MediaLibrary.MediaType.IMAGE)
      .orderBy({
        key: MediaLibrary.AssetField.CREATION_TIME,
        ascending: false,
      })
      .limit(4)
      .exe();

    if (!recentAssets || recentAssets.length === 0) return null;

    const nowMs = Date.now();
    for (const asset of recentAssets) {
      if (asset.id === lastSeenScreenshotId) break;

      const info = await asset.getInfo();
      const rawTime = info.creationTime ?? info.modificationTime ?? 0;
      const createdMs = rawTime > 1e12 ? rawTime : rawTime * 1000;
      const ageMs = nowMs - createdMs;

      const filename = info.filename || '最新截图.jpg';
      const uri = info.uri || '';
      const nameAndUri = `${filename} ${uri}`.toLowerCase();
      const isScreenshotName =
        /screenshot|screen_shot|截屏|截图|screenrecord/i.test(nameAndUri);

      // Accept screenshots within 3 minutes, or any fresh photo within 60 seconds
      const isFreshEnough = isScreenshotName
        ? ageMs >= -10_000 && ageMs <= 3 * 60 * 1000
        : ageMs >= -10_000 && ageMs <= 60 * 1000;

      if (!isFreshEnough || !uri) continue;

      lastSeenScreenshotId = asset.id;
      return {
        kind: 'screenshot',
        assetId: asset.id,
        uri,
        width: info.width ?? 0,
        height: info.height ?? 0,
        filename,
      };
    }
    return null;
  } catch {
    return null;
  }
}
