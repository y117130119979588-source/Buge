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
export async function prepareImagesForAI(
  assets: PickedImageAssetLike[]
): Promise<PreparedImagesResult> {
  const imagesBase64: string[] = [];
  let hadLongScreenshot = false;
  const previewUri = assets[0]?.uri ?? '';

  for (const asset of assets.slice(0, 5)) {
    const w = asset.width ?? 0;
    const h = asset.height ?? 0;

    if (w > 0 && h > 0) {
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

      if (w > 1080 || !asset.base64) {
        const out = await manipulateAsync(
          asset.uri,
          w > 1080 ? [{ resize: { width: 1080 } }] : [],
          {
            compress: 0.65,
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
