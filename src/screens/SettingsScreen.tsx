import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { THEME } from '../theme/palette.ts';
import { useAppStore } from '../store/AppContext.tsx';
import {
  AI_PROVIDER_PRESETS,
  type ProviderPresetMeta,
} from '../services/aiService.ts';
import type { AIProviderConfig, BellPeriod } from '../domain/types.ts';
import {
  calculateFirstMondayFromCurrentWeek,
  DEFAULT_BELL_SCHEDULE,
  getCurrentAcademicWeek,
} from '../domain/timetableMath.ts';
import { openBatteryWhitelistSettings } from '../services/reminderAndAlarmService.ts';
import {
  exportAndShareBackupFile,
  pickAndRestoreBackupFile,
} from '../services/backupService.ts';
import {
  checkGithubLatestRelease,
  CURRENT_BUILD_NUMBER,
  loadSavedGithubRepo,
  saveGithubRepo,
  type GithubUpdateCheckResult,
} from '../services/updateCheckService.ts';

export function SettingsScreen() {
  const {
    aiConfig,
    semester,
    updateAIConfig,
    updateSemester,
    submitToAI,
    runOfflineDemo,
    reloadAllData,
    showToast,
  } = useAppStore();

  const [draftAi, setDraftAi] = useState<AIProviderConfig>(aiConfig);
  const [showApiKey, setShowApiKey] = useState(false);
  const [showBellEditor, setShowBellEditor] = useState(false);
  const [bellDraft, setBellDraft] = useState<BellPeriod[]>(DEFAULT_BELL_SCHEDULE);
  const [githubRepo, setGithubRepo] = useState('');
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<GithubUpdateCheckResult | null>(
    null
  );

  useEffect(() => {
    setDraftAi(aiConfig);
  }, [aiConfig]);

  useEffect(() => {
    loadSavedGithubRepo().then(setGithubRepo).catch(() => {});
  }, []);

  useEffect(() => {
    if (semester) {
      setBellDraft(semester.bellSchedule);
    }
  }, [semester]);

  const currentWeek = semester
    ? Math.max(1, getCurrentAcademicWeek(new Date(), semester.firstMondayDate))
    : 1;

  const selectPreset = (preset: ProviderPresetMeta) => {
    setDraftAi((prev) => {
      const updatedProfiles = {
        ...(prev.profiles ?? {}),
        [prev.presetId]: {
          baseUrl: prev.baseUrl,
          apiKey: prev.apiKey,
          visionModel: prev.visionModel,
          textModel: prev.textModel,
        },
      };
      const savedTarget = updatedProfiles[preset.id];
      return {
        ...prev,
        presetId: preset.id,
        baseUrl: savedTarget?.baseUrl || preset.baseUrl,
        apiKey: savedTarget?.apiKey ?? '',
        visionModel: savedTarget?.visionModel || preset.visionModel,
        textModel: savedTarget?.textModel || preset.textModel,
        profiles: updatedProfiles,
      };
    });
  };

  const handleCalibrateCurrentWeek = async (nextWeek: number) => {
    if (!semester) return;
    const clamped = Math.min(25, Math.max(1, nextWeek));
    const newFirstMonday = calculateFirstMondayFromCurrentWeek(
      new Date(),
      clamped
    );
    await updateSemester({
      ...semester,
      firstMondayDate: newFirstMonday,
    });
  };

  const handlePhotoParseBellSchedule = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      showToast('请允许相册权限以选择学校作息时间表截图');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.72,
      base64: true,
    });
    if (!res.canceled && res.assets && res.assets[0]?.base64) {
      try {
        await submitToAI({
          imageUri: res.assets[0].uri,
          imageBase64: res.assets[0].base64,
          sourceType: 'image',
          hint: 'bell_schedule',
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : '作息表识别失败';
        showToast(
          msg === 'MISSING_API_KEY' ? '请先在上方保存大模型 API Key' : msg
        );
      }
    }
  };

  const updateBellRow = (
    period: number,
    key: 'startTime' | 'endTime',
    val: string
  ) => {
    setBellDraft((prev) =>
      prev.map((b) => (b.period === period ? { ...b, [key]: val } : b))
    );
  };

  const handleExportBackup = async () => {
    try {
      await exportAndShareBackupFile();
      showToast('✅ 备份文件已生成');
    } catch (err) {
      showToast(
        `导出失败：${err instanceof Error ? err.message : '请稍后重试'}`
      );
    }
  };

  const handleImportBackup = async () => {
    try {
      const stats = await pickAndRestoreBackupFile();
      if (stats) {
        await reloadAllData();
        showToast(
          `✅ 已恢复 ${stats.tasksCount} 项 DDL 与 ${stats.coursesCount} 门课程`
        );
      }
    } catch (err) {
      showToast(
        `导入失败：${err instanceof Error ? err.message : '文件格式不正确'}`
      );
    }
  };

  const handleCheckGithubUpdate = async () => {
    setCheckingUpdate(true);
    setUpdateInfo(null);
    try {
      const cleaned = await saveGithubRepo(githubRepo);
      setGithubRepo(cleaned);
      const res = await checkGithubLatestRelease(cleaned);
      setUpdateInfo(res);
      if (res.hasUpdate) {
        showToast(`🎉 发现新版 ${res.latestTag}，点击下方即可下载覆盖安装`);
      } else {
        showToast(`✅ 当前已是最新版本 (${res.latestTag})`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '检查更新失败');
    } finally {
      setCheckingUpdate(false);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.pageTitle}>设置与智能引擎</Text>

      {/* 1. Multimodal AI Configuration */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Ionicons name="sparkles" size={18} color={THEME.primary} />
          <Text style={styles.cardTitle}>多模态大模型接口（本地加密保存）</Text>
        </View>
        <Text style={styles.cardHint}>
          所有数据直连你选择的大模型接口，不经过任何第三方后台服务器。
        </Text>

        <View style={styles.presetList}>
          {AI_PROVIDER_PRESETS.map((p) => {
            const active = draftAi.presetId === p.id;
            const hasSavedKey = active
              ? Boolean(draftAi.apiKey.trim())
              : Boolean(draftAi.profiles?.[p.id]?.apiKey?.trim());
            return (
              <Pressable
                key={p.id}
                style={[styles.presetItem, active && styles.presetItemActive]}
                onPress={() => selectPreset(p)}
              >
                <View style={{ flex: 1 }}>
                  <View style={styles.presetTitleRow}>
                    <Text
                      style={[
                        styles.presetName,
                        active && { color: THEME.primary },
                      ]}
                    >
                      {p.name}
                    </Text>
                    {hasSavedKey ? (
                      <View style={styles.keySavedBadge}>
                        <Text style={styles.keySavedBadgeText}>已配Key ✓</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.presetSub}>{p.subtitle}</Text>
                </View>
                <Ionicons
                  name={active ? 'radio-button-on' : 'radio-button-off'}
                  size={18}
                  color={active ? THEME.primary : THEME.textMuted}
                />
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.fieldLabel}>API Key</Text>
        <View style={styles.passwordRow}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            secureTextEntry={!showApiKey}
            value={draftAi.apiKey}
            onChangeText={(v) => setDraftAi({ ...draftAi, apiKey: v })}
            placeholder="粘贴你的 sk-... API Key"
            placeholderTextColor={THEME.textMuted}
            autoCapitalize="none"
          />
          <Pressable
            style={styles.eyeBtn}
            onPress={() => setShowApiKey((v) => !v)}
          >
            <Ionicons
              name={showApiKey ? 'eye-off-outline' : 'eye-outline'}
              size={18}
              color={THEME.textSecondary}
            />
          </Pressable>
        </View>

        <Text style={styles.fieldLabel}>接口 Base URL</Text>
        <TextInput
          style={styles.input}
          value={draftAi.baseUrl}
          onChangeText={(v) => setDraftAi({ ...draftAi, baseUrl: v })}
          autoCapitalize="none"
        />

        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={styles.fieldLabel}>识图/课表视觉模型</Text>
            <TextInput
              style={styles.input}
              value={draftAi.visionModel}
              onChangeText={(v) => setDraftAi({ ...draftAi, visionModel: v })}
              autoCapitalize="none"
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.fieldLabel}>纯文本/闹钟推理模型</Text>
            <TextInput
              style={styles.input}
              value={draftAi.textModel}
              onChangeText={(v) => setDraftAi({ ...draftAi, textModel: v })}
              autoCapitalize="none"
            />
          </View>
        </View>

        <Text style={styles.fieldLabel}>
          按住说话语音转写 Key（选填，留空则复用上方 Key；推荐填硅基流动免费 Key 用 SenseVoiceSmall）
        </Text>
        <TextInput
          style={styles.input}
          secureTextEntry={!showApiKey}
          value={draftAi.asrApiKey}
          onChangeText={(v) => setDraftAi({ ...draftAi, asrApiKey: v })}
          placeholder="选填：硅基流动 sk-... 免费语音识别 Key"
          placeholderTextColor={THEME.textMuted}
          autoCapitalize="none"
        />

        <Pressable
          style={styles.primarySaveBtn}
          onPress={() => updateAIConfig(draftAi)}
        >
          <Text style={styles.primarySaveText}>保存模型配置</Text>
        </Pressable>
      </View>

      {/* 2. Zero-Key Interactive Sandbox */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Ionicons name="rocket-outline" size={18} color={THEME.teal} />
          <Text style={styles.cardTitle}>免 API Key 全流程交互演示沙盒</Text>
        </View>
        <Text style={styles.cardHint}>
          还没申请 API Key？点击下方按钮即可直接在手机上真机实测三大核心能力：
        </Text>
        <View style={styles.demoGrid}>
          <Pressable
            style={styles.demoBtn}
            onPress={() => runOfflineDemo('ddl_and_diff')}
          >
            <Text style={styles.demoBtnText}>1. 体验 DDL 提取与变更对比卡片</Text>
          </Pressable>
          <Pressable
            style={styles.demoBtn}
            onPress={() => runOfflineDemo('timetable')}
          >
            <Text style={styles.demoBtnText}>2. 体验照片转大学课表网格预览</Text>
          </Pressable>
          <Pressable
            style={styles.demoBtn}
            onPress={() => runOfflineDemo('alarm')}
          >
            <Text style={styles.demoBtnText}>3. 体验一句话写入手机系统真闹钟</Text>
          </Pressable>
        </View>
      </View>

      {/* 3. Academic Week & Bell Schedule */}
      {semester ? (
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Ionicons name="time-outline" size={18} color={THEME.primary} />
            <Text style={styles.cardTitle}>学期周次与学校作息时间表</Text>
          </View>

          <View style={styles.settingRow}>
            <View>
              <Text style={styles.settingLabel}>当前是第几教学周</Text>
              <Text style={styles.settingSub}>
                第1周周一自动推算为 {semester.firstMondayDate}
              </Text>
            </View>
            <View style={styles.stepper}>
              <Pressable
                style={styles.stepBtn}
                onPress={() => handleCalibrateCurrentWeek(currentWeek - 1)}
              >
                <Text style={styles.stepBtnText}>-</Text>
              </Pressable>
              <Text style={styles.stepValue}>第 {currentWeek} 周</Text>
              <Pressable
                style={styles.stepBtn}
                onPress={() => handleCalibrateCurrentWeek(currentWeek + 1)}
              >
                <Text style={styles.stepBtnText}>+</Text>
              </Pressable>
            </View>
          </View>

          <Text style={styles.fieldLabel}>课前提前多久提醒</Text>
          <View style={styles.remindPillsRow}>
            {[10, 15, 20, 30].map((min) => {
              const active = semester.preClassRemindMin === min;
              return (
                <Pressable
                  key={min}
                  style={[
                    styles.remindPill,
                    active && styles.remindPillActive,
                  ]}
                  onPress={() =>
                    updateSemester({ ...semester, preClassRemindMin: min })
                  }
                >
                  <Text
                    style={[
                      styles.remindPillText,
                      active && styles.remindPillTextActive,
                    ]}
                  >
                    提前 {min} 分钟
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.bellActionRow}>
            <Pressable
              style={styles.secondaryActionBtn}
              onPress={handlePhotoParseBellSchedule}
            >
              <Ionicons name="camera-outline" size={15} color={THEME.primary} />
              <Text style={styles.secondaryActionText}>
                拍学校作息表自动填时间
              </Text>
            </Pressable>
            <Pressable
              style={styles.secondaryActionBtn}
              onPress={() => setShowBellEditor((v) => !v)}
            >
              <Ionicons
                name="options-outline"
                size={15}
                color={THEME.primary}
              />
              <Text style={styles.secondaryActionText}>
                {showBellEditor ? '收起节次时间' : '手动微调12节课时间'}
              </Text>
            </Pressable>
          </View>

          {showBellEditor ? (
            <View style={styles.bellList}>
              {bellDraft.map((b) => (
                <View key={b.period} style={styles.bellRow}>
                  <Text style={styles.bellLabel}>第 {b.period} 节</Text>
                  <TextInput
                    style={styles.bellInput}
                    value={b.startTime}
                    onChangeText={(v) =>
                      updateBellRow(b.period, 'startTime', v)
                    }
                  />
                  <Text style={{ color: THEME.textMuted }}>—</Text>
                  <TextInput
                    style={styles.bellInput}
                    value={b.endTime}
                    onChangeText={(v) => updateBellRow(b.period, 'endTime', v)}
                  />
                </View>
              ))}
              <Pressable
                style={styles.primarySaveBtn}
                onPress={() =>
                  updateSemester({ ...semester, bellSchedule: bellDraft })
                }
              >
                <Text style={styles.primarySaveText}>保存学校作息时间表</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* 4. Domestic Android Dual-Insurance Anti-Kill */}
      {semester ? (
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Ionicons
              name="shield-checkmark-outline"
              size={18}
              color={THEME.success}
            />
            <Text style={styles.cardTitle}>国产安卓防杀后台“双保险”提醒</Text>
          </View>

          <View style={styles.settingRow}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={styles.settingLabel}>
                DDL 自动同步至手机系统日历
              </Text>
              <Text style={styles.settingSub}>
                强烈建议开启！利用系统日历最高白名单防漏提醒，且 DDL 延期时会自动挪动日历事件不重复。
              </Text>
            </View>
            <Switch
              value={semester.syncTasksToCalendar}
              onValueChange={(val) =>
                updateSemester({ ...semester, syncTasksToCalendar: val })
              }
              trackColor={{ false: '#CBD5E1', true: THEME.primary }}
            />
          </View>

          <Pressable
            style={styles.batteryBtn}
            onPress={openBatteryWhitelistSettings}
          >
            <Ionicons
              name="battery-charging-outline"
              size={17}
              color={THEME.primary}
            />
            <Text style={styles.batteryBtnText}>
              一键打开系统电池优化设置（设为“无限制 / 允许自启动”）
            </Text>
          </Pressable>
          <Text style={styles.romGuideText}>
            • 小米澎湃/MIUI：长按桌面图标 → 应用信息 → 省电策略选「无限制」并开启自启动{'\n'}
            • OPPO / vivo / 荣耀：应用管理 → 耗电管理 → 允许完全后台行为{'\n'}
            • 一句话定的闹钟直接写入手机自带「时钟」，即使彻底划掉后台也 100% 准时响铃
          </Text>
        </View>
      ) : null}

      {/* 5. Local JSON Backup & Upgrade Migration */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Ionicons
            name="archive-outline"
            size={18}
            color={THEME.textPrimary}
          />
          <Text style={styles.cardTitle}>本地数据备份与无损升级</Text>
        </View>
        <Text style={styles.cardHint}>
          平时覆盖安装新版本 APK 数据会自动保留；换手机前可导出 JSON 备份包一键迁移所有课表与 DDL 演变记录。
        </Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pressable
            style={[styles.secondaryActionBtn, { flex: 1 }]}
            onPress={handleExportBackup}
          >
            <Ionicons
              name="share-outline"
              size={16}
              color={THEME.primary}
            />
            <Text style={styles.secondaryActionText}>导出全量备份</Text>
          </Pressable>
          <Pressable
            style={[styles.secondaryActionBtn, { flex: 1 }]}
            onPress={handleImportBackup}
          >
            <Ionicons
              name="download-outline"
              size={16}
              color={THEME.primary}
            />
            <Text style={styles.secondaryActionText}>导入备份恢复</Text>
          </Pressable>
        </View>
      </View>

      {/* 6. GitHub Releases Auto-Update Center */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Ionicons name="logo-github" size={18} color={THEME.textPrimary} />
          <Text style={styles.cardTitle}>GitHub 新版 APK 检查与同步</Text>
        </View>
        <Text style={styles.cardHint}>
          当前版本：v1.0.{CURRENT_BUILD_NUMBER || 'dev'}。电脑改完代码 push 到 GitHub
          后会自动打包新 APK 到 Releases，在这里点一下即可下载覆盖安装（本地课表与 DDL 全保留）。
        </Text>

        <Text style={styles.fieldLabel}>你的 GitHub 仓库（格式：用户名/仓库名）</Text>
        <TextInput
          style={styles.input}
          value={githubRepo}
          onChangeText={setGithubRepo}
          placeholder="例如：zhangsan/campus-ddl-app"
          placeholderTextColor={THEME.textMuted}
          autoCapitalize="none"
        />

        <Pressable
          style={[styles.primarySaveBtn, checkingUpdate && { opacity: 0.65 }]}
          disabled={checkingUpdate}
          onPress={handleCheckGithubUpdate}
        >
          {checkingUpdate ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.primarySaveText}>🔄 检查 GitHub 最新版 APK</Text>
          )}
        </Pressable>

        {updateInfo ? (
          <View style={styles.updateResultBox}>
            <Text style={styles.updateResultTitle}>
              {updateInfo.hasUpdate
                ? `🎉 发现新版：${updateInfo.releaseTitle}`
                : `✅ 已是最新版：${updateInfo.releaseTitle}`}
            </Text>
            {updateInfo.releaseNotes ? (
              <Text style={styles.updateResultNotes}>
                {updateInfo.releaseNotes}
              </Text>
            ) : null}
            {updateInfo.apkDownloadUrl ? (
              <Pressable
                style={styles.downloadApkBtn}
                onPress={() => Linking.openURL(updateInfo.apkDownloadUrl)}
              >
                <Ionicons name="cloud-download" size={16} color="#FFFFFF" />
                <Text style={styles.downloadApkBtnText}>
                  立即下载 {updateInfo.latestTag} 安装包 (.apk)
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: THEME.bg,
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 32,
    gap: 14,
  },
  pageTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  card: {
    backgroundColor: THEME.surface,
    borderRadius: 16,
    padding: 15,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 10,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  cardHint: {
    fontSize: 12,
    lineHeight: 18,
    color: THEME.textSecondary,
  },
  presetList: {
    gap: 7,
  },
  presetItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 12,
    backgroundColor: THEME.bg,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 8,
  },
  presetItemActive: {
    borderColor: THEME.primary,
    backgroundColor: THEME.surfaceAccent,
  },
  presetTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  keySavedBadge: {
    backgroundColor: THEME.successSoft,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  keySavedBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: THEME.success,
  },
  presetName: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  presetSub: {
    fontSize: 11,
    color: THEME.textSecondary,
    marginTop: 2,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.textSecondary,
    marginTop: 2,
  },
  input: {
    backgroundColor: THEME.bg,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 13,
    color: THEME.textPrimary,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  passwordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  eyeBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: THEME.bg,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: THEME.border,
  },
  primarySaveBtn: {
    backgroundColor: THEME.primary,
    paddingVertical: 11,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  primarySaveText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  demoGrid: {
    gap: 8,
  },
  demoBtn: {
    backgroundColor: THEME.tealSoft,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 11,
  },
  demoBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#115E59',
  },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  settingLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  settingSub: {
    fontSize: 11,
    lineHeight: 16,
    color: THEME.textSecondary,
    marginTop: 2,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stepBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: THEME.surfaceSubtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  stepValue: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.primary,
  },
  remindPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  remindPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 9,
    backgroundColor: THEME.bg,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  remindPillActive: {
    backgroundColor: THEME.primarySoft,
    borderColor: THEME.primary,
  },
  remindPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  remindPillTextActive: {
    color: THEME.primary,
    fontWeight: '700',
  },
  bellActionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  secondaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: THEME.surfaceAccent,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: 10,
  },
  secondaryActionText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.primary,
  },
  bellList: {
    gap: 6,
    marginTop: 6,
  },
  bellRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  bellLabel: {
    width: 54,
    fontSize: 12,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  bellInput: {
    flex: 1,
    backgroundColor: THEME.bg,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 13,
    color: THEME.textPrimary,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
    borderWidth: 1,
    borderColor: THEME.border,
  },
  batteryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: THEME.surfaceAccent,
    padding: 11,
    borderRadius: 11,
  },
  batteryBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.primary,
    flex: 1,
  },
  romGuideText: {
    fontSize: 11,
    lineHeight: 17,
    color: THEME.textSecondary,
  },
  updateResultBox: {
    backgroundColor: THEME.surfaceAccent,
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  updateResultTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.primaryDark,
  },
  updateResultNotes: {
    fontSize: 12,
    lineHeight: 17,
    color: THEME.textSecondary,
  },
  downloadApkBtn: {
    marginTop: 4,
    backgroundColor: THEME.success,
    paddingVertical: 10,
    borderRadius: 10,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  downloadApkBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
