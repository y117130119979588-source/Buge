import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseWeekExpression,
  formatActiveWeeks,
  calculateFirstMondayFromCurrentWeek,
  getCurrentAcademicWeek,
  getCoursesForDate,
  isoWeekdayToAndroidCalendarDay,
  DEFAULT_BELL_SCHEDULE,
} from '../timetableMath.ts';
import {
  buildTaskDiffFields,
  applyTaskPatchWithRevision,
  rollbackTaskWithRevision,
} from '../taskDiff.ts';
import { extractAndValidateAIEnvelope } from '../aiJsonParser.ts';
import { computeLongScreenshotSlices } from '../imageSliceMath.ts';
import type { CourseItem, SemesterConfig, TaskItem } from '../types.ts';

test('parseWeekExpression handles standard, odd/even, and composite Chinese university week rules', () => {
  assert.deepEqual(parseWeekExpression('1-8周'), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(parseWeekExpression('1-15周(单)'), [1, 3, 5, 7, 9, 11, 13, 15]);
  assert.deepEqual(parseWeekExpression('2-12双周'), [2, 4, 6, 8, 10, 12]);
  assert.deepEqual(parseWeekExpression('1-3, 6, 8-12双周'), [1, 2, 3, 6, 8, 10, 12]);
  assert.equal(formatActiveWeeks([1, 2, 3, 4, 5, 6, 7, 8]), '1-8周');
  assert.equal(formatActiveWeeks([1, 3, 5, 7]), '1-7单周');
  assert.equal(formatActiveWeeks([2, 4, 6, 8]), '2-8双周');
});

test('academic week calculation and today course resolution work accurately', () => {
  // Wednesday 2026-12-09 in Week 15 -> Week 1 Monday should be 2026-08-31
  const today = new Date('2026-12-09T10:00:00+08:00');
  const firstMonday = calculateFirstMondayFromCurrentWeek(today, 15);
  assert.equal(firstMonday, '2026-08-31');
  assert.equal(getCurrentAcademicWeek(today, firstMonday), 15);

  const semester: SemesterConfig = {
    id: 'sem-1',
    name: '2026秋',
    firstMondayDate: firstMonday,
    totalWeeks: 18,
    preClassRemindMin: 20,
    syncCoursesToCalendar: true,
    syncTasksToCalendar: true,
    bellSchedule: DEFAULT_BELL_SCHEDULE,
  };

  const courses: CourseItem[] = [
    {
      id: 'c1',
      semesterId: 'sem-1',
      name: '高等数学',
      teacher: '张教授',
      classroom: '教三-201',
      dayOfWeek: 3, // Wednesday
      startPeriod: 1,
      endPeriod: 2,
      activeWeeks: [1, 3, 5, 7, 9, 11, 13, 15],
      weekLabel: '1-15单周',
      colorTag: '#4F46E5',
      notes: '',
    },
    {
      id: 'c2',
      semesterId: 'sem-1',
      name: '大学物理实验',
      teacher: '李老师',
      classroom: '实验楼-402',
      dayOfWeek: 3,
      startPeriod: 3,
      endPeriod: 4,
      activeWeeks: [2, 4, 6, 8, 10, 12, 14, 16], // even weeks only
      weekLabel: '2-16双周',
      colorTag: '#0D9488',
      notes: '',
    },
  ];

  const resolved = getCoursesForDate(courses, today, semester);
  assert.equal(resolved.length, 1);
  assert.equal(resolved[0].course.name, '高等数学');
  assert.equal(resolved[0].startTime, '08:00');
  assert.equal(resolved[0].endTime, '09:40');
});

test('isoWeekdayToAndroidCalendarDay maps Monday=1..Sunday=7 to java.util.Calendar constants', () => {
  assert.equal(isoWeekdayToAndroidCalendarDay(1), 2); // Monday -> Calendar.MONDAY (2)
  assert.equal(isoWeekdayToAndroidCalendarDay(5), 6); // Friday -> Calendar.FRIDAY (6)
  assert.equal(isoWeekdayToAndroidCalendarDay(6), 7); // Saturday -> Calendar.SATURDAY (7)
  assert.equal(isoWeekdayToAndroidCalendarDay(7), 1); // Sunday -> Calendar.SUNDAY (1)
});

test('task diff, patch application, and one-click revision rollback work losslessly', () => {
  const baseTask: TaskItem = {
    id: 'task-1',
    title: '高数第三章作业',
    courseName: '高等数学',
    dueAt: '2026-12-11T23:59:00+08:00',
    location: '学习通提交',
    priority: 'medium',
    status: 'todo',
    notes: '习题3.1-3.4',
    remindOffsetsMin: [1440, 180],
    sourceType: 'image',
    sourceSnippet: '周五交高数作业',
    sourceImageUri: '',
    notificationIds: [],
    calendarEventId: '',
    revisionCount: 0,
    createdAt: '2026-12-09T10:00:00+08:00',
    updatedAt: '2026-12-09T10:00:00+08:00',
  };

  const patch = {
    dueAt: '2026-12-14T22:00:00+08:00',
    location: '教三-201课代表处纸质版',
  };

  const diffs = buildTaskDiffFields(baseTask, patch);
  assert.equal(diffs.length, 2);
  assert.equal(diffs[0].field, 'dueAt');
  assert.equal(diffs[1].field, 'location');

  const { updatedTask, revision } = applyTaskPatchWithRevision(
    baseTask,
    patch,
    '课代表群通知延期并改交纸质版',
    '2026-12-10T12:00:00+08:00'
  );
  assert.equal(updatedTask.dueAt, '2026-12-14T22:00:00+08:00');
  assert.equal(updatedTask.revisionCount, 1);
  assert.equal(revision.beforeSnapshot.dueAt, '2026-12-11T23:59:00+08:00');

  const rolledBack = rollbackTaskWithRevision(
    updatedTask,
    revision,
    '2026-12-10T12:05:00+08:00'
  );
  assert.equal(rolledBack.dueAt, '2026-12-11T23:59:00+08:00');
  assert.equal(rolledBack.location, '学习通提交');
});

test('extractAndValidateAIEnvelope extracts fenced JSON and normalizes timetable week expressions', () => {
  const rawLlmOutput = `好的，我已经识别了截图内容：
\`\`\`json
{
  "summary": "识别到1个闹钟与1门课程",
  "actions": [
    {
      "type": "SET_ALARM",
      "alarm": {
        "hour": 7,
        "minute": 25,
        "label": "抢选修课",
        "isoDaysOfWeek": [1, 3],
        "skipUi": true
      }
    },
    {
      "type": "PARSE_TIMETABLE",
      "courses": [
        {
          "name": "计算机网络",
          "teacher": "王教授",
          "classroom": "信科楼-305",
          "dayOfWeek": 2,
          "startPeriod": 3,
          "endPeriod": 4,
          "weekExpr": "1-15单周"
        }
      ]
    }
  ]
}
\`\`\``;

  const envelope = extractAndValidateAIEnvelope(rawLlmOutput);
  assert.equal(envelope.actions.length, 2);
  assert.equal(envelope.actions[0].type, 'SET_ALARM');
  if (envelope.actions[1].type === 'PARSE_TIMETABLE') {
    assert.deepEqual(
      envelope.actions[1].courses[0].activeWeeks,
      [1, 3, 5, 7, 9, 11, 13, 15]
    );
  }
});

test('computeLongScreenshotSlices keeps regular screens intact and slices tall scrolling screenshots with overlap', () => {
  const normal = computeLongScreenshotSlices(1080, 2400);
  assert.equal(normal.isLongScreenshot, false);
  assert.equal(normal.slices.length, 1);

  const tall = computeLongScreenshotSlices(1080, 5200);
  assert.equal(tall.isLongScreenshot, true);
  assert.ok(tall.slices.length >= 3 && tall.slices.length <= 6);
  // Consecutive slices must overlap vertically so no text line is cut in half
  const firstBottom = tall.slices[0].originY + tall.slices[0].height;
  assert.ok(tall.slices[1].originY < firstBottom);
  // Last slice must reach exact bottom edge
  const last = tall.slices[tall.slices.length - 1];
  assert.equal(last.originY + last.height, 5200);
});

test('extractAndValidateAIEnvelope normalizes single-digit bell schedule times alongside timetable', () => {
  const raw = JSON.stringify({
    summary: '已识别课表与作息时间',
    actions: [
      {
        type: 'PARSE_BELL_SCHEDULE',
        periods: [
          { period: 1, startTime: '8:20', endTime: '9:05' },
          { period: 2, startTime: '9：15', endTime: '10:00' },
        ],
      },
    ],
  });
  const env = extractAndValidateAIEnvelope(raw);
  assert.equal(env.actions.length, 1);
  if (env.actions[0].type === 'PARSE_BELL_SCHEDULE') {
    assert.equal(env.actions[0].periods[0].startTime, '08:20');
    assert.equal(env.actions[0].periods[0].endTime, '09:05');
    assert.equal(env.actions[0].periods[1].startTime, '09:15');
  }
});
