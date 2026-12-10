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
