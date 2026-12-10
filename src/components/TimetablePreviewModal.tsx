import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { type ThemePalette } from '../theme/palette.ts';
import { useTheme } from '../theme/ThemeContext.tsx';
import { useAppStore } from '../store/AppContext.tsx';
import type { CourseDraft } from '../domain/types.ts';
import { parseWeekExpression } from '../domain/timetableMath.ts';

const WEEKDAY_NAMES = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

export function TimetablePreviewModal() {
  const { theme: THEME } = useTheme();
  const styles = useMemo(() => createStyles(THEME), [THEME]);
  const {
    pendingTimetableDrafts,
    clearPendingTimetableDrafts,
    confirmTimetableImport,
    courses,
  } = useAppStore();

  const [drafts, setDrafts] = useState<CourseDraft[]>([]);
  const [replaceExisting, setReplaceExisting] = useState(true);

  useEffect(() => {
    if (pendingTimetableDrafts) {
      setDrafts(pendingTimetableDrafts);
      setReplaceExisting(courses.length === 0);
    }
  }, [courses.length, pendingTimetableDrafts]);

  if (!pendingTimetableDrafts) return null;

  const updateDraft = (idx: number, patch: Partial<CourseDraft>) => {
    setDrafts((prev) =>
      prev.map((d, i) => {
        if (i !== idx) return d;
        const merged = { ...d, ...patch };
        if (patch.weekExpr !== undefined) {
          merged.activeWeeks = parseWeekExpression(patch.weekExpr);
        }
        return merged;
      })
    );
  };

  const removeDraft = (idx: number) => {
    setDrafts((prev) => prev.filter((_, i) => i !== idx));
  };

  return (
    <Modal
      visible
      animationType="slide"
      transparent
      onRequestClose={clearPendingTimetableDrafts}
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.headerRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="calendar" size={20} color={THEME.primary} />
              <Text style={styles.title}>
                课表照片解析预览 ({drafts.length} 门)
              </Text>
            </View>
            <Pressable onPress={clearPendingTimetableDrafts} hitSlop={12}>
              <Ionicons name="close" size={22} color={THEME.textSecondary} />
            </Pressable>
          </View>

          <Text style={styles.tipText}>
            可直接在下方微调课程名、教室门牌号或单双周规则，确认无误后一键导入并激活课前提醒：
          </Text>

          <ScrollView
            style={styles.list}
            contentContainerStyle={{ gap: 10, paddingBottom: 12 }}
            showsVerticalScrollIndicator={false}
          >
            {drafts.map((item, idx) => (
              <View key={`draft_${idx}`} style={styles.courseCard}>
                <View style={styles.cardHeader}>
                  <View style={styles.daySelector}>
                    {WEEKDAY_NAMES.map((dayLabel, dIdx) => {
                      const iso = dIdx + 1;
                      const active = item.dayOfWeek === iso;
                      return (
                        <Pressable
                          key={dayLabel}
                          style={[
                            styles.dayPill,
                            active && styles.dayPillActive,
                          ]}
                          onPress={() => updateDraft(idx, { dayOfWeek: iso })}
                        >
                          <Text
                            style={[
                              styles.dayPillText,
                              active && styles.dayPillTextActive,
                            ]}
                          >
                            {dayLabel.slice(1)}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <Pressable onPress={() => removeDraft(idx)} hitSlop={8}>
                    <Ionicons
                      name="trash-outline"
                      size={18}
                      color={THEME.danger}
                    />
                  </Pressable>
                </View>

                <TextInput
                  style={styles.nameInput}
                  value={item.name}
                  onChangeText={(v) => updateDraft(idx, { name: v })}
                  placeholder="课程名称"
                />

                <View style={styles.inlineInputs}>
                  <TextInput
                    style={[styles.smallInput, { flex: 1.2 }]}
                    value={item.classroom ?? ''}
                    onChangeText={(v) => updateDraft(idx, { classroom: v })}
                    placeholder="教室(如教三-201)"
                  />
                  <TextInput
                    style={[styles.smallInput, { flex: 1 }]}
                    value={item.weekExpr ?? '1-16周'}
                    onChangeText={(v) => updateDraft(idx, { weekExpr: v })}
                    placeholder="周次(如1-15单周)"
                  />
                </View>

                <View style={styles.periodRow}>
                  <Text style={styles.periodLabel}>节次：</Text>
                  <Pressable
                    style={styles.stepBtn}
                    onPress={() =>
                      updateDraft(idx, {
                        startPeriod: Math.max(1, item.startPeriod - 1),
                      })
                    }
                  >
                    <Text style={styles.stepBtnText}>-</Text>
                  </Pressable>
                  <Text style={styles.periodValue}>第 {item.startPeriod} 节</Text>
                  <Pressable
                    style={styles.stepBtn}
                    onPress={() =>
                      updateDraft(idx, {
                        startPeriod: Math.min(12, item.startPeriod + 1),
                        endPeriod: Math.max(
                          item.endPeriod,
                          Math.min(12, item.startPeriod + 1)
                        ),
                      })
                    }
                  >
                    <Text style={styles.stepBtnText}>+</Text>
                  </Pressable>

                  <Text style={styles.periodLabel}>至</Text>

                  <Pressable
                    style={styles.stepBtn}
                    onPress={() =>
                      updateDraft(idx, {
                        endPeriod: Math.max(
                          item.startPeriod,
                          item.endPeriod - 1
                        ),
                      })
                    }
                  >
                    <Text style={styles.stepBtnText}>-</Text>
                  </Pressable>
                  <Text style={styles.periodValue}>第 {item.endPeriod} 节</Text>
                  <Pressable
                    style={styles.stepBtn}
                    onPress={() =>
                      updateDraft(idx, {
                        endPeriod: Math.min(12, item.endPeriod + 1),
                      })
                    }
                  >
                    <Text style={styles.stepBtnText}>+</Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </ScrollView>

          {courses.length > 0 ? (
            <View style={styles.modeToggleRow}>
              <Pressable
                style={[
                  styles.modeOption,
                  replaceExisting && styles.modeOptionActive,
                ]}
                onPress={() => setReplaceExisting(true)}
              >
                <Text
                  style={[
                    styles.modeOptionText,
                    replaceExisting && styles.modeOptionTextActive,
                  ]}
                >
                  覆盖原课表
                </Text>
              </Pressable>
              <Pressable
                style={[
                  styles.modeOption,
                  !replaceExisting && styles.modeOptionActive,
                ]}
                onPress={() => setReplaceExisting(false)}
              >
                <Text
                  style={[
                    styles.modeOptionText,
                    !replaceExisting && styles.modeOptionTextActive,
                  ]}
                >
                  追加到现有课表
                </Text>
              </Pressable>
            </View>
          ) : null}

          <Pressable
            style={styles.importBtn}
            onPress={() => confirmTimetableImport(drafts, replaceExisting)}
          >
            <Ionicons name="checkmark-done-circle" size={19} color="#FFFFFF" />
            <Text style={styles.importBtnText}>
              导入课表并开启课前提醒 ({drafts.length} 门)
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function createStyles(THEME: ThemePalette) {
  return StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: THEME.bg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 26,
    maxHeight: '88%',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  tipText: {
    fontSize: 12,
    lineHeight: 18,
    color: THEME.textSecondary,
    marginBottom: 10,
  },
  list: {
    maxHeight: 420,
  },
  courseCard: {
    backgroundColor: THEME.surface,
    borderRadius: 15,
    padding: 12,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 8,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  daySelector: {
    flexDirection: 'row',
    gap: 4,
  },
  dayPill: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: THEME.bg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dayPillActive: {
    backgroundColor: THEME.primary,
  },
  dayPillText: {
    fontSize: 11,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  dayPillTextActive: {
    color: '#FFFFFF',
  },
  nameInput: {
    fontSize: 15,
    fontWeight: '700',
    color: THEME.textPrimary,
    borderBottomWidth: 1,
    borderBottomColor: THEME.border,
    paddingVertical: 4,
  },
  inlineInputs: {
    flexDirection: 'row',
    gap: 8,
  },
  smallInput: {
    backgroundColor: THEME.bg,
    borderRadius: 9,
    paddingHorizontal: 9,
    paddingVertical: 6,
    fontSize: 12,
    color: THEME.textPrimary,
  },
  periodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  periodLabel: {
    fontSize: 12,
    color: THEME.textSecondary,
  },
  periodValue: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.primary,
  },
  stepBtn: {
    width: 24,
    height: 24,
    borderRadius: 7,
    backgroundColor: THEME.surfaceSubtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  modeToggleRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  modeOption: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: THEME.surfaceSubtle,
    alignItems: 'center',
  },
  modeOptionActive: {
    backgroundColor: THEME.primarySoft,
    borderWidth: 1,
    borderColor: THEME.primary,
  },
  modeOptionText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  modeOptionTextActive: {
    color: THEME.primary,
    fontWeight: '700',
  },
  importBtn: {
    marginTop: 12,
    backgroundColor: THEME.primary,
    borderRadius: 14,
    paddingVertical: 13,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  importBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
}
