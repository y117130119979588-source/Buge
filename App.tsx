import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { AppProvider, useAppStore } from './src/store/AppContext.tsx';
import { type ThemePalette } from './src/theme/palette.ts';
import { ThemeProvider, useTheme } from './src/theme/ThemeContext.tsx';
import { TimelineScreen } from './src/screens/TimelineScreen.tsx';
import { TimetableScreen } from './src/screens/TimetableScreen.tsx';
import { ResourcesScreen } from './src/screens/ResourcesScreen.tsx';
import { SettingsScreen } from './src/screens/SettingsScreen.tsx';
import { UniversalInputBar } from './src/components/UniversalInputBar.tsx';
import { ActionConfirmModal } from './src/components/ActionConfirmModal.tsx';
import { TimetablePreviewModal } from './src/components/TimetablePreviewModal.tsx';
import { TapEffectOverlay } from './src/components/TapEffectOverlay.tsx';
import {
  WhatsNewAndGuideModal,
  markWhatsNewSeen,
  shouldAutoShowWhatsNew,
} from './src/components/WhatsNewAndGuideModal.tsx';
import * as SecureStore from 'expo-secure-store';
import {
  checkGithubLatestRelease,
  CURRENT_BUILD_NUMBER,
  downloadAndInstallApkInApp,
  loadSavedGithubRepo,
  type GithubUpdateCheckResult,
} from './src/services/updateCheckService.ts';

const SKIPPED_UPDATE_TAG_KEY = 'campus_skipped_update_tag_v1';
import {
  checkNewClipboardNotice,
  checkRecentScreenshot,
  loadAutoDetectPrefs,
  type AutoDetectedCandidate,
} from './src/services/autoDetectService.ts';
import { prepareImagesForAI } from './src/services/imagePrepareService.ts';

function MainShell() {
  const {
    ready,
    activeTab,
    setActiveTab,
    toastMessage,
    submitToAI,
    aiLoading,
    showToast,
  } = useAppStore();
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const [detectedCandidate, setDetectedCandidate] =
    useState<AutoDetectedCandidate | null>(null);
  const [whatsNewVisible, setWhatsNewVisible] = useState(false);
  const [availableUpdate, setAvailableUpdate] =
    useState<GithubUpdateCheckResult | null>(null);
  const [downloadingUpdate, setDownloadingUpdate] = useState(false);
  const [downloadStatusText, setDownloadStatusText] = useState('');
  const appStateRef = useRef(AppState.currentState);

  useEffect(() => {
    if (!ready) return;
    shouldAutoShowWhatsNew()
      .then((show) => {
        if (show) setWhatsNewVisible(true);
      })
      .catch(() => {});

    // Silent background update check on Android launch
    if (Platform.OS === 'android' && CURRENT_BUILD_NUMBER > 0) {
      const t = setTimeout(async () => {
        try {
          const [repo, skippedTag] = await Promise.all([
            loadSavedGithubRepo(),
            SecureStore.getItemAsync(SKIPPED_UPDATE_TAG_KEY),
          ]);
          if (!repo) return;
          const res = await checkGithubLatestRelease(repo);
          if (res.hasUpdate && res.latestTag !== skippedTag) {
            setAvailableUpdate(res);
          }
        } catch {
          // Silent on offline or rate limit
        }
      }, 1800);
      return () => clearTimeout(t);
    }
  }, [ready]);

  const runAutoDetectScan = useCallback(async () => {
    try {
      const prefs = await loadAutoDetectPrefs();
      if (prefs.screenshotDetectEnabled) {
        const shot = await checkRecentScreenshot();
        if (shot) {
          setDetectedCandidate(shot);
          return;
        }
      }
      if (prefs.clipboardDetectEnabled) {
        const clip = await checkNewClipboardNotice();
        if (clip) {
          setDetectedCandidate(clip);
        }
      }
    } catch {
      // Ignore silent auto-detect failures
    }
  }, []);

  useEffect(() => {
    if (!ready) return;
    const initTimer = setTimeout(() => {
      void runAutoDetectScan();
    }, 650);

    const sub = AppState.addEventListener('change', (nextState) => {
      const wasBackground =
        appStateRef.current === 'background' ||
        appStateRef.current === 'inactive';
      appStateRef.current = nextState;
      if (wasBackground && nextState === 'active') {
        setTimeout(() => {
          void runAutoDetectScan();
        }, 400);
      }
    });

    return () => {
      clearTimeout(initTimer);
      sub.remove();
    };
  }, [ready, runAutoDetectScan]);

  const handleAcceptDetected = useCallback(async () => {
    if (!detectedCandidate || aiLoading) return;
    const candidate = detectedCandidate;
    setDetectedCandidate(null);
    try {
      if (candidate.kind === 'clipboard') {
        await submitToAI({
          text: candidate.text,
          sourceType: 'text',
          hint: 'auto',
        });
      } else {
        const prepared = await prepareImagesForAI([
          {
            uri: candidate.uri,
            width: candidate.width,
            height: candidate.height,
          },
        ]);
        await submitToAI({
          imageUri: prepared.previewUri,
          imagesBase64: prepared.imagesBase64,
          sourceType: 'image',
          hint: 'auto',
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '自动识别失败';
      if (msg === 'MISSING_API_KEY') {
        showToast('请先在「设置与AI」填写大模型 API Key 即可一键自动识别');
        setActiveTab('settings');
      } else {
        showToast(msg);
      }
    }
  }, [aiLoading, detectedCandidate, setActiveTab, showToast, submitToAI]);

  if (!ready) {
    return (
      <View style={styles.loadingWrap}>
        <StatusBar style={theme.statusBarStyle} />
        <ActivityIndicator size="large" color={theme.primary} />
        <Text style={styles.loadingText}>正在加载本地课表与时间线...</Text>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.root,
        {
          paddingTop: insets.top,
          paddingBottom: Math.max(insets.bottom, 6),
        },
      ]}
    >
      <StatusBar style={theme.statusBarStyle} />
      {/* Floating Toast Notification */}
      {toastMessage ? (
        <View style={[styles.toastBanner, { top: insets.top + 8 }]}>
          <Text style={styles.toastText}>{toastMessage}</Text>
        </View>
      ) : null}

      {/* Smart Clipboard / Recent Screenshot Auto-Detect Banner */}
      {detectedCandidate ? (
        <View style={styles.detectCard}>
          {detectedCandidate.kind === 'screenshot' ? (
            <Image
              source={{ uri: detectedCandidate.uri }}
              style={styles.detectThumb}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.detectIconBox}>
              <Ionicons
                name="clipboard-outline"
                size={18}
                color={theme.primary}
              />
            </View>
          )}
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.detectTitle}>
              {detectedCandidate.kind === 'screenshot'
                ? '📸 检测到刚截的新图'
                : '📋 检测到刚复制的通知'}
            </Text>
            <Text style={styles.detectSub} numberOfLines={1}>
              {detectedCandidate.kind === 'screenshot'
                ? detectedCandidate.filename
                : detectedCandidate.preview}
            </Text>
          </View>
          <Pressable
            style={styles.detectActionBtn}
            onPress={() => void handleAcceptDetected()}
          >
            <Text style={styles.detectActionText}>一键识别</Text>
          </Pressable>
          <Pressable
            onPress={() => setDetectedCandidate(null)}
            hitSlop={8}
            style={{ padding: 2 }}
          >
            <Ionicons name="close" size={18} color={theme.textMuted} />
          </Pressable>
        </View>
      ) : null}

      {/* Active Main View */}
      <View style={styles.body}>
        {activeTab === 'timeline' ? <TimelineScreen /> : null}
        {activeTab === 'timetable' ? <TimetableScreen /> : null}
        {activeTab === 'resources' ? <ResourcesScreen /> : null}
        {activeTab === 'settings' ? <SettingsScreen /> : null}
      </View>

      {/* Global Persistent Multimodal Input & Hold-to-Talk Voice Bar */}
      <UniversalInputBar />

      {/* Bottom Tab Navigation */}
      <View style={styles.tabBar}>
        {(
          [
            {
              id: 'timeline',
              label: '时间线',
              icon: 'flash-outline',
              iconActive: 'flash',
            },
            {
              id: 'timetable',
              label: '大学课表',
              icon: 'calendar-outline',
              iconActive: 'calendar',
            },
            {
              id: 'resources',
              label: '资料库',
              icon: 'library-outline',
              iconActive: 'library',
            },
            {
              id: 'settings',
              label: '设置与AI',
              icon: 'settings-outline',
              iconActive: 'settings',
            },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <Pressable
              key={tab.id}
              style={styles.tabItem}
              onPress={() => setActiveTab(tab.id)}
            >
              <View style={[styles.tabIconWrap, active && styles.tabIconWrapActive]}>
                <Ionicons
                  name={active ? tab.iconActive : tab.icon}
                  size={20}
                  color={active ? theme.primary : theme.textMuted}
                />
              </View>
              <Text
                style={[styles.tabLabel, active && styles.tabLabelActive]}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Modals for Diff Review, Timetable Grid Preview & What's New Guide */}
      <ActionConfirmModal />
      <TimetablePreviewModal />
      <WhatsNewAndGuideModal
        visible={whatsNewVisible}
        initialTab="whats_new"
        onClose={() => {
          setWhatsNewVisible(false);
          void markWhatsNewSeen();
        }}
      />

      {/* Startup Optional Update Prompt Modal (Android) */}
      <Modal
        visible={Boolean(availableUpdate) && !whatsNewVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setAvailableUpdate(null)}
      >
        <View style={styles.updateBackdrop}>
          {availableUpdate ? (
            <View style={styles.updateCard}>
              <View style={styles.updateHeaderRow}>
                <Ionicons
                  name="cloud-download"
                  size={20}
                  color={theme.primary}
                />
                <Text style={styles.updateTitle}>
                  发现新版本 · {availableUpdate.releaseTitle}
                </Text>
              </View>
              <Text style={styles.updateBody} numberOfLines={5}>
                {availableUpdate.releaseNotes ||
                  '包含最新功能优化与问题修复，覆盖安装即可，课表、DDL、资料库与 API Key 全部自动保留。'}
              </Text>
              <Pressable
                style={[
                  styles.updatePrimaryBtn,
                  downloadingUpdate && { opacity: 0.72 },
                ]}
                disabled={downloadingUpdate}
                onPress={async () => {
                  const target = availableUpdate;
                  setDownloadingUpdate(true);
                  setDownloadStatusText('正在连接国内加速通道...');
                  try {
                    await downloadAndInstallApkInApp(
                      target,
                      (msg) => setDownloadStatusText(msg),
                      'domestic'
                    );
                    setAvailableUpdate(null);
                  } catch (err) {
                    showToast(
                      err instanceof Error ? err.message : '下载更新失败'
                    );
                  } finally {
                    setDownloadingUpdate(false);
                    setDownloadStatusText('');
                  }
                }}
              >
                <Text style={styles.updatePrimaryBtnText}>
                  {downloadingUpdate
                    ? downloadStatusText || '正在高速下载更新...'
                    : `🚀 国内免梯子通道更新 (${availableUpdate.latestTag})`}
                </Text>
              </Pressable>
              {!downloadingUpdate ? (
                <Pressable
                  style={[
                    styles.updateGhostBtn,
                    {
                      flex: 0,
                      borderWidth: 1,
                      borderColor: theme.borderStrong,
                    },
                  ]}
                  onPress={async () => {
                    const target = availableUpdate;
                    setDownloadingUpdate(true);
                    setDownloadStatusText('正在连接国外 GitHub 官方直连通道...');
                    try {
                      await downloadAndInstallApkInApp(
                        target,
                        (msg) => setDownloadStatusText(msg),
                        'global'
                      );
                      setAvailableUpdate(null);
                    } catch (err) {
                      showToast(
                        err instanceof Error ? err.message : '下载更新失败'
                      );
                    } finally {
                      setDownloadingUpdate(false);
                      setDownloadStatusText('');
                    }
                  }}
                >
                  <Text
                    style={[
                      styles.updateGhostBtnText,
                      { color: theme.primary },
                    ]}
                  >
                    🌐 国外 GitHub 官方直连通道（开梯子推荐）
                  </Text>
                </Pressable>
              ) : null}
              <View style={styles.updateSecondaryRow}>
                <Pressable
                  style={styles.updateGhostBtn}
                  onPress={() => setAvailableUpdate(null)}
                >
                  <Text style={styles.updateGhostBtnText}>暂不更新</Text>
                </Pressable>
                <Pressable
                  style={styles.updateGhostBtn}
                  onPress={() => {
                    const tag = availableUpdate.latestTag;
                    setAvailableUpdate(null);
                    SecureStore.setItemAsync(SKIPPED_UPDATE_TAG_KEY, tag).catch(
                      () => {}
                    );
                  }}
                >
                  <Text style={styles.updateGhostBtnText}>忽略此版本</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AppProvider>
          <TapEffectOverlay>
            <MainShell />
          </TapEffectOverlay>
        </AppProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function createStyles(THEME: ThemePalette) {
  return StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: THEME.surface,
  },
  body: {
    flex: 1,
    backgroundColor: THEME.bg,
  },
  loadingWrap: {
    flex: 1,
    backgroundColor: THEME.bg,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    color: THEME.textSecondary,
  },
  toastBanner: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 999,
    backgroundColor: THEME.toastBg,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 13,
    elevation: 6,
  },
  toastText: {
    color: THEME.toastText,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: THEME.surface,
    borderTopWidth: 1,
    borderTopColor: THEME.border,
    paddingTop: 7,
    paddingBottom: 6,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  tabIconWrap: {
    paddingHorizontal: 16,
    paddingVertical: 4,
    borderRadius: 14,
  },
  tabIconWrapActive: {
    backgroundColor: THEME.primarySoft,
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: THEME.textMuted,
  },
  tabLabelActive: {
    color: THEME.primary,
    fontWeight: '700',
  },
  detectCard: {
    marginHorizontal: 14,
    marginTop: 6,
    marginBottom: 4,
    backgroundColor: THEME.surface,
    borderRadius: 15,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderWidth: 1.5,
    borderColor: THEME.primary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    elevation: 4,
  },
  detectThumb: {
    width: 38,
    height: 38,
    borderRadius: 9,
    backgroundColor: THEME.surfaceSubtle,
  },
  detectIconBox: {
    width: 38,
    height: 38,
    borderRadius: 9,
    backgroundColor: THEME.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detectTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  detectSub: {
    fontSize: 11,
    color: THEME.textSecondary,
  },
  detectActionBtn: {
    backgroundColor: THEME.primary,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
  },
  detectActionText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  updateBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.52)',
    justifyContent: 'center',
    padding: 22,
  },
  updateCard: {
    backgroundColor: THEME.surface,
    borderRadius: 20,
    padding: 18,
    gap: 10,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  updateHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  updateTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: THEME.textPrimary,
    flex: 1,
  },
  updateBody: {
    fontSize: 13,
    lineHeight: 19,
    color: THEME.textSecondary,
  },
  updatePrimaryBtn: {
    backgroundColor: THEME.primary,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  updatePrimaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  updateSecondaryRow: {
    flexDirection: 'row',
    gap: 8,
  },
  updateGhostBtn: {
    flex: 1,
    backgroundColor: THEME.surfaceSubtle,
    paddingVertical: 10,
    borderRadius: 11,
    alignItems: 'center',
  },
  updateGhostBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
});
}
