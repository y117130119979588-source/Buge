import React from 'react';
import {
  ActivityIndicator,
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
import { THEME } from './src/theme/palette.ts';
import { TimelineScreen } from './src/screens/TimelineScreen.tsx';
import { TimetableScreen } from './src/screens/TimetableScreen.tsx';
import { ResourcesScreen } from './src/screens/ResourcesScreen.tsx';
import { SettingsScreen } from './src/screens/SettingsScreen.tsx';
import { UniversalInputBar } from './src/components/UniversalInputBar.tsx';
import { ActionConfirmModal } from './src/components/ActionConfirmModal.tsx';
import { TimetablePreviewModal } from './src/components/TimetablePreviewModal.tsx';

function MainShell() {
  const { ready, activeTab, setActiveTab, toastMessage } = useAppStore();
  const insets = useSafeAreaInsets();

  if (!ready) {
    return (
      <View style={styles.loadingWrap}>
        <ActivityIndicator size="large" color={THEME.primary} />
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
      {/* Floating Toast Notification */}
      {toastMessage ? (
        <View style={[styles.toastBanner, { top: insets.top + 8 }]}>
          <Text style={styles.toastText}>{toastMessage}</Text>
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
                  color={active ? THEME.primary : THEME.textMuted}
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

      {/* Modals for Diff Review & Timetable Grid Preview */}
      <ActionConfirmModal />
      <TimetablePreviewModal />
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <StatusBar style="dark" />
        <MainShell />
      </AppProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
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
    backgroundColor: '#0F172A',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 13,
    elevation: 6,
  },
  toastText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: THEME.surface,
    borderTopWidth: 1,
    borderTopColor: THEME.border,
    paddingTop: 6,
    paddingBottom: 4,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  tabIconWrap: {
    paddingHorizontal: 14,
    paddingVertical: 3,
    borderRadius: 12,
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
});
