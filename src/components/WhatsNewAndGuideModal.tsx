import React, { useMemo, useState } from 'react';
import {
  ImageBackground,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import { type ThemePalette } from '../theme/palette.ts';
import { useTheme } from '../theme/ThemeContext.tsx';
import { CURRENT_BUILD_NUMBER } from '../services/updateCheckService.ts';

const SEEN_VERSION_KEY = 'campus_seen_whats_new_version_v1';

// Bump this release tag whenever major user-facing updates ship
export const APP_RELEASE_KEY = `v1.0.${CURRENT_BUILD_NUMBER || 'latest'}_20261210_v2`;

export async function shouldAutoShowWhatsNew(): Promise<boolean> {
  try {
    const seen = await SecureStore.getItemAsync(SEEN_VERSION_KEY);
    return seen !== APP_RELEASE_KEY;
  } catch {
    return false;
  }
}

export async function markWhatsNewSeen(): Promise<void> {
  try {
    await SecureStore.setItemAsync(SEEN_VERSION_KEY, APP_RELEASE_KEY);
  } catch {
    // Non-fatal
  }
}

const WHATS_NEW_ITEMS: Array<{
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  desc: string;
}> = [
  {
    icon: 'library',
    title: '课表 ⇄ 资料库 & DDL 一键联动 + AI 提炼重点',
    desc: '点开课表中的任意课程可直接查看本课未交 DDL、翻阅关联课件或现场拍板书入库；内置看图/文本阅读器支持「✨ AI提炼」把黑板/笔记总结存进备注供搜索！',
  },
  {
    icon: 'flame',
    title: '考试倒计时横幅 + 番茄自习钟 + 子任务/重复任务',
    desc: '首页自动置顶考试/答辩大号倒计时，支持开启 25/45 分钟番茄专注钟；DDL 详情页支持拆分多步子任务 Checklist 及每日/每周重复周期。',
  },
  {
    icon: 'apps',
    title: '原生安卓桌面小组件 + 4 套主题 + 点击粒子特效',
    desc: '长按手机桌面即可添加「不鸽 · 下一节与DDL」小组件；内置 4 套主题、Nano Banana 生图、点击特效、剪贴板/截图自动感应与 3 套计划布局。',
  },
  {
    icon: 'time',
    title: '课表双视图（时间轴自由会议）+ 识图精度升级',
    desc: '新增 07:00–23:00 连续时间轴，12:00–13:00 临时会议轻松排进午休档；左轴补齐上下课双时间、星期栏显示具体日期，点顶部周次可一键校准。',
  },
  {
    icon: 'scan',
    title: '剪贴板与截图自动感应 + 3 套计划布局',
    desc: '复制群通知或截屏后切回 App 顶部自动弹窗一键识别；首页计划支持「时间流 / 双列看板 / 头号冲刺」三种特色布局。',
  },
  {
    icon: 'shield-checkmark',
    title: '安全防篡改加固 & iOS 适配',
    desc: '禁用明文 HTTP 与 ADB 外部备份、严格校验 GitHub 官方下载源与 WebView HTTPS 沙盒，并补齐 iPhone 权限与云端 IPA 构建流程。',
  },
];

const USAGE_GUIDE_STEPS: Array<{
  step: string;
  title: string;
  desc: string;
}> = [
  {
    step: '01',
    title: '配置免费大模型 Key（1 分钟搞定）',
    desc: '进「设置与AI」选智谱 GLM-4V-Flash（国内永久免费）或 Google Gemini / 阿里百炼填入 Key；语音转写可填硅基流动免费 Key。覆盖更新不会丢失 Key。',
  },
  {
    step: '02',
    title: '拍一张教务课表，自动生成全学期课表',
    desc: '在「大学课表」点「传照片转课表」，自动识别课程、教室与学校作息时间；点顶部「第 X 周 (校准)」对齐当前周，点「加自由时段/会议」排 12:00–13:00 会议。',
  },
  {
    step: '03',
    title: '随手记 DDL、变更对比与一句话定真闹钟',
    desc: '在微信复制群通知或截屏后切回 App，点顶部浮条一键识别；遇到作业延期会弹出 Before → After 对比卡片防误改；按住底部语音键说“明早七点半定闹钟”直达系统时钟。',
  },
  {
    step: '04',
    title: '把各科 PPT / PDF / 板书图收进本地资料库',
    desc: '点「资料库」导入微信文件或相册板书图（或在微信文件里选“用其他应用打开 → 不鸽”），按课表科目自动归类，考前直接在 App 内翻阅。',
  },
  {
    step: '05',
    title: '无损覆盖升级与换机备份',
    desc: '平时在「设置与AI」点检查更新直接覆盖安装 APK（切勿先卸载），数据 100% 保留；换新手机前点「导出全量备份」发给微信文件传输助手即可迁移。',
  },
];

interface Props {
  visible: boolean;
  initialTab?: 'whats_new' | 'guide';
  onClose: () => void;
}

export function WhatsNewAndGuideModal({
  visible,
  initialTab = 'whats_new',
  onClose,
}: Props) {
  const { theme: THEME } = useTheme();
  const styles = useMemo(() => createStyles(THEME), [THEME]);
  const [tab, setTab] = useState<'whats_new' | 'guide'>(initialTab);

  React.useEffect(() => {
    if (visible) {
      setTab(initialTab);
    }
  }, [initialTab, visible]);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          {/* Hero Header */}
          <ImageBackground
            source={THEME.heroImage}
            style={[styles.hero, { backgroundColor: THEME.heroFallbackBg }]}
            imageStyle={{ borderTopLeftRadius: 24, borderTopRightRadius: 24 }}
            resizeMode="cover"
          >
            <View style={styles.heroScrim}>
              <View style={styles.heroTopRow}>
                <View style={styles.verBadge}>
                  <Text style={styles.verBadgeText}>
                    不鸽 v1.0.{CURRENT_BUILD_NUMBER || 'dev'}
                  </Text>
                </View>
                <Pressable onPress={onClose} hitSlop={10}>
                  <Ionicons name="close-circle" size={24} color="#FFFFFF" />
                </Pressable>
              </View>
              <Text style={styles.heroTitle}>
                {tab === 'whats_new' ? '✨ 本次新版更新亮点' : '📖 不鸽快速上手指南'}
              </Text>
              <Text style={styles.heroSub}>
                本地优先 · 零服务器 · 覆盖更新数据与 API Key 全保留
              </Text>
            </View>
          </ImageBackground>

          {/* Segmented Switch */}
          <View style={styles.tabRow}>
            <Pressable
              style={[styles.tabBtn, tab === 'whats_new' && styles.tabBtnActive]}
              onPress={() => setTab('whats_new')}
            >
              <Text
                style={[
                  styles.tabBtnText,
                  tab === 'whats_new' && styles.tabBtnTextActive,
                ]}
              >
                ✨ 本次更新内容
              </Text>
            </Pressable>
            <Pressable
              style={[styles.tabBtn, tab === 'guide' && styles.tabBtnActive]}
              onPress={() => setTab('guide')}
            >
              <Text
                style={[
                  styles.tabBtnText,
                  tab === 'guide' && styles.tabBtnTextActive,
                ]}
              >
                📖 应用怎么使用
              </Text>
            </Pressable>
          </View>

          {/* Scrollable Body */}
          <ScrollView
            style={styles.bodyScroll}
            contentContainerStyle={styles.bodyContent}
            showsVerticalScrollIndicator={false}
          >
            {tab === 'whats_new'
              ? WHATS_NEW_ITEMS.map((item) => (
                  <View key={item.title} style={styles.featureCard}>
                    <View style={styles.featureIconWrap}>
                      <Ionicons
                        name={item.icon}
                        size={18}
                        color={THEME.primary}
                      />
                    </View>
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={styles.featureTitle}>{item.title}</Text>
                      <Text style={styles.featureDesc}>{item.desc}</Text>
                    </View>
                  </View>
                ))
              : USAGE_GUIDE_STEPS.map((s) => (
                  <View key={s.step} style={styles.featureCard}>
                    <View style={styles.stepNumBadge}>
                      <Text style={styles.stepNumText}>{s.step}</Text>
                    </View>
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={styles.featureTitle}>{s.title}</Text>
                      <Text style={styles.featureDesc}>{s.desc}</Text>
                    </View>
                  </View>
                ))}
          </ScrollView>

          {/* Bottom Confirm Button */}
          <View style={styles.footer}>
            <Pressable style={styles.confirmBtn} onPress={onClose}>
              <Text style={styles.confirmBtnText}>知道了，开始使用</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function createStyles(THEME: ThemePalette) {
  return StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(15, 23, 42, 0.55)',
      justifyContent: 'flex-end',
    },
    sheet: {
      backgroundColor: THEME.surface,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      maxHeight: '86%',
      overflow: 'hidden',
    },
    hero: {
      width: '100%',
    },
    heroScrim: {
      backgroundColor: 'rgba(15, 23, 42, 0.45)',
      paddingHorizontal: 18,
      paddingTop: 16,
      paddingBottom: 16,
      gap: 6,
    },
    heroTopRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    verBadge: {
      backgroundColor: 'rgba(255,255,255,0.2)',
      paddingHorizontal: 10,
      paddingVertical: 3,
      borderRadius: 99,
    },
    verBadgeText: {
      color: '#FFFFFF',
      fontSize: 11,
      fontWeight: '800',
    },
    heroTitle: {
      fontSize: 19,
      fontWeight: '800',
      color: '#FFFFFF',
      marginTop: 2,
    },
    heroSub: {
      fontSize: 12,
      color: '#E2E8F0',
    },
    tabRow: {
      flexDirection: 'row',
      marginHorizontal: 16,
      marginTop: 12,
      backgroundColor: THEME.surfaceSubtle,
      borderRadius: 12,
      padding: 3,
      gap: 4,
    },
    tabBtn: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: 8,
      borderRadius: 9,
    },
    tabBtnActive: {
      backgroundColor: THEME.primary,
    },
    tabBtnText: {
      fontSize: 13,
      fontWeight: '700',
      color: THEME.textSecondary,
    },
    tabBtnTextActive: {
      color: '#FFFFFF',
    },
    bodyScroll: {
      flexGrow: 0,
    },
    bodyContent: {
      padding: 16,
      gap: 10,
    },
    featureCard: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 11,
      backgroundColor: THEME.bg,
      borderRadius: 14,
      padding: 12,
      borderWidth: 1,
      borderColor: THEME.border,
    },
    featureIconWrap: {
      width: 34,
      height: 34,
      borderRadius: 10,
      backgroundColor: THEME.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepNumBadge: {
      width: 32,
      height: 32,
      borderRadius: 10,
      backgroundColor: THEME.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepNumText: {
      color: '#FFFFFF',
      fontSize: 12,
      fontWeight: '900',
    },
    featureTitle: {
      fontSize: 13,
      fontWeight: '700',
      color: THEME.textPrimary,
    },
    featureDesc: {
      fontSize: 12,
      lineHeight: 18,
      color: THEME.textSecondary,
    },
    footer: {
      paddingHorizontal: 16,
      paddingTop: 6,
      paddingBottom: 20,
      borderTopWidth: 1,
      borderTopColor: THEME.border,
    },
    confirmBtn: {
      backgroundColor: THEME.primary,
      paddingVertical: 13,
      borderRadius: 13,
      alignItems: 'center',
    },
    confirmBtnText: {
      color: '#FFFFFF',
      fontSize: 15,
      fontWeight: '800',
    },
  });
}
