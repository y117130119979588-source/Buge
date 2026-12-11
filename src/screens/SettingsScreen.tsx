import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ImageBackground,
  Linking,
  Platform,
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
import { type ThemePalette } from '../theme/palette.ts';
import { useTheme } from '../theme/ThemeContext.tsx';
import { useAppStore } from '../store/AppContext.tsx';
import {
  AI_PROVIDER_PRESETS,
  fetchAvailableModels,
  type ProviderPresetMeta,
} from '../services/aiService.ts';
import type { AIProviderConfig, BellPeriod } from '../domain/types.ts';
import {
  calculateFirstMondayFromCurrentWeek,
  DEFAULT_BELL_SCHEDULE,
  getCurrentAcademicWeek,
} from '../domain/timetableMath.ts';
import {
  DEFAULT_ALERT_PREF,
  type AlertMode,
  type AlertPreference,
  type VibrateStrength,
} from '../domain/alertConfig.ts';
import {
  loadAlertPreference,
  openAppNotificationSettings,
  openBatteryWhitelistSettings,
  previewVibrationPattern,
  saveAlertPreference,
  sendTestVibrationNotification,
} from '../services/reminderAndAlarmService.ts';
import {
  exportAndShareBackupFile,
  pickAndRestoreBackupFile,
} from '../services/backupService.ts';
import {
  checkGithubLatestRelease,
  CURRENT_BUILD_NUMBER,
  downloadAndInstallApkInApp,
  loadSavedGithubRepo,
  saveGithubRepo,
  type GithubUpdateCheckResult,
} from '../services/updateCheckService.ts';
import {
  DEFAULT_AUTO_DETECT_PREFS,
  loadAutoDetectPrefs,
  requestScreenshotDetectPermission,
  saveAutoDetectPrefs,
  type AutoDetectPrefs,
} from '../services/autoDetectService.ts';
import {
  generateWallpaperWithNanoBanana,
  pickCustomWallpaperFromGallery,
  resolveGeminiApiKey,
} from '../services/themeWallpaperService.ts';
import { WhatsNewAndGuideModal } from '../components/WhatsNewAndGuideModal.tsx';

const WALLPAPER_PROMPT_CHIPS = [
  '日系动漫天台黄昏晚霞',
  '宫崎骏夏日蓝天云海',
  '赛博朋克雨夜霓虹街道',
  '极简温暖咖啡馆书桌',
];

export function SettingsScreen() {
  const {
    theme: THEME,
    themeId,
    themes,
    setThemeId,
    tapEffectEnabled,
    setTapEffectEnabled,
    customHeroUri,
    setCustomHeroUri,
  } = useTheme();
  const styles = useMemo(() => createStyles(THEME), [THEME]);
  const {
    aiConfig,
    semester,
    updateAIConfig,
    updateSemester,
    rescheduleAllNotifications,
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
  const [downloadingApk, setDownloadingApk] = useState(false);
  const [apkStatusText, setApkStatusText] = useState('');
  const [autoDetectPrefs, setAutoDetectPrefs] = useState<AutoDetectPrefs>(
    DEFAULT_AUTO_DETECT_PREFS
  );
  const [showNanoPanel, setShowNanoPanel] = useState(false);
  const [nanoPrompt, setNanoPrompt] = useState('日系动漫天台黄昏晚霞');
  const [generatingWallpaper, setGeneratingWallpaper] = useState(false);
  const [guideModalTab, setGuideModalTab] = useState<'whats_new' | 'guide' | null>(
    null
  );
  const [fetchedModels, setFetchedModels] = useState<string[]>([]);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [modelPickTarget, setModelPickTarget] = useState<'vision' | 'text'>(
    'vision'
  );
  const [alertPref, setAlertPref] =
    useState<AlertPreference>(DEFAULT_ALERT_PREF);

  useEffect(() => {
    setDraftAi(aiConfig);
  }, [aiConfig]);

  useEffect(() => {
    loadSavedGithubRepo().then(setGithubRepo).catch(() => {});
    loadAutoDetectPrefs().then(setAutoDetectPrefs).catch(() => {});
    loadAlertPreference().then(setAlertPref).catch(() => {});
  }, []);

  useEffect(() => {
    if (semester) {
      setBellDraft(semester.bellSchedule);
    }
  }, [semester]);

  const currentWeek = semester
    ? Math.max(1, getCurrentAcademicWeek(new Date(), semester.firstMondayDate))
    : 1;

  const handlePickCustomWallpaper = async () => {
    try {
      const uri = await pickCustomWallpaperFromGallery();
      if (uri) {
        setCustomHeroUri(uri);
        showToast('🖼️ 已应用自定义相册横幅壁纸！');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : '选择图片失败');
    }
  };

  const handleGenerateNanoWallpaper = async () => {
    const prompt = nanoPrompt.trim();
    if (!prompt) {
      showToast('请输入你想要的壁纸风格描述');
      return;
    }
    const geminiKey = resolveGeminiApiKey(draftAi);
    if (!geminiKey) {
      showToast('请先在下方选中「Google AI Studio · Gemini」并填写 API Key');
      return;
    }
    setGeneratingWallpaper(true);
    try {
      const uri = await generateWallpaperWithNanoBanana(prompt, geminiKey);
      setCustomHeroUri(uri);
      setShowNanoPanel(false);
      showToast('🍌 Nano Banana 已为你生成并应用全新主题横幅！');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '生图失败';
      showToast(
        msg === 'MISSING_GEMINI_KEY'
          ? '请先在下方填写 Google AI Studio · Gemini API Key'
          : `生图失败：${msg}`
      );
    } finally {
      setGeneratingWallpaper(false);
    }
  };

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

  const handleUpdateAlertPref = async (patch: Partial<AlertPreference>) => {
    const next: AlertPreference = { ...alertPref, ...patch };
    setAlertPref(next);
    if (next.alertMode !== 'sound_only') {
      previewVibrationPattern(next.vibrateStrength);
    }
    await saveAlertPreference(next);
    await rescheduleAllNotifications();
    showToast(
      next.alertMode === 'vibrate_only'
        ? '📳 已切换为「仅强震动 · 图书馆模式」，现有提醒已同步更新'
        : next.alertMode === 'sound_only'
        ? '🔔 已切换为「仅响铃」，现有提醒已同步更新'
        : '🔔📳 已切换为「响铃 + 强震动」，现有提醒已同步更新'
    );
  };

  const handleTestVibration = async () => {
    const ok = await sendTestVibrationNotification();
    if (ok) {
      showToast('📳 已触发立即试震，3 秒后将再弹出一条通知验证锁屏震动');
    } else {
      showToast('📳 已试震；如需弹窗提醒，请点下方打开系统通知开关');
    }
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

      {/* Quick Entry: Changelog & Usage Guide */}
      <View style={styles.guideEntryRow}>
        <Pressable
          style={[styles.secondaryActionBtn, { flex: 1 }]}
          onPress={() => setGuideModalTab('whats_new')}
        >
          <Ionicons name="sparkles-outline" size={15} color={THEME.primary} />
          <Text style={styles.secondaryActionText}>查看更新日志</Text>
        </Pressable>
        <Pressable
          style={[styles.secondaryActionBtn, { flex: 1 }]}
          onPress={() => setGuideModalTab('guide')}
        >
          <Ionicons name="book-outline" size={15} color={THEME.primary} />
          <Text style={styles.secondaryActionText}>应用使用指南</Text>
        </Pressable>
      </View>

      {/* 0. Visual Theme Style Switcher */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Ionicons name="color-palette" size={18} color={THEME.primary} />
          <Text style={styles.cardTitle}>界面视觉风格（点击即刻切换）</Text>
        </View>
        <Text style={styles.cardHint}>
          内置 4 套 AI 原创主题横幅与配色方案，也可在首页右上角一键快速切换。
        </Text>
        <View style={styles.themeGrid}>
          {themes.map((t) => {
            const active = t.id === themeId;
            return (
              <Pressable
                key={t.id}
                style={[
                  styles.themeTile,
                  active && { borderColor: THEME.primary, borderWidth: 2 },
                ]}
                onPress={() => {
                  setThemeId(t.id);
                  showToast(`🎨 已切换为「${t.name}」风格`);
                }}
              >
                <ImageBackground
                  source={t.heroImage}
                  style={[
                    styles.themeBannerThumb,
                    { backgroundColor: t.heroFallbackBg },
                  ]}
                  imageStyle={{ borderTopLeftRadius: 11, borderTopRightRadius: 11 }}
                  resizeMode="cover"
                >
                  {active ? (
                    <View style={styles.themeActiveBadge}>
                      <Ionicons name="checkmark-circle" size={13} color="#FFFFFF" />
                      <Text style={styles.themeActiveBadgeText}>使用中</Text>
                    </View>
                  ) : null}
                </ImageBackground>
                <View style={styles.themeMetaBox}>
                  <View style={styles.themeNameRow}>
                    <View
                      style={[
                        styles.themeColorDot,
                        { backgroundColor: t.primary },
                      ]}
                    />
                    <Text style={styles.themeName} numberOfLines={1}>
                      {t.name}
                    </Text>
                  </View>
                  <Text style={styles.themeTagline} numberOfLines={1}>
                    {t.tagline}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>

        {/* Custom Gallery Banner & Nano Banana Live Generator */}
        <View style={styles.customBannerActionRow}>
          <Pressable
            style={[styles.secondaryActionBtn, { flex: 1 }]}
            onPress={handlePickCustomWallpaper}
          >
            <Ionicons name="image-outline" size={15} color={THEME.primary} />
            <Text style={styles.secondaryActionText}>相册自选横幅</Text>
          </Pressable>
          <Pressable
            style={[styles.secondaryActionBtn, { flex: 1 }]}
            onPress={() => setShowNanoPanel((v) => !v)}
          >
            <Ionicons name="sparkles-outline" size={15} color={THEME.primary} />
            <Text style={styles.secondaryActionText}>Nano Banana 生图</Text>
          </Pressable>
        </View>

        {customHeroUri ? (
          <View style={styles.customActiveBannerRow}>
            <ImageBackground
              source={{ uri: customHeroUri }}
              style={styles.customMiniPreview}
              imageStyle={{ borderRadius: 8 }}
              resizeMode="cover"
            />
            <Text style={styles.customActiveLabel} numberOfLines={1}>
              当前正在使用自定义横幅壁纸
            </Text>
            <Pressable
              onPress={() => {
                setCustomHeroUri(null);
                showToast('已恢复主题默认横幅');
              }}
              style={styles.restoreBannerBtn}
            >
              <Text style={styles.restoreBannerText}>恢复默认</Text>
            </Pressable>
          </View>
        ) : null}

        {showNanoPanel ? (
          <View style={styles.nanoBox}>
            <Text style={styles.nanoBoxTitle}>
              🍌 输入画面描述，调用 Nano Banana 现场生成专属横幅
            </Text>
            <TextInput
              style={styles.input}
              value={nanoPrompt}
              onChangeText={setNanoPrompt}
              placeholder="例如：海边日落蓝调时刻、梦幻樱花图书馆..."
              placeholderTextColor={THEME.textMuted}
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6 }}
            >
              {WALLPAPER_PROMPT_CHIPS.map((chip) => (
                <Pressable
                  key={chip}
                  style={styles.nanoChip}
                  onPress={() => setNanoPrompt(chip)}
                >
                  <Text style={styles.nanoChipText}>{chip}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <Pressable
              style={[
                styles.nanoGenerateBtn,
                generatingWallpaper && { opacity: 0.7 },
              ]}
              disabled={generatingWallpaper}
              onPress={() => void handleGenerateNanoWallpaper()}
            >
              {generatingWallpaper ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="color-wand" size={15} color="#FFFFFF" />
              )}
              <Text style={styles.nanoGenerateBtnText}>
                {generatingWallpaper
                  ? 'Nano Banana 正在绘制中（约 8~15 秒）...'
                  : '立即生成并应用横幅'}
              </Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.switchLabel}>✨ 屏幕点击粒子特效</Text>
            <Text style={styles.switchSub}>
              点击任意位置绽放主题专属光环与花瓣/星尘/绿叶粒子
            </Text>
          </View>
          <Switch
            value={tapEffectEnabled}
            onValueChange={(v) => {
              setTapEffectEnabled(v);
              showToast(v ? '✨ 已开启主题点击特效' : '已关闭点击特效');
            }}
            trackColor={{ false: THEME.border, true: THEME.primary }}
          />
        </View>
      </View>

      {/* 0.5 Smart Clipboard & Screenshot Auto-Detection */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Ionicons name="scan-outline" size={18} color={THEME.primary} />
          <Text style={styles.cardTitle}>剪贴板与截图自动感应</Text>
        </View>
        <Text style={styles.cardHint}>
          在微信/QQ 复制通知或截屏后，切回「不鸽」顶部自动弹出悬浮条，点一下即可自动识别添加。
        </Text>

        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.switchLabel}>📋 自动感应复制的通知文字</Text>
            <Text style={styles.switchSub}>
              切回 App 时自动检测新复制的作业/考试/会议通知
            </Text>
          </View>
          <Switch
            value={autoDetectPrefs.clipboardDetectEnabled}
            onValueChange={(v) => {
              const next = { ...autoDetectPrefs, clipboardDetectEnabled: v };
              setAutoDetectPrefs(next);
              void saveAutoDetectPrefs(next);
            }}
            trackColor={{ false: THEME.border, true: THEME.primary }}
          />
        </View>

        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.switchLabel}>📸 自动感应刚截的新图</Text>
            <Text style={styles.switchSub}>
              开启并授权相册后，截完图切回 App 立即弹出缩略图一键识别
            </Text>
          </View>
          <Switch
            value={autoDetectPrefs.screenshotDetectEnabled}
            onValueChange={async (v) => {
              if (v) {
                const granted = await requestScreenshotDetectPermission();
                if (!granted) {
                  showToast('未获得相册权限，无法自动检测最新截图（仍可使用系统分享直达）');
                  return;
                }
                showToast('📸 已开启截图自动感应！截完图切回本 App 试试');
              }
              const next = { ...autoDetectPrefs, screenshotDetectEnabled: v };
              setAutoDetectPrefs(next);
              void saveAutoDetectPrefs(next);
            }}
            trackColor={{ false: THEME.border, true: THEME.primary }}
          />
        </View>
      </View>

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
            <Text style={styles.fieldLabel}>识图/课表视觉模型（可手填）</Text>
            <TextInput
              style={styles.input}
              value={draftAi.visionModel}
              onChangeText={(v) => setDraftAi({ ...draftAi, visionModel: v })}
              autoCapitalize="none"
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.fieldLabel}>纯文本/闹钟模型（可手填）</Text>
            <TextInput
              style={styles.input}
              value={draftAi.textModel}
              onChangeText={(v) => setDraftAi({ ...draftAi, textModel: v })}
              autoCapitalize="none"
            />
          </View>
        </View>

        {/* Quick Model Selector (Curated Flagships + Live /models Fetch) */}
        <View style={styles.modelPickerBox}>
          <View style={styles.modelPickerHeader}>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <Pressable
                style={[
                  styles.modelTargetPill,
                  modelPickTarget === 'vision' && styles.modelTargetPillActive,
                ]}
                onPress={() => setModelPickTarget('vision')}
              >
                <Text
                  style={[
                    styles.modelTargetText,
                    modelPickTarget === 'vision' && styles.modelTargetTextActive,
                  ]}
                >
                  点选识图模型
                </Text>
              </Pressable>
              <Pressable
                style={[
                  styles.modelTargetPill,
                  modelPickTarget === 'text' && styles.modelTargetPillActive,
                ]}
                onPress={() => setModelPickTarget('text')}
              >
                <Text
                  style={[
                    styles.modelTargetText,
                    modelPickTarget === 'text' && styles.modelTargetTextActive,
                  ]}
                >
                  点选文本模型
                </Text>
              </Pressable>
            </View>
            <Pressable
              style={styles.fetchModelsBtn}
              disabled={fetchingModels}
              onPress={async () => {
                setFetchingModels(true);
                try {
                  const list = await fetchAvailableModels(
                    draftAi.baseUrl,
                    draftAi.apiKey
                  );
                  setFetchedModels(list);
                  showToast(`已拉取到 ${list.length} 个可用模型，点击即可切换`);
                } catch (err) {
                  showToast(err instanceof Error ? err.message : '拉取失败');
                } finally {
                  setFetchingModels(false);
                }
              }}
            >
              {fetchingModels ? (
                <ActivityIndicator size="small" color={THEME.primary} />
              ) : (
                <Ionicons name="refresh" size={13} color={THEME.primary} />
              )}
              <Text style={styles.fetchModelsText}>拉取全部模型</Text>
            </Pressable>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 6, paddingVertical: 2 }}
          >
            {(() => {
              const curPreset = AI_PROVIDER_PRESETS.find(
                (p) => p.id === draftAi.presetId
              );
              const curated =
                modelPickTarget === 'vision'
                  ? curPreset?.visionCandidates ?? []
                  : curPreset?.textCandidates ?? [];
              const combined = Array.from(
                new Set([...curated, ...fetchedModels])
              );
              const currentSelected =
                modelPickTarget === 'vision'
                  ? draftAi.visionModel
                  : draftAi.textModel;

              return combined.map((m) => {
                const isSelected = currentSelected.trim() === m;
                return (
                  <Pressable
                    key={m}
                    style={[
                      styles.nanoChip,
                      isSelected && {
                        backgroundColor: THEME.primary,
                        borderColor: THEME.primary,
                      },
                    ]}
                    onPress={() => {
                      if (modelPickTarget === 'vision') {
                        setDraftAi({ ...draftAi, visionModel: m });
                      } else {
                        setDraftAi({ ...draftAi, textModel: m });
                      }
                    }}
                  >
                    <Text
                      style={[
                        styles.nanoChipText,
                        isSelected && { color: '#FFFFFF', fontWeight: '700' },
                      ]}
                    >
                      {m}
                    </Text>
                  </Pressable>
                );
              });
            })()}
          </ScrollView>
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
            <Text style={styles.cardTitle}>
              {Platform.OS === 'android'
                ? '国产安卓防杀后台“双保险”提醒'
                : 'iPhone 系统日历“双保险”提醒'}
            </Text>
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

          <Text style={styles.fieldLabel}>📳 震动与提醒方式（支持图书馆静音强震）</Text>
          <View style={styles.remindPillsRow}>
            {(
              [
                { id: 'sound_and_vibrate', label: '🔔 响铃+震动' },
                { id: 'vibrate_only', label: '📳 仅震动(图书馆)' },
                { id: 'sound_only', label: '🔊 仅响铃' },
              ] as Array<{ id: AlertMode; label: string }>
            ).map((opt) => {
              const active = alertPref.alertMode === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  style={[
                    styles.remindPill,
                    active && styles.remindPillActive,
                  ]}
                  onPress={() => handleUpdateAlertPref({ alertMode: opt.id })}
                >
                  <Text
                    style={[
                      styles.remindPillText,
                      active && styles.remindPillTextActive,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {alertPref.alertMode !== 'sound_only' ? (
            <>
              <Text style={styles.fieldLabel}>震动强度节奏</Text>
              <View style={styles.remindPillsRow}>
                {(
                  [
                    { id: 'strong', label: '⚡ 强力三连长震 (防漏)' },
                    { id: 'standard', label: '〰️ 标准双震' },
                  ] as Array<{ id: VibrateStrength; label: string }>
                ).map((st) => {
                  const active = alertPref.vibrateStrength === st.id;
                  return (
                    <Pressable
                      key={st.id}
                      style={[
                        styles.remindPill,
                        active && styles.remindPillActive,
                      ]}
                      onPress={() =>
                        handleUpdateAlertPref({ vibrateStrength: st.id })
                      }
                    >
                      <Text
                        style={[
                          styles.remindPillText,
                          active && styles.remindPillTextActive,
                        ]}
                      >
                        {st.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}

          <View style={styles.bellActionRow}>
            <Pressable
              style={styles.secondaryActionBtn}
              onPress={handleTestVibration}
            >
              <Ionicons
                name="pulse-outline"
                size={15}
                color={THEME.primary}
              />
              <Text style={styles.secondaryActionText}>
                一键试震 & 3秒后发测试通知
              </Text>
            </Pressable>
            {Platform.OS === 'android' ? (
              <Pressable
                style={styles.secondaryActionBtn}
                onPress={openAppNotificationSettings}
              >
                <Ionicons
                  name="notifications-outline"
                  size={15}
                  color={THEME.primary}
                />
                <Text style={styles.secondaryActionText}>
                  检查系统通知/振动权限
                </Text>
              </Pressable>
            ) : null}
          </View>

          {Platform.OS === 'android' ? (
            <>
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
            </>
          ) : null}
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

      {/* 6. GitHub Releases Auto-Update Center (Android APK) */}
      {Platform.OS === 'android' ? (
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
              <View style={{ gap: 8 }}>
                <Pressable
                  style={[
                    styles.downloadApkBtn,
                    downloadingApk && { opacity: 0.72 },
                  ]}
                  disabled={downloadingApk}
                  onPress={async () => {
                    setDownloadingApk(true);
                    setApkStatusText('正在连接国内加速通道...');
                    try {
                      await downloadAndInstallApkInApp(
                        updateInfo,
                        (msg) => setApkStatusText(msg),
                        'domestic'
                      );
                    } catch (err) {
                      showToast(
                        err instanceof Error ? err.message : '下载更新失败'
                      );
                    } finally {
                      setDownloadingApk(false);
                      setApkStatusText('');
                    }
                  }}
                >
                  {downloadingApk ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Ionicons name="cloud-download" size={16} color="#FFFFFF" />
                  )}
                  <Text style={styles.downloadApkBtnText}>
                    {downloadingApk
                      ? apkStatusText || '正在高速下载...'
                      : `🚀 国内免梯子通道更新 (${updateInfo.latestTag})`}
                  </Text>
                </Pressable>

                {!downloadingApk ? (
                  <Pressable
                    style={[
                      styles.downloadApkBtn,
                      {
                        backgroundColor: THEME.surfaceSubtle,
                        borderWidth: 1,
                        borderColor: THEME.borderStrong,
                      },
                    ]}
                    onPress={async () => {
                      setDownloadingApk(true);
                      setApkStatusText('正在连接国外 GitHub 官方直连通道...');
                      try {
                        await downloadAndInstallApkInApp(
                          updateInfo,
                          (msg) => setApkStatusText(msg),
                          'global'
                        );
                      } catch (err) {
                        showToast(
                          err instanceof Error ? err.message : '下载更新失败'
                        );
                      } finally {
                        setDownloadingApk(false);
                        setApkStatusText('');
                      }
                    }}
                  >
                    <Ionicons name="globe-outline" size={16} color={THEME.primary} />
                    <Text
                      style={[
                        styles.downloadApkBtnText,
                        { color: THEME.primary },
                      ]}
                    >
                      🌐 国外 GitHub 官方直连通道（开梯子推荐）
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}
        </View>
      ) : null}

      <WhatsNewAndGuideModal
        visible={Boolean(guideModalTab)}
        initialTab={guideModalTab ?? 'whats_new'}
        onClose={() => setGuideModalTab(null)}
      />
    </ScrollView>
  );
}

function createStyles(THEME: ThemePalette) {
  return StyleSheet.create({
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
  themeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 4,
  },
  themeTile: {
    width: '48%',
    borderRadius: 13,
    backgroundColor: THEME.surfaceSubtle,
    borderWidth: 1,
    borderColor: THEME.border,
    overflow: 'hidden',
  },
  themeBannerThumb: {
    height: 58,
    width: '100%',
    justifyContent: 'flex-start',
    alignItems: 'flex-end',
    padding: 6,
  },
  themeActiveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 99,
  },
  themeActiveBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  themeMetaBox: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 2,
  },
  themeNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  themeColorDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  themeName: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  themeTagline: {
    fontSize: 11,
    color: THEME.textSecondary,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingTop: 8,
    marginTop: 4,
    borderTopWidth: 1,
    borderTopColor: THEME.border,
  },
  switchLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  switchSub: {
    fontSize: 11,
    color: THEME.textSecondary,
    marginTop: 2,
    lineHeight: 16,
  },
  customBannerActionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 6,
  },
  customActiveBannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
    backgroundColor: THEME.surfaceSubtle,
    borderRadius: 10,
    padding: 7,
  },
  customMiniPreview: {
    width: 44,
    height: 26,
    borderRadius: 8,
    overflow: 'hidden',
  },
  customActiveLabel: {
    flex: 1,
    fontSize: 11,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  restoreBannerBtn: {
    backgroundColor: THEME.surface,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  restoreBannerText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  nanoBox: {
    marginTop: 6,
    backgroundColor: THEME.surfaceSubtle,
    borderRadius: 13,
    padding: 11,
    gap: 8,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  nanoBoxTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  nanoChip: {
    backgroundColor: THEME.surface,
    borderWidth: 1,
    borderColor: THEME.border,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
  },
  nanoChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  nanoGenerateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: THEME.primary,
    paddingVertical: 10,
    borderRadius: 10,
  },
  nanoGenerateBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  guideEntryRow: {
    flexDirection: 'row',
    gap: 10,
  },
  modelPickerBox: {
    backgroundColor: THEME.surfaceSubtle,
    borderRadius: 12,
    padding: 9,
    gap: 7,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  modelPickerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
  },
  modelTargetPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 7,
    backgroundColor: THEME.surface,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  modelTargetPillActive: {
    backgroundColor: THEME.primarySoft,
    borderColor: THEME.primary,
  },
  modelTargetText: {
    fontSize: 11,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  modelTargetTextActive: {
    color: THEME.primary,
    fontWeight: '700',
  },
  fetchModelsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 7,
    backgroundColor: THEME.surface,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  fetchModelsText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.primary,
  },
});
}
