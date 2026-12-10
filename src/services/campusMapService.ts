import { Linking, Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as SecureStore from 'expo-secure-store';
import { Directory, File, Paths } from 'expo-file-system';
import type { CampusLandmark } from '../domain/campusMapData.ts';

const CAMPUS_MAP_IMAGE_KEY = 'campus_nbu_map_image_v1';
const CAMPUS_CUSTOM_LANDMARKS_KEY = 'campus_nbu_custom_landmarks_v1';

export async function loadSavedCampusMapUri(): Promise<string | null> {
  try {
    const uri = await SecureStore.getItemAsync(CAMPUS_MAP_IMAGE_KEY);
    if (!uri) return null;
    const f = new File(uri);
    return f.exists ? uri : null;
  } catch {
    return null;
  }
}

export async function pickAndSaveCampusMapImage(): Promise<string | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    throw new Error('需要相册权限才能导入宁波大学高清校园地图');
  }
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.95,
  });
  if (picked.canceled || !picked.assets || picked.assets.length === 0) {
    return null;
  }

  const asset = picked.assets[0];
  const dir = new Directory(Paths.document, 'campus_map');
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  const dest = new File(dir, `nbu_campus_map_${Date.now()}.jpg`);
  let finalUri = asset.uri;
  try {
    const src = new File(asset.uri);
    await src.copy(dest);
    finalUri = dest.uri;
  } catch {
    // Keep original URI if copy fails
  }
  await SecureStore.setItemAsync(CAMPUS_MAP_IMAGE_KEY, finalUri);
  return finalUri;
}

export async function clearSavedCampusMapImage(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(CAMPUS_MAP_IMAGE_KEY);
  } catch {
    // Non-fatal
  }
}

export async function loadCustomCampusLandmarks(): Promise<CampusLandmark[]> {
  try {
    const raw = await SecureStore.getItemAsync(CAMPUS_CUSTOM_LANDMARKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CampusLandmark[]) : [];
  } catch {
    return [];
  }
}

export async function saveCustomCampusLandmarks(
  list: CampusLandmark[]
): Promise<void> {
  try {
    await SecureStore.setItemAsync(
      CAMPUS_CUSTOM_LANDMARKS_KEY,
      JSON.stringify(list)
    );
  } catch {
    // Non-fatal
  }
}

export async function openCampusWalkingNavigation(
  query: string
): Promise<void> {
  const encoded = encodeURIComponent(query.trim() || '宁波大学');

  if (Platform.OS === 'android') {
    const amapApp = `amapuri://poi?sourceApplication=Buge&keywords=${encoded}`;
    const baiduApp = `baidumap://map/geocoder?address=${encoded}&src=com.campus.ddlassistant`;
    try {
      if (await Linking.canOpenURL(amapApp)) {
        await Linking.openURL(amapApp);
        return;
      }
    } catch {}
    try {
      if (await Linking.canOpenURL(baiduApp)) {
        await Linking.openURL(baiduApp);
        return;
      }
    } catch {}
  } else if (Platform.OS === 'ios') {
    const amapIos = `iosamap://poi?sourceApplication=Buge&name=${encoded}`;
    try {
      if (await Linking.canOpenURL(amapIos)) {
        await Linking.openURL(amapIos);
        return;
      }
    } catch {}
    await Linking.openURL(`https://maps.apple.com/?q=${encoded}`);
    return;
  }

  // Universal HTTPS AMap Web fallback
  await Linking.openURL(`https://uri.amap.com/search?keyword=${encoded}`);
}
