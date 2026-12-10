import React, { useEffect, useMemo, useState } from 'react';
import {
  ImageBackground,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  Vibration,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { type ThemePalette } from '../theme/palette.ts';
import { useTheme } from '../theme/ThemeContext.tsx';
import type { TaskItem } from '../domain/types.ts';

const PRESETS = [
  { label: '25分钟专注', minutes: 25 },
  { label: '45分钟深度', minutes: 45 },
  { label: '5分钟休息', minutes: 5 },
];

interface Props {
  visible: boolean;
  task: TaskItem | null;
  onClose: () => void;
  onCompleteTask?: (taskId: string) => void;
  onToast: (msg: string) => void;
}

export function FocusTimerModal({
  visible,
  task,
  onClose,
  onCompleteTask,
  onToast,
}: Props) {
  const { theme: THEME } = useTheme();
  const styles = useMemo(() => createStyles(THEME), [THEME]);

  const [selectedMinutes, setSelectedMinutes] = useState(25);
  const [remainingSec, setRemainingSec] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [endAtMs, setEndAtMs] = useState<number | null>(null);

  useEffect(() => {
    if (visible) {
      setRunning(false);
      setEndAtMs(null);
      setSelectedMinutes(25);
      setRemainingSec(25 * 60);
    }
  }, [visible, task?.id]);

  useEffect(() => {
    if (!running || !endAtMs) return;
    const timer = setInterval(() => {
      const left = Math.max(0, Math.round((endAtMs - Date.now()) / 1000));
      setRemainingSec(left);
      if (left <= 0) {
        setRunning(false);
        setEndAtMs(null);
        Vibration.vibrate([0, 300, 150, 300]);
        onToast('🍅 专注计时完成！休息一下吧～');
      }
    }, 500);
    return () => clearInterval(timer);
  }, [endAtMs, onToast, running]);

  const handleSelectPreset = (minutes: number) => {
    setRunning(false);
    setEndAtMs(null);
    setSelectedMinutes(minutes);
    setRemainingSec(minutes * 60);
  };

  const handleToggleRun = () => {
    if (running) {
      setRunning(false);
      setEndAtMs(null);
    } else {
      const sec = remainingSec > 0 ? remainingSec : selectedMinutes * 60;
      setRemainingSec(sec);
      setEndAtMs(Date.now() + sec * 1000);
      setRunning(true);
    }
  };

  const mm = String(Math.floor(remainingSec / 60)).padStart(2, '0');
  const ss = String(remainingSec % 60).padStart(2, '0');
  const progress = Math.max(
    0,
    Math.min(1, 1 - remainingSec / Math.max(1, selectedMinutes * 60))
  );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <ImageBackground
            source={THEME.heroImage}
            style={[styles.heroBox, { backgroundColor: THEME.heroFallbackBg }]}
            imageStyle={{ borderRadius: 20 }}
            resizeMode="cover"
          >
            <View style={styles.heroScrim}>
              <View style={styles.topRow}>
                <Text style={styles.eyebrow}>🍅 沉浸式番茄自习钟</Text>
                <Pressable onPress={onClose} hitSlop={10}>
                  <Ionicons name="close-circle" size={24} color="#FFFFFF" />
                </Pressable>
              </View>

              <Text style={styles.taskLabel} numberOfLines={2}>
                {task ? `当前专注：${task.title}` : '自由自习专注时段'}
              </Text>

              <Text style={styles.timerDigits}>
                {mm}:{ss}
              </Text>

              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    { width: `${Math.round(progress * 100)}%` },
                  ]}
                />
              </View>
            </View>
          </ImageBackground>

          <View style={styles.presetRow}>
            {PRESETS.map((p) => {
              const active = selectedMinutes === p.minutes;
              return (
                <Pressable
                  key={p.minutes}
                  style={[styles.presetBtn, active && styles.presetBtnActive]}
                  onPress={() => handleSelectPreset(p.minutes)}
                >
                  <Text
                    style={[
                      styles.presetText,
                      active && styles.presetTextActive,
                    ]}
                  >
                    {p.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.controlRow}>
            <Pressable
              style={styles.resetBtn}
              onPress={() => handleSelectPreset(selectedMinutes)}
            >
              <Ionicons name="refresh" size={18} color={THEME.textSecondary} />
            </Pressable>

            <Pressable style={styles.startBtn} onPress={handleToggleRun}>
              <Ionicons
                name={running ? 'pause' : 'play'}
                size={18}
                color="#FFFFFF"
              />
              <Text style={styles.startBtnText}>
                {running ? '暂停计时' : '开始专注'}
              </Text>
            </Pressable>

            {task && onCompleteTask ? (
              <Pressable
                style={styles.doneBtn}
                onPress={() => {
                  setRunning(false);
                  setEndAtMs(null);
                  onCompleteTask(task.id);
                  onClose();
                }}
              >
                <Ionicons
                  name="checkmark-done"
                  size={18}
                  color={THEME.success}
                />
                <Text style={styles.doneBtnText}>完成</Text>
              </Pressable>
            ) : null}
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
      borderTopLeftRadius: 26,
      borderTopRightRadius: 26,
      padding: 16,
      paddingBottom: 28,
      gap: 14,
    },
    heroBox: {
      borderRadius: 20,
      overflow: 'hidden',
    },
    heroScrim: {
      backgroundColor: 'rgba(15, 23, 42, 0.48)',
      padding: 18,
      alignItems: 'center',
      gap: 10,
    },
    topRow: {
      width: '100%',
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    eyebrow: {
      fontSize: 12,
      fontWeight: '800',
      color: '#E2E8F0',
    },
    taskLabel: {
      fontSize: 14,
      fontWeight: '700',
      color: '#FFFFFF',
      textAlign: 'center',
    },
    timerDigits: {
      fontSize: 54,
      fontWeight: '900',
      color: '#FFFFFF',
      letterSpacing: 2,
      fontVariant: ['tabular-nums'],
    },
    progressTrack: {
      width: '100%',
      height: 6,
      borderRadius: 3,
      backgroundColor: 'rgba(255,255,255,0.22)',
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      backgroundColor: '#34D399',
      borderRadius: 3,
    },
    presetRow: {
      flexDirection: 'row',
      gap: 8,
    },
    presetBtn: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: 9,
      borderRadius: 11,
      backgroundColor: THEME.surfaceSubtle,
      borderWidth: 1,
      borderColor: THEME.border,
    },
    presetBtnActive: {
      backgroundColor: THEME.primarySoft,
      borderColor: THEME.primary,
    },
    presetText: {
      fontSize: 12,
      fontWeight: '700',
      color: THEME.textSecondary,
    },
    presetTextActive: {
      color: THEME.primary,
    },
    controlRow: {
      flexDirection: 'row',
      gap: 10,
    },
    resetBtn: {
      width: 48,
      height: 48,
      borderRadius: 14,
      backgroundColor: THEME.surfaceSubtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    startBtn: {
      flex: 1,
      height: 48,
      borderRadius: 14,
      backgroundColor: THEME.primary,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
    },
    startBtnText: {
      color: '#FFFFFF',
      fontSize: 15,
      fontWeight: '800',
    },
    doneBtn: {
      paddingHorizontal: 14,
      height: 48,
      borderRadius: 14,
      backgroundColor: THEME.successSoft,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
    },
    doneBtnText: {
      color: THEME.success,
      fontSize: 13,
      fontWeight: '800',
    },
  });
}
