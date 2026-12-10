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
import type {
  TaskItem,
  TaskRecurrence,
  TaskRevision,
  TaskSubtask,
} from '../domain/types.ts';
import { getRevisionsForTask } from '../db/database.ts';
import {
  formatReadableDateTime,
  formatTaskTimeRange,
} from '../domain/taskDiff.ts';
import { useAppStore } from '../store/AppContext.tsx';

export function TaskDetailModal({
  task,
  onClose,
  onStartFocus,
}: {
  task: TaskItem | null;
  onClose: () => void;
  onStartFocus?: (task: TaskItem) => void;
}) {
  const { theme: THEME } = useTheme();
  const styles = useMemo(() => createStyles(THEME), [THEME]);
  const {
    applyManualTaskEdit,
    rollbackTaskToRevision,
    removeTask,
    toggleTaskStatus,
  } = useAppStore();

  const [title, setTitle] = useState('');
  const [courseName, setCourseName] = useState('');
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [startAt, setStartAt] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [subtasks, setSubtasks] = useState<TaskSubtask[]>([]);
  const [newSubtaskText, setNewSubtaskText] = useState('');
  const [recurrence, setRecurrence] = useState<TaskRecurrence>('none');
  const [revisions, setRevisions] = useState<TaskRevision[]>([]);

  useEffect(() => {
    if (task) {
      setTitle(task.title);
      setCourseName(task.courseName);
      setLocation(task.location);
      setNotes(task.notes);
      setStartAt(task.startAt ?? '');
      setDueAt(task.dueAt);
      setSubtasks(task.subtasks ?? []);
      setNewSubtaskText('');
      setRecurrence(task.recurrence ?? 'none');
      getRevisionsForTask(task.id)
        .then(setRevisions)
        .catch(() => setRevisions([]));
    }
  }, [task]);

  if (!task) return null;

  const shiftHours = (h: number) => {
    const cur = new Date(dueAt);
    const base = Number.isNaN(cur.getTime()) ? new Date() : cur;
    setDueAt(new Date(base.getTime() + h * 3600 * 1000).toISOString());
  };

  const shiftStartHours = (h: number) => {
    const cur = new Date(startAt || dueAt);
    const base = Number.isNaN(cur.getTime()) ? new Date() : cur;
    const nextStart = new Date(base.getTime() + h * 3600 * 1000);
    const dueDate = new Date(dueAt);
    if (!Number.isNaN(dueDate.getTime()) && nextStart.getTime() >= dueDate.getTime()) {
      // Keep startAt strictly before dueAt (push dueAt forward by 1h if needed)
      setDueAt(new Date(nextStart.getTime() + 60 * 60 * 1000).toISOString());
    }
    setStartAt(nextStart.toISOString());
  };

  const toggleTimeRangeMode = () => {
    if (startAt) {
      setStartAt('');
    } else {
      const dueDate = new Date(dueAt);
      const base = Number.isNaN(dueDate.getTime()) ? new Date() : dueDate;
      // Default to 2 hours before end time
      setStartAt(new Date(base.getTime() - 2 * 3600 * 1000).toISOString());
    }
  };

  const handleAddSubtask = () => {
    const text = newSubtaskText.trim();
    if (!text) return;
    setSubtasks((prev) => [
      ...prev,
      { id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, title: text, done: false },
    ]);
    setNewSubtaskText('');
  };

  const handleSave = async () => {
    await applyManualTaskEdit(
      task.id,
      {
        title: title.trim() || task.title,
        courseName: courseName.trim(),
        location: location.trim(),
        notes: notes.trim(),
        startAt: startAt.trim(),
        dueAt,
        subtasks,
        recurrence,
      },
      '手动微调事项信息'
    );
    onClose();
  };

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.topRow}>
            <Text style={styles.sheetTitle}>DDL 详情与迭代历史</Text>
            <Pressable onPress={onClose} hitSlop={12}>
              <Ionicons name="close" size={22} color={THEME.textSecondary} />
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ gap: 10, paddingBottom: 16 }}
          >
            <View style={styles.statusRow}>
              <Pressable
                style={[
                  styles.statusChip,
                  task.status === 'done' && styles.statusChipDone,
                ]}
                onPress={async () => {
                  await toggleTaskStatus(task.id);
                  onClose();
                }}
              >
                <Ionicons
                  name={
                    task.status === 'done'
                      ? 'checkmark-circle'
                      : 'ellipse-outline'
                  }
                  size={17}
                  color={task.status === 'done' ? THEME.success : THEME.primary}
                />
                <Text style={styles.statusChipText}>
                  {task.status === 'done' ? '已完成（点击恢复待办）' : '标记为已完成'}
                </Text>
              </Pressable>

              {onStartFocus && task.status !== 'done' ? (
                <Pressable
                  style={styles.focusChipBtn}
                  onPress={() => {
                    onClose();
                    onStartFocus(task);
                  }}
                >
                  <Ionicons name="timer-outline" size={14} color="#FFFFFF" />
                  <Text style={styles.focusChipText}>🍅 番茄专注</Text>
                </Pressable>
              ) : null}

              {task.calendarEventId ? (
                <View style={styles.calSyncBadge}>
                  <Ionicons
                    name="calendar-outline"
                    size={13}
                    color={THEME.teal}
                  />
                  <Text style={styles.calSyncText}>已同步系统日历</Text>
                </View>
              ) : null}
            </View>

            <Text style={styles.fieldLabel}>事项名称</Text>
            <TextInput
              style={styles.input}
              value={title}
              onChangeText={setTitle}
            />

            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>所属课程/来源</Text>
                <TextInput
                  style={styles.input}
                  value={courseName}
                  onChangeText={setCourseName}
                  placeholder="如：高等数学"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.fieldLabel}>地点/提交平台</Text>
                <TextInput
                  style={styles.input}
                  value={location}
                  onChangeText={setLocation}
                  placeholder="如：学习通 / 教三201"
                />
              </View>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={styles.fieldLabel}>
                {startAt
                  ? `时间段：${formatTaskTimeRange(startAt, dueAt)}`
                  : `截止时间：${formatReadableDateTime(dueAt)}`}
              </Text>
              <Pressable
                style={[
                  styles.shiftPill,
                  startAt ? { backgroundColor: THEME.primary } : undefined,
                ]}
                onPress={toggleTimeRangeMode}
              >
                <Text
                  style={[
                    styles.shiftPillText,
                    startAt ? { color: '#FFFFFF' } : undefined,
                  ]}
                >
                  {startAt ? '✓ 时间段模式' : '+ 设为时间段'}
                </Text>
              </Pressable>
            </View>

            {startAt ? (
              <>
                <Text style={styles.fieldLabel}>
                  开始时间：{formatReadableDateTime(startAt)}
                </Text>
                <View style={styles.shiftRow}>
                  {[
                    { label: '-1天', h: -24 },
                    { label: '-1小时', h: -1 },
                    { label: '+1小时', h: 1 },
                    { label: '+1天', h: 24 },
                  ].map((b) => (
                    <Pressable
                      key={`start_${b.label}`}
                      style={styles.shiftPill}
                      onPress={() => shiftStartHours(b.h)}
                    >
                      <Text style={styles.shiftPillText}>{b.label}</Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={styles.fieldLabel}>
                  结束/截止时间：{formatReadableDateTime(dueAt)}
                </Text>
              </>
            ) : null}

            <View style={styles.shiftRow}>
              {[
                { label: '-1天', h: -24 },
                { label: '-1小时', h: -1 },
                { label: '+1小时', h: 1 },
                { label: '+1天', h: 24 },
                { label: '+1周', h: 168 },
              ].map((b) => (
                <Pressable
                  key={b.label}
                  style={styles.shiftPill}
                  onPress={() => shiftHours(b.h)}
                >
                  <Text style={styles.shiftPillText}>{b.label}</Text>
                </Pressable>
              ))}
            </View>

            {/* Recurrence Picker */}
            <Text style={styles.fieldLabel}>重复周期</Text>
            <View style={styles.shiftRow}>
              {(
                [
                  { id: 'none', label: '不重复' },
                  { id: 'daily', label: '🔁 每天重复' },
                  { id: 'weekly', label: '🔁 每周重复' },
                ] as const
              ).map((r) => {
                const active = recurrence === r.id;
                return (
                  <Pressable
                    key={r.id}
                    style={[
                      styles.shiftPill,
                      active && { backgroundColor: THEME.primary },
                    ]}
                    onPress={() => setRecurrence(r.id)}
                  >
                    <Text
                      style={[
                        styles.shiftPillText,
                        active && { color: '#FFFFFF' },
                      ]}
                    >
                      {r.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Subtasks Checklist */}
            <View style={styles.checklistBox}>
              <View style={styles.checklistHeader}>
                <Text style={styles.historyHeader}>
                  ✅ 子任务拆分清单 ({subtasks.filter((s) => s.done).length}/
                  {subtasks.length})
                </Text>
              </View>
              {subtasks.map((s) => (
                <View key={s.id} style={styles.subtaskRow}>
                  <Pressable
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}
                    onPress={() =>
                      setSubtasks((prev) =>
                        prev.map((item) =>
                          item.id === s.id ? { ...item, done: !item.done } : item
                        )
                      )
                    }
                  >
                    <Ionicons
                      name={s.done ? 'checkbox' : 'square-outline'}
                      size={18}
                      color={s.done ? THEME.success : THEME.primary}
                    />
                    <Text
                      style={[
                        styles.subtaskTitle,
                        s.done && styles.subtaskTitleDone,
                      ]}
                    >
                      {s.title}
                    </Text>
                  </Pressable>
                  <Pressable
                    hitSlop={8}
                    onPress={() =>
                      setSubtasks((prev) => prev.filter((item) => item.id !== s.id))
                    }
                  >
                    <Ionicons name="close" size={16} color={THEME.textMuted} />
                  </Pressable>
                </View>
              ))}
              <View style={styles.addSubtaskRow}>
                <TextInput
                  style={[styles.input, { flex: 1, paddingVertical: 7 }]}
                  value={newSubtaskText}
                  onChangeText={setNewSubtaskText}
                  placeholder="拆分一个小步骤，如：画完电路仿真..."
                  placeholderTextColor={THEME.textMuted}
                  onSubmitEditing={handleAddSubtask}
                />
                <Pressable
                  style={styles.addSubtaskBtn}
                  onPress={handleAddSubtask}
                >
                  <Ionicons name="add" size={18} color="#FFFFFF" />
                </Pressable>
              </View>
            </View>

            <Text style={styles.fieldLabel}>备注与作业要求</Text>
            <TextInput
              style={[styles.input, { minHeight: 68, textAlignVertical: 'top' }]}
              multiline
              value={notes}
              onChangeText={setNotes}
              placeholder="补充提交格式或注意事项..."
            />

            {/* Revision Evolution History */}
            <View style={styles.historySection}>
              <Text style={styles.historyHeader}>
                📜 变更迭代记录 ({revisions.length})
              </Text>
              {revisions.length === 0 ? (
                <Text style={styles.historyEmpty}>
                  暂无变更记录。后续上传延期或改地点的新截图时，变更历史会自动沉淀在这里。
                </Text>
              ) : (
                revisions.map((rev) => (
                  <View key={rev.id} style={styles.revCard}>
                    <View style={styles.revTopRow}>
                      <Text style={styles.revReason}>{rev.changeReason}</Text>
                      <Pressable
                        style={styles.rollbackBtn}
                        onPress={async () => {
                          await rollbackTaskToRevision(task, rev);
                          onClose();
                        }}
                      >
                        <Ionicons
                          name="arrow-undo-outline"
                          size={13}
                          color={THEME.primary}
                        />
                        <Text style={styles.rollbackText}>撤回此版</Text>
                      </Pressable>
                    </View>
                    <Text style={styles.revDetail}>
                      原截止：{formatReadableDateTime(rev.beforeSnapshot.dueAt)} → 新截止：
                      {formatReadableDateTime(rev.afterSnapshot.dueAt)}
                    </Text>
                  </View>
                ))
              )}
            </View>
          </ScrollView>

          <View style={styles.bottomActions}>
            <Pressable
              style={styles.deleteBtn}
              onPress={async () => {
                await removeTask(task.id);
                onClose();
              }}
            >
              <Ionicons name="trash-outline" size={18} color={THEME.danger} />
            </Pressable>
            <Pressable style={styles.saveBtn} onPress={handleSave}>
              <Text style={styles.saveBtnText}>保存修改并更新提醒</Text>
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
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: THEME.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 26,
    maxHeight: '88%',
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: THEME.surfaceAccent,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  statusChipDone: {
    backgroundColor: THEME.successSoft,
  },
  statusChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: THEME.textPrimary,
  },
  calSyncBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: THEME.tealSoft,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
  },
  calSyncText: {
    fontSize: 11,
    fontWeight: '600',
    color: THEME.teal,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.textSecondary,
    marginTop: 4,
    marginBottom: 3,
  },
  input: {
    backgroundColor: THEME.bg,
    borderRadius: 11,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 14,
    color: THEME.textPrimary,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  shiftRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  shiftPill: {
    backgroundColor: THEME.surfaceSubtle,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  shiftPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  historySection: {
    marginTop: 8,
    backgroundColor: THEME.bg,
    borderRadius: 14,
    padding: 12,
    gap: 8,
  },
  historyHeader: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  historyEmpty: {
    fontSize: 12,
    lineHeight: 18,
    color: THEME.textMuted,
  },
  revCard: {
    backgroundColor: THEME.surface,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 4,
  },
  revTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  revReason: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textPrimary,
    flex: 1,
  },
  rollbackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: THEME.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 7,
  },
  rollbackText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.primary,
  },
  revDetail: {
    fontSize: 11,
    color: THEME.textSecondary,
  },
  bottomActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  deleteBtn: {
    width: 46,
    height: 46,
    borderRadius: 13,
    backgroundColor: THEME.dangerSoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  saveBtn: {
    flex: 1,
    height: 46,
    borderRadius: 13,
    backgroundColor: THEME.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  saveBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  focusChipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: THEME.primary,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
  },
  focusChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  checklistBox: {
    backgroundColor: THEME.bg,
    borderRadius: 14,
    padding: 12,
    gap: 8,
  },
  checklistHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  subtaskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 3,
  },
  subtaskTitle: {
    fontSize: 13,
    color: THEME.textPrimary,
    flex: 1,
  },
  subtaskTitleDone: {
    textDecorationLine: 'line-through',
    color: THEME.textMuted,
  },
  addSubtaskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  addSubtaskBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: THEME.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
}
