import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { computeLongScreenshotSlices } from '../domain/imageSliceMath.ts';

export interface PickedImageAssetLike {
  uri: string;
  width?: number;
  height?: number;
  base64?: string | null;
}

export interface PreparedImagesResult {
  imagesBase64: string[];
  hadLongScreenshot: boolean;
  previewUri: string;
}

/**
 * Prepares picked photos or scrolling long screenshots for multimodal AI:
 * - Automatically detects tall long screenshots (height/width >= 2.6) and slices them
 *   into crisp overlapping vertical segments so vision LLMs read every line accurately.
 * - Normalizes wide photos to <= 1280px width to keep mobile upload fast and reliable.
 */
export interface PrepareImageOptions {
  /** 课表/网格类图片禁止横向切图，避免切断跨3节/4节的竖向色块或丢失表头星期列 */
  disableSlicing?: boolean;
  maxWidth?: number;
  quality?: number;
}

export async function prepareImagesForAI(
  assets: PickedImageAssetLike[],
  options?: PrepareImageOptions
): Promise<PreparedImagesResult> {
  const imagesBase64: string[] = [];
  let hadLongScreenshot = false;
  const previewUri = assets[0]?.uri ?? '';
  const disableSlicing = Boolean(options?.disableSlicing);
  const maxWidth = options?.maxWidth ?? (disableSlicing ? 1600 : 1080);
  const jpegQuality = options?.quality ?? (disableSlicing ? 0.9 : 0.65);

  for (const asset of assets.slice(0, 5)) {
    const w = asset.width ?? 0;
    const h = asset.height ?? 0;

    if (w > 0 && h > 0) {
      if (!disableSlicing) {
        const plan = computeLongScreenshotSlices(w, h, {
          maxWidth: 960,
          longRatioThreshold: 2.6,
          maxSlices: 4,
        });

        if (plan.isLongScreenshot) {
          hadLongScreenshot = true;
          for (const rect of plan.slices) {
            const out = await manipulateAsync(
              asset.uri,
              [
                { crop: rect },
                ...(w > plan.targetResizeWidth
                  ? [{ resize: { width: plan.targetResizeWidth } }]
                  : []),
              ],
              {
                compress: 0.62,
                format: SaveFormat.JPEG,
                base64: true,
              }
            );
            if (out.base64) {
              imagesBase64.push(out.base64);
            }
          }
          continue;
        }
      }

      if (w > maxWidth || !asset.base64) {
        const out = await manipulateAsync(
          asset.uri,
          w > maxWidth ? [{ resize: { width: maxWidth } }] : [],
          {
            compress: jpegQuality,
            format: SaveFormat.JPEG,
            base64: true,
          }
        );
        if (out.base64) {
          imagesBase64.push(out.base64);
          continue;
        }
      }
    }

    if (asset.base64) {
      imagesBase64.push(asset.base64);
    } else if (asset.uri) {
      const out = await manipulateAsync(asset.uri, [], {
        compress: 0.72,
        format: SaveFormat.JPEG,
        base64: true,
      });
      if (out.base64) {
        imagesBase64.push(out.base64);
      }
    }
  }

  return {
    imagesBase64,
    hadLongScreenshot,
    previewUri,
  };
}
