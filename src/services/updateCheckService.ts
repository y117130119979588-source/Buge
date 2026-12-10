import { Linking, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as IntentLauncher from 'expo-intent-launcher';
import { File, Paths } from 'expo-file-system';

const GITHUB_REPO_STORE_KEY = 'campus_github_repo_v1';
const DOMESTIC_GH_MIRRORS = [
  'https://ghfast.top/',
  'https://gh-proxy.com/',
];

export const CURRENT_BUILD_NUMBER = Number(
  process.env.EXPO_PUBLIC_BUILD_NUMBER || '0'
);

export const DEFAULT_GITHUB_REPO = (
  process.env.EXPO_PUBLIC_GITHUB_REPO || 'y117130119979588-source/Buge'
).trim();

export async function loadSavedGithubRepo(): Promise<string> {
  try {
    const saved = await SecureStore.getItemAsync(GITHUB_REPO_STORE_KEY);
    if (saved && saved.trim()) return saved.trim();
  } catch {}
  return DEFAULT_GITHUB_REPO;
}

export async function saveGithubRepo(repo: string): Promise<string> {
  const cleaned = repo
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  try {
    await SecureStore.setItemAsync(GITHUB_REPO_STORE_KEY, cleaned);
  } catch {}
  return cleaned;
}

export interface GithubUpdateCheckResult {
  hasUpdate: boolean;
  latestTag: string;
  latestBuildNumber: number;
  releaseTitle: string;
  releaseNotes: string;
  apkDownloadUrl: string;
  acceleratedApkUrls: string[];
  releasePageUrl: string;
}

function parseBuildNumberFromTag(tag: string): number {
  const m = /(\d+)\s*$/.exec(tag.trim());
  return m ? Number(m[1]) : 0;
}

export async function checkGithubLatestRelease(
  repoInput: string
): Promise<GithubUpdateCheckResult> {
  const repo = repoInput
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');

  if (!/^[^/\s]+\/[^/\s]+$/.test(repo)) {
    throw new Error('请填写正确的 GitHub 仓库名，格式如：你的用户名/campus-ddl');
  }

  const apiUrl = `https://api.github.com/repos/${repo}/releases/latest`;
  const candidateApiUrls = [
    apiUrl,
    ...DOMESTIC_GH_MIRRORS.map((prefix) => `${prefix}${apiUrl}`),
  ];

  let resp: Response | null = null;
  for (const url of candidateApiUrls) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const r = await fetch(url, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'BugeApp',
        },
        signal: controller.signal,
      });
      if (r.ok || r.status === 404) {
        resp = r;
        break;
      }
      resp = r;
    } catch {
      // Try next mirror
    } finally {
      clearTimeout(timeout);
    }
  }

  // Fallback when api.github.com returns 403 (shared VPN/campus IP rate limit) or fails:
  // Fetch the web releases/latest redirect page which has no 60/hr API rate limit.
  if (!resp || resp.status === 403 || !resp.ok) {
    const webLatestUrl = `https://github.com/${repo}/releases/latest`;
    const webCandidates = [
      webLatestUrl,
      ...DOMESTIC_GH_MIRRORS.map((prefix) => `${prefix}${webLatestUrl}`),
    ];
    for (const wUrl of webCandidates) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      try {
        const wr = await fetch(wUrl, {
          headers: { 'User-Agent': 'BugeApp' },
          signal: controller.signal,
        });
        if (!wr.ok) continue;
        const finalUrl = wr.url || '';
        const tagFromUrl = /\/releases\/tag\/([^/?#]+)/i.exec(finalUrl)?.[1];
        let latestTag = tagFromUrl ? decodeURIComponent(tagFromUrl) : '';
        if (!latestTag) {
          const html = await wr.text();
          const m = /\/releases\/tag\/(v\d+\.\d+\.\d+)/i.exec(html);
          if (m?.[1]) latestTag = m[1];
        }
        if (latestTag) {
          const latestBuildNumber = parseBuildNumberFromTag(latestTag);
          const directApk = `https://github.com/${repo}/releases/download/${latestTag}/buge-${latestTag}.apk`;
          return {
            hasUpdate:
              CURRENT_BUILD_NUMBER === 0 ||
              latestBuildNumber > CURRENT_BUILD_NUMBER,
            latestTag,
            latestBuildNumber,
            releaseTitle: `不鸽 ${latestTag}`,
            releaseNotes: '已通过防限流通道检测到最新版本，点击下方直接国内加速覆盖更新（本地数据全保留）。',
            apkDownloadUrl: directApk,
            acceleratedApkUrls: [
              ...DOMESTIC_GH_MIRRORS.map((p) => `${p}${directApk}`),
              directApk,
            ],
            releasePageUrl: `https://github.com/${repo}/releases/tag/${latestTag}`,
          };
        }
      } catch {
        // Try next candidate
      } finally {
        clearTimeout(timeout);
      }
    }
  }

  if (!resp) {
    throw new Error(
      '连接 GitHub 及国内加速通道均超时，请检查手机网络后重试'
    );
  }

  if (resp.status === 404) {
    throw new Error(
      '未找到 Release 版本（可能是仓库设为私有，或尚未触发过 GitHub Actions 编译）'
    );
  }
  if (!resp.ok) {
    throw new Error(`查询更新失败 (HTTP ${resp.status})`);
  }

  const data = (await resp.json()) as {
    tag_name?: string;
    name?: string;
    body?: string;
    html_url?: string;
    assets?: Array<{ name?: string; browser_download_url?: string }>;
  };

  const latestTag = data.tag_name ?? 'latest';
  const latestBuildNumber = parseBuildNumberFromTag(latestTag);
  const apkAsset = (data.assets ?? []).find((a) =>
    (a.name ?? '').toLowerCase().endsWith('.apk')
  );

  const rawApkUrl = apkAsset?.browser_download_url || data.html_url || '';
  const isTrustedGithubHttpsUrl = (u: string) =>
    /^https:\/\/(github\.com|objects\.githubusercontent\.com|release-assets\.githubusercontent\.com)\//i.test(
      u
    );
  const safeApkDownloadUrl = isTrustedGithubHttpsUrl(rawApkUrl)
    ? rawApkUrl
    : `https://github.com/${repo}/releases/latest`;
  const safeReleasePageUrl =
    data.html_url && isTrustedGithubHttpsUrl(data.html_url)
      ? data.html_url
      : `https://github.com/${repo}/releases/latest`;

  const acceleratedApkUrls = safeApkDownloadUrl.endsWith('.apk')
    ? [
        ...DOMESTIC_GH_MIRRORS.map((p) => `${p}${safeApkDownloadUrl}`),
        safeApkDownloadUrl,
      ]
    : [safeApkDownloadUrl];

  return {
    hasUpdate:
      CURRENT_BUILD_NUMBER === 0 || latestBuildNumber > CURRENT_BUILD_NUMBER,
    latestTag,
    latestBuildNumber,
    releaseTitle: data.name || latestTag,
    releaseNotes: (data.body || '').trim(),
    apkDownloadUrl: safeApkDownloadUrl,
    acceleratedApkUrls,
    releasePageUrl: safeReleasePageUrl,
  };
}

export type UpdateDownloadChannel = 'domestic' | 'global';

/**
 * Downloads the APK directly inside the app via user-selected channel
 * ('domestic' = domestic GitHub mirrors first, 'global' = GitHub direct first)
 * and immediately opens Android's native PackageInstaller ("更新 不鸽").
 * Android enforces APK signature verification on overwrite install so mirrors cannot tamper.
 */
export async function downloadAndInstallApkInApp(
  update: GithubUpdateCheckResult,
  onStatus?: (statusText: string) => void,
  channel: UpdateDownloadChannel = 'domestic'
): Promise<void> {
  if (Platform.OS !== 'android') {
    await Linking.openURL(update.releasePageUrl);
    return;
  }

  const domesticMirrors = (update.acceleratedApkUrls ?? []).filter(
    (u) => u && u !== update.apkDownloadUrl
  );
  const directUrl = update.apkDownloadUrl;
  const urls =
    channel === 'global'
      ? Array.from(new Set([directUrl, ...domesticMirrors].filter(Boolean)))
      : Array.from(new Set([...domesticMirrors, directUrl].filter(Boolean)));

  const safeTag = update.latestTag.replace(/[^\w.\-]/g, '_') || 'latest';
  const destFile = new File(Paths.cache, `buge_update_${safeTag}.apk`);

  let downloaded: File | null = null;
  for (let i = 0; i < urls.length; i += 1) {
    const url = urls[i];
    const isMirror = url !== directUrl;
    onStatus?.(
      isMirror
        ? `正在通过国内加速通道下载安装包（免梯子）...`
        : '正在通过国外 GitHub 官方直连通道下载...'
    );
    try {
      if (destFile.exists) {
        destFile.delete();
      }
      const res = await File.downloadFileAsync(url, destFile, {
        idempotent: true,
      });
      // Sanity check: a real React Native APK is always > 5 MB (reject HTML error pages from mirrors)
      if (res.exists && typeof res.size === 'number' && res.size > 5 * 1024 * 1024) {
        downloaded = res;
        break;
      }
    } catch {
      // Automatically fall through to fallback channel
    }
  }

  if (!downloaded) {
    onStatus?.('内置下载暂不可用，正在打开对应下载链接...');
    await Linking.openURL(urls[0] || update.apkDownloadUrl);
    return;
  }

  onStatus?.('下载完成，正在拉起系统更新界面...');
  try {
    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
      data: downloaded.contentUri,
      flags: 1 | 268435456, // FLAG_GRANT_READ_URI_PERMISSION | FLAG_ACTIVITY_NEW_TASK
      type: 'application/vnd.android.package-archive',
    });
  } catch {
    // Fallback to browser if running inside Expo Go without REQUEST_INSTALL_PACKAGES
    await Linking.openURL(urls[0] || update.apkDownloadUrl);
  }
}
