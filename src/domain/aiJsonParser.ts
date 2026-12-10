import type {
  AIAction,
  AIActionEnvelope,
  BellPeriod,
  CourseDraft,
  TaskPriority,
} from './types.ts';
import { parseWeekExpression } from './timetableMath.ts';

function extractJsonString(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fenceMatch && fenceMatch[1]) {
    return fenceMatch[1].trim();
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

function normalizePriority(val: unknown): TaskPriority {
  if (val === 'high' || val === 'medium' || val === 'low') return val;
  return 'medium';
}

function normalizeIsoDate(raw: unknown, fallbackNow: Date): string {
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = new Date(raw.trim());
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }
  const fallback = new Date(fallbackNow.getTime() + 24 * 60 * 60 * 1000);
  fallback.setHours(23, 59, 0, 0);
  return fallback.toISOString();
}

function normalizeHHMM(raw: unknown): string | null {
  const s = String(raw ?? '')
    .trim()
    .replace(/：/g, ':');
  const m = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function extractAndValidateAIEnvelope(
  rawContent: string,
  fallbackNow = new Date()
): AIActionEnvelope {
  if (!rawContent || !rawContent.trim()) {
    throw new Error('AI 返回内容为空，请重试');
  }

  const jsonCandidate = extractJsonString(rawContent);
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(jsonCandidate) as Record<string, unknown>;
  } catch {
    throw new Error('AI 返回的格式无法解析为有效 JSON，请重试或换一张更清晰的图');
  }

  const summary =
    typeof parsed.summary === 'string' && parsed.summary.trim()
      ? parsed.summary.trim()
      : '已完成智能识别';

  const rawActions = Array.isArray(parsed.actions) ? parsed.actions : [];
  const actions: AIAction[] = [];

  for (const item of rawActions) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const type = obj.type;

    if (type === 'CREATE_TASK' && obj.task && typeof obj.task === 'object') {
      const t = obj.task as Record<string, unknown>;
      const title = String(t.title ?? '').trim();
      if (!title) continue;
      const dueAt = normalizeIsoDate(t.dueAt, fallbackNow);
      let startAt: string | undefined;
      if (typeof t.startAt === 'string' && t.startAt.trim()) {
        const parsedStart = new Date(t.startAt.trim());
        const parsedDue = new Date(dueAt);
        if (
          !Number.isNaN(parsedStart.getTime()) &&
          !Number.isNaN(parsedDue.getTime()) &&
          parsedStart.getTime() < parsedDue.getTime()
        ) {
          startAt = parsedStart.toISOString();
        }
      }
      const subtasks = Array.isArray(t.subtasks)
        ? t.subtasks
            .map((s) =>
              typeof s === 'string'
                ? s.trim()
                : s && typeof s === 'object' && typeof (s as { title?: unknown }).title === 'string'
                ? String((s as { title: string }).title).trim()
                : ''
            )
            .filter(Boolean)
            .slice(0, 8)
        : undefined;
      actions.push({
        type: 'CREATE_TASK',
        task: {
          title,
          courseName: String(t.courseName ?? t.courseOrGroup ?? '').trim(),
          startAt,
          dueAt,
          location: String(t.location ?? '').trim(),
          priority: normalizePriority(t.priority),
          notes: String(t.notes ?? '').trim(),
          subtasks: subtasks && subtasks.length > 0 ? subtasks : undefined,
          remindOffsetsMin: Array.isArray(t.remindOffsetsMin)
            ? t.remindOffsetsMin.map(Number).filter((n) => !Number.isNaN(n) && n >= 0)
            : [1440, 180, 30],
        },
      });
    } else if (
      type === 'UPDATE_TASK' &&
      typeof obj.targetTaskId === 'string' &&
      obj.patch &&
      typeof obj.patch === 'object'
    ) {
      const p = obj.patch as Record<string, unknown>;
      const cleanPatch: Record<string, unknown> = {};
      if (typeof p.title === 'string' && p.title.trim()) cleanPatch.title = p.title.trim();
      if (typeof p.courseName === 'string') cleanPatch.courseName = p.courseName.trim();
      if (typeof p.startAt === 'string') {
        const trimmedStart = p.startAt.trim();
        if (!trimmedStart) {
          cleanPatch.startAt = '';
        } else {
          const dtStart = new Date(trimmedStart);
          if (!Number.isNaN(dtStart.getTime())) {
            cleanPatch.startAt = dtStart.toISOString();
          }
        }
      }
      if (typeof p.dueAt === 'string' && p.dueAt.trim()) {
        const dt = new Date(p.dueAt.trim());
        if (!Number.isNaN(dt.getTime())) {
          cleanPatch.dueAt = dt.toISOString();
        }
      }
      if (typeof p.location === 'string') cleanPatch.location = p.location.trim();
      if (p.priority === 'high' || p.priority === 'medium' || p.priority === 'low') {
        cleanPatch.priority = p.priority;
      }
      if (p.status === 'todo' || p.status === 'in_progress' || p.status === 'done') {
        cleanPatch.status = p.status;
      }
      if (typeof p.notes === 'string') cleanPatch.notes = p.notes.trim();

      actions.push({
        type: 'UPDATE_TASK',
        targetTaskId: obj.targetTaskId.trim(),
        confidence: typeof obj.confidence === 'number' ? obj.confidence : 0.9,
        reason: String(obj.reason ?? '根据最新消息自动识别变更').trim(),
        patch: cleanPatch,
      });
    } else if (type === 'SET_ALARM' && obj.alarm && typeof obj.alarm === 'object') {
      const a = obj.alarm as Record<string, unknown>;
      const hour = Math.min(23, Math.max(0, Math.floor(Number(a.hour ?? 8))));
      const minute = Math.min(59, Math.max(0, Math.floor(Number(a.minute ?? 0))));
      const rawDays = Array.isArray(a.isoDaysOfWeek)
        ? a.isoDaysOfWeek
        : Array.isArray(a.daysOfWeek)
        ? a.daysOfWeek
        : [];
      const isoDaysOfWeek = rawDays
        .map(Number)
        .filter((d) => Number.isInteger(d) && d >= 1 && d <= 7);

      actions.push({
        type: 'SET_ALARM',
        alarm: {
          hour,
          minute,
          label: String(a.label ?? '智能闹钟').trim() || '智能闹钟',
          isoDaysOfWeek,
          skipUi: a.skipUi !== false,
        },
      });
    } else if (type === 'PARSE_TIMETABLE' && Array.isArray(obj.courses)) {
      const courses: CourseDraft[] = [];
      for (const rawCourse of obj.courses) {
        if (!rawCourse || typeof rawCourse !== 'object') continue;
        const c = rawCourse as Record<string, unknown>;
        const name = String(c.name ?? '').trim();
        if (!name) continue;
        const dayOfWeek = Math.min(7, Math.max(1, Math.round(Number(c.dayOfWeek ?? 1))));
        const startPeriod = Math.min(12, Math.max(1, Math.round(Number(c.startPeriod ?? 1))));
        const endPeriod = Math.min(
          12,
          Math.max(startPeriod, Math.round(Number(c.endPeriod ?? startPeriod)))
        );
        const weekExpr = String(c.weekExpr ?? '1-16周').trim();
        const activeWeeks =
          Array.isArray(c.activeWeeks) && c.activeWeeks.length > 0
            ? c.activeWeeks
                .map(Number)
                .filter((w) => Number.isInteger(w) && w >= 1 && w <= 25)
            : parseWeekExpression(weekExpr);

        const customStartTime = normalizeHHMM(
          typeof c.customStartTime === 'string' ? c.customStartTime : ''
        );
        const customEndTime = normalizeHHMM(
          typeof c.customEndTime === 'string' ? c.customEndTime : ''
        );
        const specificDate =
          typeof c.specificDate === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(c.specificDate.trim())
            ? c.specificDate.trim()
            : undefined;
        const itemType =
          c.itemType === 'event' || (customStartTime && customEndTime)
            ? 'event'
            : 'course';

        courses.push({
          name,
          teacher: String(c.teacher ?? '').trim(),
          classroom: String(c.classroom ?? '').trim(),
          dayOfWeek,
          startPeriod,
          endPeriod,
          weekExpr,
          activeWeeks,
          notes: String(c.notes ?? '').trim(),
          itemType,
          customStartTime: customStartTime || undefined,
          customEndTime: customEndTime || undefined,
          specificDate,
        });
      }
      if (courses.length > 0) {
        actions.push({ type: 'PARSE_TIMETABLE', courses });
      }
    } else if (type === 'PARSE_BELL_SCHEDULE' && Array.isArray(obj.periods)) {
      const periods: BellPeriod[] = [];
      for (const rawPeriod of obj.periods) {
        if (!rawPeriod || typeof rawPeriod !== 'object') continue;
        const p = rawPeriod as Record<string, unknown>;
        const period = Math.round(Number(p.period ?? 0));
        const startTime = normalizeHHMM(p.startTime);
        const endTime = normalizeHHMM(p.endTime);
        if (period >= 1 && period <= 14 && startTime && endTime) {
          periods.push({ period, startTime, endTime });
        }
      }
      if (periods.length > 0) {
        actions.push({
          type: 'PARSE_BELL_SCHEDULE',
          periods: periods.sort((a, b) => a.period - b.period),
        });
      }
    }
  }

  return { summary, actions };
}
