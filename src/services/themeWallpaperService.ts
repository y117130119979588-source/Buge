import * as ImagePicker from 'expo-image-picker';
import { Directory, File, Paths } from 'expo-file-system';
import type { AIProviderConfig } from '../domain/types.ts';

function ensureBannerDir(): Directory {
  const dir = new Directory(Paths.document, 'theme_banners');
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

function base64ToUint8Array(base64: string): Uint8Array {
  const cleaned = base64.replace(/^data:[^;]+;base64,/, '').replace(/\s/g, '');
  const binary = atob(cleaned);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function pickCustomWallpaperFromGallery(): Promise<string | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    throw new Error('需要相册权限才能选择自定义主题横幅');
  }

  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [16, 9],
    quality: 0.85,
  });

  if (picked.canceled || !picked.assets || picked.assets.length === 0) {
    return null;
  }

  const asset = picked.assets[0];
  const dir = ensureBannerDir();
  const dest = new File(dir, `custom_gallery_${Date.now()}.jpg`);
  try {
    const src = new File(asset.uri);
    await src.copy(dest);
    return dest.uri;
  } catch {
    return asset.uri;
  }
}

export function resolveGeminiApiKey(config: AIProviderConfig): string {
  if (config.presetId === 'gemini' && config.apiKey.trim()) {
    return config.apiKey.trim();
  }
  const savedGemini = config.profiles?.gemini?.apiKey?.trim();
  if (savedGemini) return savedGemini;
  if (/generativelanguage\.googleapis\.com/i.test(config.baseUrl) && config.apiKey.trim()) {
    return config.apiKey.trim();
  }
  return '';
}

function extractBase64FromInteractions(data: Record<string, unknown>): {
  base64: string;
  mimeType: string;
} | null {
  const outputImage = data.output_image as
    | { data?: string; mime_type?: string }
    | undefined;
  if (outputImage?.data) {
    return {
      base64: outputImage.data,
      mimeType: outputImage.mime_type || 'image/png',
    };
  }
  const outputs = Array.isArray(data.outputs)
    ? (data.outputs as Array<Record<string, unknown>>)
    : [];
  for (let i = outputs.length - 1; i >= 0; i -= 1) {
    const item = outputs[i];
    if (item && item.type === 'image' && typeof item.data === 'string' && item.data) {
      return {
        base64: item.data,
        mimeType:
          typeof item.mime_type === 'string' ? item.mime_type : 'image/png',
      };
    }
  }
  return null;
}

function extractBase64FromGenerateContent(data: Record<string, unknown>): {
  base64: string;
  mimeType: string;
} | null {
  const candidates = Array.isArray(data.candidates)
    ? (data.candidates as Array<Record<string, unknown>>)
    : [];
  for (const cand of candidates) {
    const content = cand?.content as
      | { parts?: Array<Record<string, unknown>> }
      | undefined;
    const parts = Array.isArray(content?.parts) ? content.parts : [];
    for (const part of parts) {
      const inlineData = (part.inlineData ?? part.inline_data) as
        | { data?: string; mimeType?: string; mime_type?: string }
        | undefined;
      if (inlineData?.data) {
        return {
          base64: inlineData.data,
          mimeType:
            inlineData.mimeType || inlineData.mime_type || 'image/png',
        };
      }
    }
  }
  return null;
}

export async function generateWallpaperWithNanoBanana(
  userPrompt: string,
  geminiApiKey: string
): Promise<string> {
  const key = geminiApiKey.trim();
  if (!key) {
    throw new Error('MISSING_GEMINI_KEY');
  }

  const styledPrompt = `Create a wide 16:9 minimalist mobile app hero banner background wallpaper inspired by: "${userPrompt.trim()}". Use rich, cohesive aesthetic colors with soft lighting and enough depth/contrast so crisp white overlay UI text stays clearly legible. Clean composition, NO text, NO letters, NO numbers, NO watermarks.`;

  let extracted: { base64: string; mimeType: string } | null = null;
  let lastError = '生成失败，请检查网络（Google AI Studio 需开启梯子）或 Key 额度';

  // Primary: Official Gemini Interactions API with Nano Banana 2.1
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);
    try {
      const resp = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/interactions',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': key,
            'Api-Revision': '2026-05-20',
          },
          body: JSON.stringify({
            model: 'gemini-nano-banana-2.1',
            input: [{ type: 'text', text: styledPrompt }],
          }),
          signal: controller.signal,
        }
      );
      if (resp.ok) {
        const json = (await resp.json()) as Record<string, unknown>;
        extracted = extractBase64FromInteractions(json);
      } else {
        const errText = await resp.text().catch(() => '');
        lastError = `Nano Banana 返回 HTTP ${resp.status}${errText ? `: ${errText.slice(0, 120)}` : ''}`;
      }
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    lastError = err instanceof Error ? err.message : lastError;
  }

  // Fallback: generateContent with gemini-2.5-flash-image
  if (!extracted) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent?key=${encodeURIComponent(key)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: styledPrompt }] }],
            generationConfig: {
              responseModalities: ['IMAGE'],
            },
          }),
          signal: controller.signal,
        }
      );
      if (resp.ok) {
        const json = (await resp.json()) as Record<string, unknown>;
        extracted = extractBase64FromGenerateContent(json);
      } else {
        const errText = await resp.text().catch(() => '');
        lastError = `Nano Banana 接口返回 HTTP ${resp.status}${errText ? `: ${errText.slice(0, 120)}` : ''}`;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  if (!extracted?.base64) {
    throw new Error(lastError);
  }

  const ext = extracted.mimeType.includes('jpeg') || extracted.mimeType.includes('jpg')
    ? 'jpg'
    : 'png';
  const dir = ensureBannerDir();
  const dest = new File(dir, `nano_banana_${Date.now()}.${ext}`);
  await dest.write(base64ToUint8Array(extracted.base64));
  return dest.uri;
}
