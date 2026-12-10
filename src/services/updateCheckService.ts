import * as SecureStore from 'expo-secure-store';

const GITHUB_REPO_STORE_KEY = 'campus_github_repo_v1';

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

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  let resp: Response;
  try {
    resp = await fetch(
      `https://api.github.com/repos/${repo}/releases/latest`,
      {
        headers: {
          Accept: 'application/vnd.github+json',
        },
        signal: controller.signal,
      }
    );
  } catch {
    throw new Error(
      '连接 GitHub 超时，请检查网络（或在手机浏览器直接打开你的 GitHub Releases 页面下载）'
    );
  } finally {
    clearTimeout(timeout);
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

  return {
    hasUpdate:
      CURRENT_BUILD_NUMBER === 0 || latestBuildNumber > CURRENT_BUILD_NUMBER,
    latestTag,
    latestBuildNumber,
    releaseTitle: data.name || latestTag,
    releaseNotes: (data.body || '').trim(),
    apkDownloadUrl: safeApkDownloadUrl,
    releasePageUrl: safeReleasePageUrl,
  };
}
