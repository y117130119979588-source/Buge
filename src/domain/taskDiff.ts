import type {
  TaskDiffField,
  TaskItem,
  TaskPatch,
  TaskPriority,
  TaskRevision,
  TaskSnapshot,
  TaskStatus,
} from './types.ts';

const FIELD_LABELS: Record<keyof TaskSnapshot, string> = {
  title: '事项名称',
  courseName: '所属课程/来源',
  dueAt: '截止时间',
  location: '地点/提交方式',
  priority: '优先级',
  status: '完成状态',
  notes: '备注要求',
};

const PRIORITY_TEXT: Record<TaskPriority, string> = {
  high: '紧急重要',
  medium: '普通',
  low: '低优先',
};

const STATUS_TEXT: Record<TaskStatus, string> = {
  todo: '待完成',
  in_progress: '进行中',
  done: '已完成',
};

export function formatReadableDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso || '未设置';
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${month}月${day}日 (${weekdays[d.getDay()]}) ${hh}:${mm}`;
}

function formatFieldDisplay<K extends keyof TaskSnapshot>(
  field: K,
  val: TaskSnapshot[K]
): string {
  if (val === undefined || val === null || val === '') return '（空）';
  if (field === 'dueAt') return formatReadableDateTime(String(val));
  if (field === 'priority') return PRIORITY_TEXT[val as TaskPriority] ?? String(val);
  if (field === 'status') return STATUS_TEXT[val as TaskStatus] ?? String(val);
  return String(val);
}

export function extractTaskSnapshot(task: TaskItem): TaskSnapshot {
  return {
    title: task.title,
    courseName: task.courseName,
    dueAt: task.dueAt,
    location: task.location,
    priority: task.priority,
    status: task.status,
    notes: task.notes,
  };
}

export function buildTaskDiffFields(
  existing: TaskItem,
  patch: TaskPatch
): TaskDiffField[] {
  const diffs: TaskDiffField[] = [];
  const keys: Array<keyof TaskSnapshot> = [
    'title',
    'courseName',
    'dueAt',
    'location',
    'priority',
    'status',
    'notes',
  ];

  for (const key of keys) {
    const nextVal = patch[key];
    if (nextVal === undefined) continue;

    const curVal = existing[key];
    if (key === 'dueAt') {
      const curTime = new Date(String(curVal)).getTime();
      const nextTime = new Date(String(nextVal)).getTime();
      if (!Number.isNaN(curTime) && !Number.isNaN(nextTime) && curTime === nextTime) {
        continue;
      }
    } else if (String(curVal).trim() === String(nextVal).trim()) {
      continue;
    }

    diffs.push({
      field: key,
      label: FIELD_LABELS[key],
      beforeValue: formatFieldDisplay(key, curVal),
      afterValue: formatFieldDisplay(key, nextVal as TaskSnapshot[typeof key]),
    });
  }

  return diffs;
}

export function applyTaskPatchWithRevision(
  existing: TaskItem,
  patch: TaskPatch,
  reason: string,
  nowIso = new Date().toISOString()
): { updatedTask: TaskItem; revision: TaskRevision } {
  const beforeSnapshot = extractTaskSnapshot(existing);

  const updatedTask: TaskItem = {
    ...existing,
    title: patch.title !== undefined ? patch.title : existing.title,
    courseName:
      patch.courseName !== undefined ? patch.courseName : existing.courseName,
    dueAt: patch.dueAt !== undefined ? patch.dueAt : existing.dueAt,
    location: patch.location !== undefined ? patch.location : existing.location,
    priority: patch.priority !== undefined ? patch.priority : existing.priority,
    status: patch.status !== undefined ? patch.status : existing.status,
    notes: patch.notes !== undefined ? patch.notes : existing.notes,
    remindOffsetsMin:
      patch.remindOffsetsMin !== undefined
        ? patch.remindOffsetsMin
        : existing.remindOffsetsMin,
    subtasks:
      patch.subtasks !== undefined ? patch.subtasks : existing.subtasks ?? [],
    recurrence:
      patch.recurrence !== undefined
        ? patch.recurrence
        : existing.recurrence ?? 'none',
    revisionCount: existing.revisionCount + 1,
    updatedAt: nowIso,
  };

  const afterSnapshot = extractTaskSnapshot(updatedTask);
  const revision: TaskRevision = {
    id: `rev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    taskId: existing.id,
    beforeSnapshot,
    afterSnapshot,
    changeReason: reason || '手动或AI更新事项',
    createdAt: nowIso,
  };

  return { updatedTask, revision };
}

export function rollbackTaskWithRevision(
  current: TaskItem,
  revision: TaskRevision,
  nowIso = new Date().toISOString()
): TaskItem {
  const snap = revision.beforeSnapshot;
  return {
    ...current,
    title: snap.title,
    courseName: snap.courseName,
    dueAt: snap.dueAt,
    location: snap.location,
    priority: snap.priority,
    status: snap.status,
    notes: snap.notes,
    updatedAt: nowIso,
  };
}
