import type { StudyResource } from './types.ts';

export type ResourcePreviewKind = 'image' | 'text' | 'pdf' | 'web' | 'external';

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i;
const PDF_EXT_RE = /\.pdf$/i;
const TEXT_EXT_RE =
  /\.(txt|md|markdown|csv|json|xml|html?|log|py|js|jsx|ts|tsx|c|cc|cpp|h|hpp|java|kt|go|rs|sql|ya?ml|ini|conf|sh|bat|ps1|tex)$/i;

export function classifyResourcePreview(
  item: Pick<StudyResource, 'title' | 'sourceType' | 'uriOrUrl' | 'mimeType'>
): ResourcePreviewKind {
  if (item.sourceType === 'google_drive' || item.sourceType === 'web_link') {
    return 'web';
  }

  const mime = (item.mimeType || '').toLowerCase();
  const title = item.title || '';
  const uri = item.uriOrUrl || '';

  if (mime.startsWith('image/') || IMAGE_EXT_RE.test(title) || IMAGE_EXT_RE.test(uri)) {
    return 'image';
  }

  if (mime === 'application/pdf' || PDF_EXT_RE.test(title) || PDF_EXT_RE.test(uri)) {
    return 'pdf';
  }

  if (
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    mime === 'application/xml' ||
    TEXT_EXT_RE.test(title) ||
    TEXT_EXT_RE.test(uri)
  ) {
    return 'text';
  }

  return 'external';
}

export function isCodeLikeFilename(title: string): boolean {
  return /\.(json|xml|html?|py|js|jsx|ts|tsx|c|cc|cpp|h|hpp|java|kt|go|rs|sql|ya?ml|sh|bat|ps1|tex)$/i.test(
    title
  );
}

export function parseTagsInput(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[,，、\s]+/)
        .map((t) => t.trim())
        .filter(Boolean)
    )
  ).slice(0, 6);
}

/**
 * Infers a Chinese university semester label like "2026秋" or "2027春" from a date/ISO string.
 * Aug–Dec -> YYYY秋; Jan -> (YYYY-1)秋; Feb–Jul -> YYYY春.
 */
export function inferSemesterLabel(dateOrIso?: string | Date): string {
  let d: Date;
  if (dateOrIso instanceof Date) {
    d = dateOrIso;
  } else if (typeof dateOrIso === 'string' && dateOrIso.trim()) {
    d = new Date(dateOrIso.trim());
  } else {
    d = new Date();
  }
  if (Number.isNaN(d.getTime())) {
    d = new Date();
  }
  const year = d.getFullYear();
  const month = d.getMonth() + 1; // 1..12
  if (month >= 8) return `${year}秋`;
  if (month === 1) return `${year - 1}秋`;
  return `${year}春`;
}

export function getResourceSemesterLabel(
  item: Pick<StudyResource, 'semesterLabel' | 'createdAt'>,
  fallbackDate?: string
): string {
  const explicit = (item.semesterLabel ?? '').trim();
  if (explicit) return explicit;
  return inferSemesterLabel(item.createdAt || fallbackDate);
}

export function buildSemesterPresets(currentSemesterLabel: string): string[] {
  const presets = [
    currentSemesterLabel,
    '2026秋',
    '2027春',
    '2026春',
    '2025秋',
    '大一上',
    '大一下',
    '大二上',
    '大二下',
    '大三上',
    '大三下',
    '考研/考证',
  ];
  return Array.from(new Set(presets.filter(Boolean)));
}
