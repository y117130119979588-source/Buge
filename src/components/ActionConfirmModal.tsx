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
import type { AIAction } from '../domain/types.ts';
import {
  buildTaskDiffFields,
  formatTaskTimeRange,
} from '../domain/taskDiff.ts';

export function ActionConfirmModal() {
  const { theme: THEME } = useTheme();
  const styles = useMemo(() => createStyles(THEME), [THEME]);
  const { pendingReview, tasks, clearPendingReview, commitAIActions } =
    useAppStore();
  const [editableActions, setEditableActions] = useState<AIAction[]>([]);
  const [selectedMap, setSelectedMap] = useState<Record<number, boolean>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (pendingReview) {
      setEditableActions(pendingReview.envelope.actions);
      const initSel: Record<number, boolean> = {};
      pendingReview.envelope.actions.forEach((_, idx) => {
        initSel[idx] = true;
      });
      setSelectedMap(initSel);
    }
  }, [pendingReview]);

  if (!pendingReview) return null;

  const toggleIndex = (idx: number) => {
    setSelectedMap((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const updateCreateTaskField = (
    idx: number,
    field: 'title' | 'courseName' | 'location' | 'dueAt',
    val: string
  ) => {
    setEditableActions((prev) =>
      prev.map((act, i) => {
        if (i !== idx || act.type !== 'CREATE_TASK') return act;
        return {
          ...act,
          task: {
            ...act.task,
            [field]: val,
          },
        };
      })
    );
  };

  const shiftDueHours = (idx: number, deltaHours: number) => {
    setEditableActions((prev) =>
      prev.map((act, i) => {
        if (i !== idx) return act;
        if (act.type === 'CREATE_TASK') {
          const curDue = new Date(act.task.dueAt);
          const nextDue = new Date(curDue.getTime() + deltaHours * 3600 * 1000);
          let nextStart = act.task.startAt;
          if (act.task.startAt) {
            const curStart = new Date(act.task.startAt);
            if (!Number.isNaN(curStart.getTime())) {
              nextStart = new Date(
                curStart.getTime() + deltaHours * 3600 * 1000
              ).toISOString();
            }
          }
          return {
            ...act,
            task: {
              ...act.task,
              startAt: nextStart,
              dueAt: nextDue.toISOString(),
            },
          };
        }
        if (act.type === 'UPDATE_TASK' && act.patch.dueAt) {
          const cur = new Date(act.patch.dueAt);
          const next = new Date(cur.getTime() + deltaHours * 3600 * 1000);
          return { ...act, patch: { ...act.patch, dueAt: next.toISOString() } };
        }
        return act;
      })
    );
  };

  const selectedActions = editableActions.filter((_, idx) => selectedMap[idx]);
  const allSelected =
    editableActions.length > 0 && selectedActions.length === editableActions.length;

  const toggleSelectAll = () => {
    const nextVal = !allSelected;
    const nextMap: Record<number, boolean> = {};
    editableActions.forEach((_, idx) => {
      nextMap[idx] = nextVal;
    });
    setSelectedMap(nextMap);
  };

  const handleConfirm = async () => {
    if (selectedActions.length === 0) {
      clearPendingReview();
      return;
    }
    setSubmitting(true);
    try {
      await commitAIActions(selectedActions, {
        sourceType: pendingReview.sourceType,
        sourceSnippet: pendingReview.sourceSnippet,
        sourceImageUri: pendingReview.sourceImageUri,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      visible
      animationType="slide"
      transparent
      onRequestClose={clearPendingReview}
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <View style={styles.headerRow}>
            <View style={styles.headerTitleWrap}>
              <Ionicons name="sparkles" size={20} color={THEME.primary} />
              <Text style={styles.headerTitle}>AI 识别与变更确认</Text>
            </View>
            <Pressable onPress={clearPendingReview} hitSlop={12}>
              <Ionicons name="close" size={22} color={THEME.textSecondary} />
            </Pressable>
          </View>

          <Text style={styles.summaryBanner}>
            {pendingReview.envelope.summary}
          </Text>

          {editableActions.length > 1 ? (
            <View style={styles.multiNodeBar}>
              <View style={styles.multiNodeLeft}>
                <Ionicons name="git-branch-outline" size={14} color={THEME.primary} />
                <Text style={styles.multiNodeText}>
                  已拆分为 {editableActions.length} 个独立节点，可按需勾选
                </Text>
              </View>
              <Pressable style={styles.selectAllBtn} onPress={toggleSelectAll}>
                <Text style={styles.selectAllBtnText}>
                  {allSelected ? '取消全选' : '全选'}
                </Text>
              </Pressable>
            </View>
          ) : null}

          <ScrollView
            style={styles.list}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
          >
            {editableActions.map((act, idx) => {
              const checked = Boolean(selectedMap[idx]);

              if (act.type === 'UPDATE_TASK') {
                const target = tasks.find((t) => t.id === act.targetTaskId);
                const diffs = target ? buildTaskDiffFields(target, act.patch) : [];

                return (
                  <View
                    key={`upd_${idx}`}
                    style={[
                      styles.card,
                      styles.diffCard,
                      !checked && styles.cardUnchecked,
                    ]}
                  >
                    <Pressable
                      style={styles.cardTopRow}
                      onPress={() => toggleIndex(idx)}
                    >
                      <View style={styles.badgeUpdate}>
                        <Ionicons
                          name="git-compare-outline"
                          size={13}
                          color={THEME.warning}
                        />
                        <Text style={styles.badgeUpdateText}>
                          变更迭代对比卡片
                        </Text>
                      </View>
                      <Ionicons
                        name={checked ? 'checkbox' : 'square-outline'}
                        size={22}
                        color={checked ? THEME.primary : THEME.textMuted}
                      />
                    </Pressable>

                    <Text style={styles.targetTitle}>
                      {target ? target.title : '匹配已有事项'}
                    </Text>
                    <Text style={styles.reasonText}>依据：{act.reason}</Text>

                    <View style={styles.diffBox}>
                      {diffs.length === 0 ? (
                        <Text style={styles.noDiffText}>
                          内容与原事项一致，无需改动
                        </Text>
                      ) : (
                        diffs.map((d) => (
                          <View key={d.field} style={styles.diffFieldRow}>
                            <Text style={styles.diffFieldLabel}>{d.label}</Text>
                            <View style={styles.diffBeforeAfter}>
                              <View style={styles.beforePill}>
                                <Text style={styles.beforeLabel}>原：</Text>
                                <Text style={styles.beforeText}>
                                  {d.beforeValue}
                                </Text>
                              </View>
                              <Ionicons
                                name="arrow-down"
                                size={14}
                                color={THEME.primary}
                                style={{ marginVertical: 2 }}
                              />
                              <View style={styles.afterPill}>
                                <Text style={styles.afterLabel}>新：</Text>
                                <Text style={styles.afterText}>
                                  {d.afterValue}
                                </Text>
                              </View>
                            </View>
                          </View>
                        ))
                      )}
                    </View>

                    {act.patch.dueAt ? (
                      <View style={styles.quickShiftRow}>
                        <Text style={styles.quickShiftHint}>微调新时间：</Text>
                        <Pressable
                          style={styles.shiftBtn}
                          onPress={() => shiftDueHours(idx, -24)}
                        >
                          <Text style={styles.shiftBtnText}>-1天</Text>
                        </Pressable>
                        <Pressable
                          style={styles.shiftBtn}
                          onPress={() => shiftDueHours(idx, -1)}
                        >
                          <Text style={styles.shiftBtnText}>-1h</Text>
                        </Pressable>
                        <Pressable
                          style={styles.shiftBtn}
                          onPress={() => shiftDueHours(idx, 1)}
                        >
                          <Text style={styles.shiftBtnText}>+1h</Text>
                        </Pressable>
                        <Pressable
                          style={styles.shiftBtn}
                          onPress={() => shiftDueHours(idx, 24)}
                        >
                          <Text style={styles.shiftBtnText}>+1天</Text>
                        </Pressable>
                      </View>
                    ) : null}
                  </View>
                );
              }

              if (act.type === 'CREATE_TASK') {
                return (
                  <View
                    key={`new_${idx}`}
                    style={[styles.card, !checked && styles.cardUnchecked]}
                  >
                    <Pressable
                      style={styles.cardTopRow}
                      onPress={() => toggleIndex(idx)}
                    >
                      <View style={styles.badgeNew}>
                        <Ionicons
                          name="add-circle-outline"
                          size={13}
                          color={THEME.primary}
                        />
                        <Text style={styles.badgeNewText}>
                          {editableActions.length > 1
                            ? `节点 ${idx + 1}/${editableActions.length} · 新增日程`
                            : '新增 DDL 日程'}
                        </Text>
                      </View>
                      <Ionicons
                        name={checked ? 'checkbox' : 'square-outline'}
                        size={22}
                        color={checked ? THEME.primary : THEME.textMuted}
                      />
                    </Pressable>

                    <TextInput
                      style={styles.titleInput}
                      value={act.task.title}
                      onChangeText={(v) =>
                        updateCreateTaskField(idx, 'title', v)
                      }
                      placeholder="事项标题"
                      placeholderTextColor={THEME.textMuted}
                    />

                    <View style={styles.inlineFields}>
                      <TextInput
                        style={[styles.subInput, { flex: 1 }]}
                        value={act.task.courseName ?? ''}
                        onChangeText={(v) =>
                          updateCreateTaskField(idx, 'courseName', v)
                        }
                        placeholder="所属课程/社团"
                        placeholderTextColor={THEME.textMuted}
                      />
                      <TextInput
                        style={[styles.subInput, { flex: 1 }]}
                        value={act.task.location ?? ''}
                        onChangeText={(v) =>
                          updateCreateTaskField(idx, 'location', v)
                        }
                        placeholder="地点/提交平台"
                        placeholderTextColor={THEME.textMuted}
                      />
                    </View>

                    {act.task.subtasks && act.task.subtasks.length > 0 ? (
                      <Text style={styles.notesPreview} numberOfLines={2}>
                        前置/清单：{act.task.subtasks.map((s) => `☐ ${s}`).join('  ')}
                      </Text>
                    ) : null}

                    {act.task.notes ? (
                      <Text style={styles.notesPreview} numberOfLines={2}>
                        备注：{act.task.notes}
                      </Text>
                    ) : null}

                    <View style={styles.duePreviewRow}>
                      <Ionicons
                        name="time-outline"
                        size={16}
                        color={THEME.primary}
                      />
                      <Text style={styles.duePreviewText}>
                        {act.task.startAt ? '时段：' : '截止：'}
                        {formatTaskTimeRange(act.task.startAt, act.task.dueAt)}
                      </Text>
                    </View>

                    <View style={styles.quickShiftRow}>
                      <Text style={styles.quickShiftHint}>快捷调时：</Text>
                      <Pressable
                        style={styles.shiftBtn}
                        onPress={() => shiftDueHours(idx, -24)}
                      >
                        <Text style={styles.shiftBtnText}>-1天</Text>
                      </Pressable>
                      <Pressable
                        style={styles.shiftBtn}
                        onPress={() => shiftDueHours(idx, -2)}
                      >
                        <Text style={styles.shiftBtnText}>-2h</Text>
                      </Pressable>
                      <Pressable
                        style={styles.shiftBtn}
                        onPress={() => shiftDueHours(idx, 2)}
                      >
                        <Text style={styles.shiftBtnText}>+2h</Text>
                      </Pressable>
                      <Pressable
                        style={styles.shiftBtn}
                        onPress={() => shiftDueHours(idx, 24)}
                      >
                        <Text style={styles.shiftBtnText}>+1天</Text>
                      </Pressable>
                    </View>
                  </View>
                );
              }

              if (act.type === 'SET_ALARM') {
                const hh = String(act.alarm.hour).padStart(2, '0');
                const mm = String(act.alarm.minute).padStart(2, '0');
                return (
                  <View
                    key={`alm_${idx}`}
                    style={[styles.card, !checked && styles.cardUnchecked]}
                  >
                    <Pressable
                      style={styles.cardTopRow}
                      onPress={() => toggleIndex(idx)}
                    >
                      <View style={styles.badgeAlarm}>
                        <Ionicons
                          name="alarm-outline"
                          size={13}
                          color={THEME.teal}
                        />
                        <Text style={styles.badgeAlarmText}>系统真闹钟</Text>
                      </View>
                      <Ionicons
                        name={checked ? 'checkbox' : 'square-outline'}
                        size={22}
                        color={checked ? THEME.primary : THEME.textMuted}
                      />
                    </Pressable>
                    <Text style={styles.alarmBigTime}>
                      {hh}:{mm}
                    </Text>
                    <Text style={styles.targetTitle}>{act.alarm.label}</Text>
                  </View>
                );
              }

              return null;
            })}
          </ScrollView>

          <View style={styles.footerRow}>
            <Pressable style={styles.cancelBtn} onPress={clearPendingReview}>
              <Text style={styles.cancelBtnText}>放弃</Text>
            </Pressable>
            <Pressable
              style={[
                styles.confirmBtn,
                submitting && { opacity: 0.65 },
              ]}
              disabled={submitting}
              onPress={handleConfirm}
            >
              <Ionicons name="checkmark-circle" size={18} color="#FFFFFF" />
              <Text style={styles.confirmBtnText}>
                {submitting
                  ? '正在同步日历与提醒...'
                  : `确认应用 (${selectedActions.length})`}
              </Text>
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
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: THEME.bg,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 26,
    maxHeight: '88%',
    borderTopWidth: 1,
    borderColor: THEME.border,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: THEME.borderStrong,
    alignSelf: 'center',
    marginBottom: 12,
  },
  multiNodeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: THEME.surface,
    borderWidth: 1,
    borderColor: THEME.border,
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 8,
    marginBottom: 10,
  },
  multiNodeLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  multiNodeText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  selectAllBtn: {
    backgroundColor: THEME.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  selectAllBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.primary,
  },
  notesPreview: {
    fontSize: 12,
    lineHeight: 17,
    color: THEME.textSecondary,
    backgroundColor: THEME.surfaceSubtle,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
    marginBottom: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  summaryBanner: {
    backgroundColor: THEME.surfaceAccent,
    color: THEME.primaryDark,
    fontSize: 13,
    lineHeight: 19,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    marginBottom: 12,
  },
  list: {
    maxHeight: 440,
  },
  listContent: {
    gap: 12,
    paddingBottom: 10,
  },
  card: {
    backgroundColor: THEME.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  diffCard: {
    borderColor: '#F59E0B',
    borderWidth: 1.5,
  },
  cardUnchecked: {
    opacity: 0.5,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  badgeUpdate: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: THEME.warningSoft,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  badgeUpdateText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.warning,
  },
  badgeNew: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: THEME.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  badgeNewText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.primary,
  },
  badgeAlarm: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: THEME.tealSoft,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  badgeAlarmText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.teal,
  },
  targetTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: THEME.textPrimary,
    marginBottom: 4,
  },
  reasonText: {
    fontSize: 12,
    color: THEME.textSecondary,
    marginBottom: 10,
  },
  diffBox: {
    backgroundColor: THEME.bg,
    borderRadius: 12,
    padding: 10,
    gap: 10,
  },
  noDiffText: {
    fontSize: 13,
    color: THEME.textMuted,
  },
  diffFieldRow: {
    gap: 4,
  },
  diffFieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  diffBeforeAfter: {
    gap: 2,
  },
  beforePill: {
    flexDirection: 'row',
    backgroundColor: THEME.dangerSoft,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
  },
  beforeLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.danger,
  },
  beforeText: {
    fontSize: 12,
    color: THEME.danger,
    textDecorationLine: 'line-through',
    flex: 1,
  },
  afterPill: {
    flexDirection: 'row',
    backgroundColor: THEME.successSoft,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 8,
  },
  afterLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.success,
  },
  afterText: {
    fontSize: 13,
    fontWeight: '600',
    color: THEME.success,
    flex: 1,
  },
  titleInput: {
    fontSize: 15,
    fontWeight: '700',
    color: THEME.textPrimary,
    borderBottomWidth: 1,
    borderBottomColor: THEME.border,
    paddingVertical: 6,
    marginBottom: 8,
  },
  inlineFields: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  subInput: {
    backgroundColor: THEME.bg,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 13,
    color: THEME.textPrimary,
  },
  duePreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  duePreviewText: {
    fontSize: 13,
    fontWeight: '600',
    color: THEME.primary,
  },
  quickShiftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
  },
  quickShiftHint: {
    fontSize: 12,
    color: THEME.textMuted,
  },
  shiftBtn: {
    backgroundColor: THEME.surfaceSubtle,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  shiftBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  alarmBigTime: {
    fontSize: 28,
    fontWeight: '800',
    color: THEME.textPrimary,
    marginVertical: 2,
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  cancelBtn: {
    paddingHorizontal: 18,
    paddingVertical: 13,
    borderRadius: 14,
    backgroundColor: THEME.surfaceSubtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  confirmBtn: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 13,
    borderRadius: 14,
    backgroundColor: THEME.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  confirmBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
}
