import type {
  BellPeriod,
  CourseItem,
  ResolvedTodayCourse,
  SemesterConfig,
} from './types.ts';

export const DEFAULT_BELL_SCHEDULE: BellPeriod[] = [
  { period: 1, startTime: '08:00', endTime: '08:45' },
  { period: 2, startTime: '08:55', endTime: '09:40' },
  { period: 3, startTime: '10:00', endTime: '10:45' },
  { period: 4, startTime: '10:55', endTime: '11:40' },
  { period: 5, startTime: '14:00', endTime: '14:45' },
  { period: 6, startTime: '14:55', endTime: '15:40' },
  { period: 7, startTime: '16:00', endTime: '16:45' },
  { period: 8, startTime: '16:55', endTime: '17:40' },
  { period: 9, startTime: '19:00', endTime: '19:45' },
  { period: 10, startTime: '19:55', endTime: '20:40' },
  { period: 11, startTime: '20:50', endTime: '21:35' },
  { period: 12, startTime: '21:45', endTime: '22:30' },
];

export const COURSE_COLOR_PALETTE = [
  '#4F46E5', // Indigo
  '#0D9488', // Teal
  '#EA580C', // Warm Orange
  '#2563EB', // Royal Blue
  '#7C3AED', // Violet
  '#059669', // Emerald
  '#DB2777', // Rose
  '#D97706', // Amber
];

export function pickCourseColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return COURSE_COLOR_PALETTE[hash % COURSE_COLOR_PALETTE.length];
}

export function formatLocalDateYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseLocalDateYMD(ymd: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!match) {
    const parsed = new Date(ymd);
    return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  }
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function getIsoWeekday(date: Date): number {
  const jsDay = date.getDay(); // 0=Sunday .. 6=Saturday
  return jsDay === 0 ? 7 : jsDay;
}

/**
 * Android AlarmClock.EXTRA_DAYS expects java.util.Calendar constants:
 * SUNDAY = 1, MONDAY = 2, ..., SATURDAY = 7
 * whereas ISO weekday is Monday = 1 .. Sunday = 7.
 */
export function isoWeekdayToAndroidCalendarDay(isoDay: number): number {
  const normalized = Math.min(7, Math.max(1, Math.round(isoDay)));
  return normalized === 7 ? 1 : normalized + 1;
}

export function calculateFirstMondayFromCurrentWeek(
  today: Date,
  currentWeek: number
): string {
  const safeWeek = Math.max(1, Math.round(currentWeek));
  const localMidnight = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  );
  const isoDay = getIsoWeekday(localMidnight);
  const offsetDays = (isoDay - 1) + (safeWeek - 1) * 7;
  localMidnight.setDate(localMidnight.getDate() - offsetDays);
  return formatLocalDateYMD(localMidnight);
}

export function getCurrentAcademicWeek(
  targetDate: Date,
  firstMondayDate: string
): number {
  const targetMidnight = new Date(
    targetDate.getFullYear(),
    targetDate.getMonth(),
    targetDate.getDate()
  );
  const firstMonday = parseLocalDateYMD(firstMondayDate);
  const diffMs = targetMidnight.getTime() - firstMonday.getTime();
  const diffDays = Math.floor(diffMs / (24 * 60 * 60 * 1000));
  return Math.floor(diffDays / 7) + 1;
}

/**
 * Parses Chinese university week expressions such as:
 * "1-16周", "1-15周(单)", "2-16双周", "1-3, 6, 8-12双周", "第5周"
 */
export function parseWeekExpression(expr: string, maxWeeks = 25): number[] {
  if (!expr || !expr.trim()) {
    return Array.from({ length: 16 }, (_, i) => i + 1);
  }

  const normalized = expr
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/[、；;]/g, ',');

  // Check if a global odd/even modifier applies to the entire string when there are no commas
  const segments = normalized
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const globalOdd =
    segments.length === 1 && /单/.test(normalized) && !/双/.test(normalized);
  const globalEven =
    segments.length === 1 && /双/.test(normalized) && !/单/.test(normalized);

  const weekSet = new Set<number>();

  for (const seg of segments) {
    const isOdd = globalOdd || /单/.test(seg);
    const isEven = globalEven || /双/.test(seg);
    const rangeMatch = /(\d+)\s*[-~至到]\s*(\d+)/.exec(seg);
    if (rangeMatch) {
      const start = Math.max(1, Number(rangeMatch[1]));
      const end = Math.min(maxWeeks, Number(rangeMatch[2]));
      for (let w = Math.min(start, end); w <= Math.max(start, end); w += 1) {
        if (isOdd && w % 2 === 0) continue;
        if (isEven && w % 2 !== 0) continue;
        weekSet.add(w);
      }
      continue;
    }

    const singleMatch = /(\d+)/.exec(seg);
    if (singleMatch) {
      const w = Number(singleMatch[1]);
      if (w >= 1 && w <= maxWeeks) {
        weekSet.add(w);
      }
    }
  }

  const sorted = Array.from(weekSet).sort((a, b) => a - b);
  return sorted.length > 0 ? sorted : Array.from({ length: 16 }, (_, i) => i + 1);
}

export function formatActiveWeeks(weeks: number[]): string {
  if (!weeks || weeks.length === 0) return '未设置周次';
  const sorted = Array.from(new Set(weeks)).sort((a, b) => a - b);
  if (sorted.length === 1) return `第${sorted[0]}周`;

  const first = sorted[0];
  const last = sorted[sorted.length - 1];

  // Contiguous check
  const isContiguous =
    sorted.length === last - first + 1 &&
    sorted.every((w, idx) => w === first + idx);
  if (isContiguous) {
    return `${first}-${last}周`;
  }

  // Pure odd range check
  const isOddRange =
    first % 2 === 1 &&
    last % 2 === 1 &&
    sorted.length === (last - first) / 2 + 1 &&
    sorted.every((w, idx) => w === first + idx * 2);
  if (isOddRange) {
    return `${first}-${last}单周`;
  }

  // Pure even range check
  const isEvenRange =
    first % 2 === 0 &&
    last % 2 === 0 &&
    sorted.length === (last - first) / 2 + 1 &&
    sorted.every((w, idx) => w === first + idx * 2);
  if (isEvenRange) {
    return `${first}-${last}双周`;
  }

  return `${ sorted.join(',') }周`;
}

export function resolveCourseBellTime(
  startPeriod: number,
  endPeriod: number,
  bellSchedule: BellPeriod[]
): { startTime: string; endTime: string } {
  const table = bellSchedule.length > 0 ? bellSchedule : DEFAULT_BELL_SCHEDULE;
  const startEntry =
    table.find((b) => b.period === startPeriod) ?? table[0];
  const endEntry =
    table.find((b) => b.period === endPeriod) ??
    table.find((b) => b.period === startPeriod) ??
    table[table.length - 1];
  return {
    startTime: startEntry.startTime,
    endTime: endEntry.endTime,
  };
}

export function normalizeHHMM(raw?: string | null): string {
  if (!raw) return '';
  const cleaned = raw.trim().replace(/：/g, ':');
  const m = /^(\d{1,2}):(\d{1,2})$/.exec(cleaned);
  if (!m) return '';
  const h = Math.min(23, Math.max(0, Number(m[1])));
  const min = Math.min(59, Math.max(0, Number(m[2])));
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export function timeToMinutes(hhmm: string): number {
  const norm = normalizeHHMM(hhmm);
  if (!norm) return 8 * 60;
  const [h, m] = norm.split(':').map(Number);
  return h * 60 + m;
}

export function hasCustomTime(course: Pick<CourseItem, 'customStartTime' | 'customEndTime'>): boolean {
  return Boolean(
    normalizeHHMM(course.customStartTime) && normalizeHHMM(course.customEndTime)
  );
}

export function resolveCourseTimeRange(
  course: Pick<CourseItem, 'startPeriod' | 'endPeriod' | 'customStartTime' | 'customEndTime'>,
  bellSchedule: BellPeriod[]
): {
  startTime: string;
  endTime: string;
  startMin: number;
  endMin: number;
  isCustomTime: boolean;
} {
  const cStart = normalizeHHMM(course.customStartTime);
  const cEnd = normalizeHHMM(course.customEndTime);
  if (cStart && cEnd) {
    const startMin = timeToMinutes(cStart);
    const rawEndMin = timeToMinutes(cEnd);
    const endMin = rawEndMin > startMin ? rawEndMin : Math.min(23 * 60 + 59, startMin + 45);
    return {
      startTime: cStart,
      endTime: cEnd,
      startMin,
      endMin,
      isCustomTime: true,
    };
  }
  const bell = resolveCourseBellTime(course.startPeriod, course.endPeriod, bellSchedule);
  const startMin = timeToMinutes(bell.startTime);
  const rawEndMin = timeToMinutes(bell.endTime);
  return {
    startTime: bell.startTime,
    endTime: bell.endTime,
    startMin,
    endMin: rawEndMin > startMin ? rawEndMin : startMin + 45,
    isCustomTime: false,
  };
}

export function getPeriodTopY(
  period: number,
  rowHeight: number,
  breakRowHeight = 0
): number {
  let y = (period - 1) * rowHeight;
  if (period >= 5) y += breakRowHeight; // 午休带（第4与第5节之间）
  if (period >= 9) y += breakRowHeight; // 晚饭带（第8与第9节之间）
  return y;
}

export function getBreakBandForMinute(
  minuteOfDay: number,
  bellSchedule: BellPeriod[]
): 'lunch' | 'dinner' | null {
  const list = bellSchedule.length > 0 ? bellSchedule : DEFAULT_BELL_SCHEDULE;
  const p4 = list.find((b) => b.period === 4);
  const p5 = list.find((b) => b.period === 5);
  if (p4 && p5) {
    const lunchStart = timeToMinutes(p4.endTime);
    const lunchEnd = timeToMinutes(p5.startTime);
    if (minuteOfDay > lunchStart && minuteOfDay < lunchEnd) {
      return 'lunch';
    }
  }
  const p8 = list.find((b) => b.period === 8);
  const p9 = list.find((b) => b.period === 9);
  if (p8 && p9) {
    const dinnerStart = timeToMinutes(p8.endTime);
    const dinnerEnd = timeToMinutes(p9.startTime);
    if (minuteOfDay > dinnerStart && minuteOfDay < dinnerEnd) {
      return 'dinner';
    }
  }
  return null;
}

/**
 * Maps an arbitrary minute-of-day (e.g. 12:00 = 720) to a vertical Y coordinate
 * on the 12-period timetable grid (optionally with dedicated Lunch and Dinner break bands
 * between periods 4–5 and 8–9), preventing lunch/dinner DDLs from overlapping classes.
 */
export function mapMinutesToPeriodGridY(
  minuteOfDay: number,
  bellSchedule: BellPeriod[],
  rowHeight: number,
  totalPeriods = 12,
  breakRowHeight = 0
): number {
  const sorted = [...(bellSchedule.length > 0 ? bellSchedule : DEFAULT_BELL_SCHEDULE)]
    .filter((b) => b.period >= 1 && b.period <= totalPeriods)
    .sort((a, b) => a.period - b.period)
    .map((b) => ({
      period: b.period,
      startMin: timeToMinutes(b.startTime),
      endMin: timeToMinutes(b.endTime),
    }));

  if (sorted.length === 0) return 2;

  const totalHeight = totalPeriods * rowHeight + breakRowHeight * 2;
  const first = sorted[0];
  if (minuteOfDay <= first.startMin) {
    return 2;
  }

  const last = sorted[sorted.length - 1];
  if (minuteOfDay >= last.endMin) {
    return Math.max(2, totalHeight - 32);
  }

  for (let i = 0; i < sorted.length; i++) {
    const cur = sorted[i];
    const curTop = getPeriodTopY(cur.period, rowHeight, breakRowHeight);
    if (minuteOfDay >= cur.startMin && minuteOfDay <= cur.endMin) {
      const span = Math.max(1, cur.endMin - cur.startMin);
      const frac = (minuteOfDay - cur.startMin) / span;
      return curTop + frac * rowHeight;
    }
    const next = sorted[i + 1];
    if (next && minuteOfDay > cur.endMin && minuteOfDay < next.startMin) {
      const breakSpan = Math.max(1, next.startMin - cur.endMin);
      const frac = (minuteOfDay - cur.endMin) / breakSpan;
      if (breakRowHeight > 0 && (cur.period === 4 || cur.period === 8)) {
        const bandTop = curTop + rowHeight;
        return bandTop + frac * breakRowHeight;
      }
      return curTop + rowHeight - 6 + frac * 6;
    }
  }

  return Math.max(2, totalHeight - 32);
}

export function getDateForWeekAndDay(
  firstMondayDate: string,
  academicWeek: number,
  isoDayOfWeek: number
): string {
  const base = parseLocalDateYMD(firstMondayDate);
  const offsetDays = (Math.max(1, academicWeek) - 1) * 7 + (Math.min(7, Math.max(1, isoDayOfWeek)) - 1);
  base.setDate(base.getDate() + offsetDays);
  return formatLocalDateYMD(base);
}

export function isCourseActiveInWeek(
  course: CourseItem,
  viewingWeek: number,
  semester: SemesterConfig
): boolean {
  if (course.specificDate && /^\d{4}-\d{2}-\d{2}$/.test(course.specificDate.trim())) {
    const targetDate = parseLocalDateYMD(course.specificDate);
    const eventWeek = getCurrentAcademicWeek(targetDate, semester.firstMondayDate);
    return eventWeek === viewingWeek;
  }
  return course.activeWeeks.includes(viewingWeek);
}

export function getCoursesForDate(
  courses: CourseItem[],
  targetDate: Date,
  semester: SemesterConfig,
  includeInactiveForDay = false
): ResolvedTodayCourse[] {
  const week = getCurrentAcademicWeek(targetDate, semester.firstMondayDate);
  const isoDay = getIsoWeekday(targetDate);
  const targetYmd = formatLocalDateYMD(targetDate);

  return courses
    .filter((c) => {
      if (c.specificDate && /^\d{4}-\d{2}-\d{2}$/.test(c.specificDate.trim())) {
        return c.specificDate.trim() === targetYmd;
      }
      return c.dayOfWeek === isoDay;
    })
    .map((course) => {
      const isSpecificMatch = Boolean(
        course.specificDate && course.specificDate.trim() === targetYmd
      );
      const isActiveThisWeek = isSpecificMatch
        ? true
        : week >= 1 &&
          week <= semester.totalWeeks &&
          course.activeWeeks.includes(week);
      const { startTime, endTime } = resolveCourseTimeRange(
        course,
        semester.bellSchedule
      );
      return {
        course,
        startTime,
        endTime,
        isActiveThisWeek,
      };
    })
    .filter((item) => includeInactiveForDay || item.isActiveThisWeek)
    .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
}

export interface UpcomingClassOccurrence {
  course: CourseItem;
  classStartAt: Date;
  classEndAt: Date;
  remindAt: Date;
  academicWeek: number;
}

export function getUpcomingClassOccurrences(
  courses: CourseItem[],
  semester: SemesterConfig,
  fromDate: Date,
  daysAhead = 7
): UpcomingClassOccurrence[] {
  const results: UpcomingClassOccurrence[] = [];
  for (let offset = 0; offset <= daysAhead; offset += 1) {
    const dayDate = new Date(
      fromDate.getFullYear(),
      fromDate.getMonth(),
      fromDate.getDate() + offset
    );
    const academicWeek = getCurrentAcademicWeek(dayDate, semester.firstMondayDate);
    const dayCourses = getCoursesForDate(courses, dayDate, semester, false);

    for (const item of dayCourses) {
      const [sh, sm] = item.startTime.split(':').map(Number);
      const [eh, em] = item.endTime.split(':').map(Number);
      const classStartAt = new Date(
        dayDate.getFullYear(),
        dayDate.getMonth(),
        dayDate.getDate(),
        sh || 8,
        sm || 0,
        0
      );
      const classEndAt = new Date(
        dayDate.getFullYear(),
        dayDate.getMonth(),
        dayDate.getDate(),
        eh || 9,
        em || 40,
        0
      );
      const remindAt = new Date(
        classStartAt.getTime() - semester.preClassRemindMin * 60 * 1000
      );
      if (classStartAt.getTime() > fromDate.getTime()) {
        results.push({
          course: item.course,
          classStartAt,
          classEndAt,
          remindAt,
          academicWeek,
        });
      }
    }
  }
  return results.sort(
    (a, b) => a.classStartAt.getTime() - b.classStartAt.getTime()
  );
}
