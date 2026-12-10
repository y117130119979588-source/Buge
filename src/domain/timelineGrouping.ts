import type { TaskItem } from './types.ts';

export type CountdownUrgency = 'overdue' | 'critical' | 'soon' | 'normal' | 'done';

export interface CountdownBadge {
  label: string;
  urgency: CountdownUrgency;
}

export interface TimelineSection {
  key: string;
  title: string;
  accentColor: string;
  items: TaskItem[];
}

export function getCountdownBadge(task: TaskItem, now = new Date()): CountdownBadge {
  if (task.status === 'done') {
    return { label: '已完成', urgency: 'done' };
  }

  const due = new Date(task.dueAt);
  if (Number.isNaN(due.getTime())) {
    return { label: '待定时间', urgency: 'normal' };
  }

  const start = task.startAt ? new Date(task.startAt) : null;
  const hasValidRange =
    start !== null &&
    !Number.isNaN(start.getTime()) &&
    start.getTime() < due.getTime();

  const diffMs = due.getTime() - now.getTime();
  const absMin = Math.round(Math.abs(diffMs) / 60000);

  if (diffMs < 0) {
    if (absMin < 60) return { label: `已逾期 ${absMin}分钟`, urgency: 'overdue' };
    const hours = Math.floor(absMin / 60);
    if (hours < 24) return { label: `已逾期 ${hours}小时`, urgency: 'overdue' };
    return { label: `已逾期 ${Math.floor(hours / 24)}天`, urgency: 'overdue' };
  }

  if (hasValidRange && start) {
    const untilStartMs = start.getTime() - now.getTime();
    if (untilStartMs <= 0) {
      // Currently inside the time range window!
      if (absMin < 60) {
        return { label: `进行中 · 剩${Math.max(1, absMin)}分`, urgency: 'critical' };
      }
      const hours = Math.floor(absMin / 60);
      if (hours < 24) {
        return {
          label: `进行中 · 剩${hours}h`,
          urgency: hours < 6 ? 'critical' : 'soon',
        };
      }
      return {
        label: `进行中 · 剩${Math.floor(hours / 24)}天`,
        urgency: 'soon',
      };
    }

    const startMin = Math.round(untilStartMs / 60000);
    if (startMin < 60) {
      return { label: `${Math.max(1, startMin)}分后开始`, urgency: 'critical' };
    }
    const startHours = Math.floor(startMin / 60);
    if (startHours < 6) {
      return { label: `${startHours}h后开始`, urgency: 'critical' };
    }
    if (startHours < 24) {
      return { label: `${startHours}h后开始`, urgency: 'soon' };
    }
    const startDays = Math.floor(startHours / 24);
    return {
      label: `${startDays}天后开始`,
      urgency: startDays <= 3 ? 'soon' : 'normal',
    };
  }

  if (absMin < 60) {
    return { label: `剩 ${Math.max(1, absMin)}分钟`, urgency: 'critical' };
  }

  const hours = Math.floor(absMin / 60);
  if (hours < 6) {
    const remMin = absMin % 60;
    return {
      label: remMin > 0 ? `剩 ${hours}h ${remMin}m` : `剩 ${hours}小时`,
      urgency: 'critical',
    };
  }

  if (hours < 24) {
    return { label: `剩 ${hours}小时`, urgency: 'soon' };
  }

  const days = Math.floor(hours / 24);
  if (days <= 3) {
    return { label: `剩 ${days}天`, urgency: 'soon' };
  }

  return { label: `剩 ${days}天`, urgency: 'normal' };
}

export function groupTasksIntoTimeline(
  tasks: TaskItem[],
  now = new Date()
): { activeSections: TimelineSection[]; completedItems: TaskItem[] } {
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tomorrowStart = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1
  );
  const dayAfterTomorrowStart = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 2
  );
  const weekEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 8);

  const overdue: TaskItem[] = [];
  const today: TaskItem[] = [];
  const tomorrow: TaskItem[] = [];
  const upcomingWeek: TaskItem[] = [];
  const later: TaskItem[] = [];
  const completedItems: TaskItem[] = [];

  const sorted = [...tasks].sort(
    (a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime()
  );

  for (const t of sorted) {
    if (t.status === 'done') {
      completedItems.push(t);
      continue;
    }

    const due = new Date(t.dueAt);
    const start = t.startAt ? new Date(t.startAt) : null;
    const isOngoingRange =
      start !== null &&
      !Number.isNaN(start.getTime()) &&
      start.getTime() <= now.getTime() &&
      due.getTime() >= now.getTime();

    if (due.getTime() < now.getTime()) {
      overdue.push(t);
    } else if (
      isOngoingRange ||
      (due.getTime() >= todayStart.getTime() && due.getTime() < tomorrowStart.getTime())
    ) {
      today.push(t);
    } else if (
      due.getTime() >= tomorrowStart.getTime() &&
      due.getTime() < dayAfterTomorrowStart.getTime()
    ) {
      tomorrow.push(t);
    } else if (due.getTime() < weekEnd.getTime()) {
      upcomingWeek.push(t);
    } else {
      later.push(t);
    }
  }

  const rawSections: TimelineSection[] = [
    { key: 'overdue', title: '已逾期 · 请尽快处理', accentColor: '#DC2626', items: overdue },
    { key: 'today', title: '今天截止', accentColor: '#EA580C', items: today },
    { key: 'tomorrow', title: '明天截止', accentColor: '#D97706', items: tomorrow },
    { key: 'week', title: '未来 7 天', accentColor: '#4F46E5', items: upcomingWeek },
    { key: 'later', title: '更远规划', accentColor: '#64748B', items: later },
  ];

  return {
    activeSections: rawSections.filter((s) => s.items.length > 0),
    completedItems: completedItems.sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    ),
  };
}
