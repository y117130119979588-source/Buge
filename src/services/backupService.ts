import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import {
  exportFullBackupPayload,
  restoreFromBackupPayload,
  type FullBackupPayload,
} from '../db/database.ts';

export async function exportAndShareBackupFile(): Promise<string> {
  const payload = await exportFullBackupPayload();
  const dateTag = payload.exportedAt.slice(0, 10);
  const fileName = `campus_ddl_backup_${dateTag}.json`;
  const file = new File(Paths.cache, fileName);
  await file.write(JSON.stringify(payload, null, 2));

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/json',
      dialogTitle: '导出大学DDL与课表备份数据',
    });
  }
  return file.uri;
}

export async function pickAndRestoreBackupFile(): Promise<{
  tasksCount: number;
  coursesCount: number;
} | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  const asset = result.assets[0];
  const pickedFile = new File(asset.uri);
  if (typeof pickedFile.size === 'number' && pickedFile.size > 10 * 1024 * 1024) {
    throw new Error('备份文件超过 10MB 上限，已拒绝导入以确保安全');
  }
  const rawJson = await pickedFile.text();
  const payload = JSON.parse(rawJson) as FullBackupPayload;

  // Sanitize any untrusted URI schemes in imported study resources
  if (Array.isArray(payload.resources)) {
    payload.resources = payload.resources.filter((r) => {
      const u = String(r?.uriOrUrl ?? '').trim();
      return !/^(javascript|vbscript|data):/i.test(u);
    });
  }

  await restoreFromBackupPayload(payload);
  return {
    tasksCount: payload.tasks?.length ?? 0,
    coursesCount: payload.courses?.length ?? 0,
  };
}
