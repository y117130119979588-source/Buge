import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseWeekExpression,
  formatActiveWeeks,
  calculateFirstMondayFromCurrentWeek,
  getCurrentAcademicWeek,
  getCoursesForDate,
  isoWeekdayToAndroidCalendarDay,
  resolveCourseTimeRange,
  isCourseActiveInWeek,
  getBreakBandForMinute,
  getPeriodTopY,
  mapMinutesToPeriodGridY,
  DEFAULT_BELL_SCHEDULE,
} from '../timetableMath.ts';
import {
  buildTaskDiffFields,
  applyTaskPatchWithRevision,
  rollbackTaskWithRevision,
  formatTaskTimeRange,
} from '../taskDiff.ts';
import { getCountdownBadge } from '../timelineGrouping.ts';
import { extractAndValidateAIEnvelope } from '../aiJsonParser.ts';
import { computeLongScreenshotSlices } from '../imageSliceMath.ts';
import {
  DEFAULT_ALERT_PREF,
  getClassChannelId,
  getDdlChannelId,
  getVibrationPattern,
} from '../alertConfig.ts';
import {
  classifyResourcePreview,
  getResourceSemesterLabel,
  inferSemesterLabel,
  isCodeLikeFilename,
  parseTagsInput,
} from '../resourceClassifier.ts';
import {
  buildNavigationQuery,
  matchClassroomToBuilding,
} from '../campusMapData.ts';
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

test('classifyResourcePreview detects image, pdf, text, web, and external files', () => {
  assert.equal(
    classifyResourcePreview({
      title: '高数板书.jpg',
      sourceType: 'wechat_local',
      uriOrUrl: 'file:///study_vault/1.jpg',
      mimeType: 'image/jpeg',
    }),
    'image'
  );
  assert.equal(
    classifyResourcePreview({
      title: '历年真题.PDF',
      sourceType: 'wechat_local',
      uriOrUrl: 'file:///study_vault/exam.PDF',
      mimeType: 'application/octet-stream',
    }),
    'pdf'
  );
  assert.equal(
    classifyResourcePreview({
      title: '复习提纲.md',
      sourceType: 'wechat_local',
      uriOrUrl: 'file:///study_vault/notes.md',
      mimeType: 'application/octet-stream',
    }),
    'text'
  );
  assert.equal(
    classifyResourcePreview({
      title: 'Google Drive 文件夹',
      sourceType: 'google_drive',
      uriOrUrl: 'https://drive.google.com/drive/folders/abc',
      mimeType: 'text/uri-list',
    }),
    'web'
  );
  assert.equal(
    classifyResourcePreview({
      title: '第三章课件.pptx',
      sourceType: 'wechat_local',
      uriOrUrl: 'file:///study_vault/ch3.pptx',
      mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    }),
    'external'
  );

  assert.equal(isCodeLikeFilename('lab1.py'), true);
  assert.equal(isCodeLikeFilename('课堂笔记.txt'), false);
  assert.deepEqual(parseTagsInput('考试真题， 复习重点,考试真题  PDF'), [
    '考试真题',
    '复习重点',
    'PDF',
  ]);
});

test('custom-time non-period events (e.g. 12:00-13:00 meeting) resolve exact time and sort properly with courses', () => {
  const semester: SemesterConfig = {
    id: 'sem1',
    name: '2026秋',
    firstMondayDate: '2026-09-07',
    totalWeeks: 18,
    preClassRemindMin: 20,
    syncCoursesToCalendar: false,
    syncTasksToCalendar: true,
    bellSchedule: DEFAULT_BELL_SCHEDULE,
  };

  const morningCourse: CourseItem = {
    id: 'c1',
    semesterId: 'sem1',
    name: '电路原理(2)',
    teacher: '',
    classroom: '北区2号楼110',
    dayOfWeek: 2,
    startPeriod: 3,
    endPeriod: 4,
    activeWeeks: [1, 2, 3, 4],
    weekLabel: '1-4周',
    colorTag: '#4F46E5',
    notes: '',
  };

  const lunchMeeting: CourseItem = {
    id: 'e1',
    semesterId: 'sem1',
    name: '课题组午间会议',
    teacher: '',
    classroom: '实验楼305',
    dayOfWeek: 2,
    startPeriod: 4,
    endPeriod: 4,
    activeWeeks: [1],
    weekLabel: '仅 09-08',
    colorTag: '#EA580C',
    notes: '',
    itemType: 'event',
    customStartTime: '12:00',
    customEndTime: '13:00',
    specificDate: '2026-09-08',
  };

  const afternoonCourse: CourseItem = {
    id: 'c2',
    semesterId: 'sem1',
    name: '概率统计A',
    teacher: '',
    classroom: '北区2号楼108',
    dayOfWeek: 2,
    startPeriod: 5,
    endPeriod: 7,
    activeWeeks: [1, 2, 3, 4],
    weekLabel: '1-4周',
    colorTag: '#059669',
    notes: '',
  };

  const range = resolveCourseTimeRange(lunchMeeting, semester.bellSchedule);
  assert.equal(range.isCustomTime, true);
  assert.equal(range.startTime, '12:00');
  assert.equal(range.endTime, '13:00');
  assert.equal(range.startMin, 720);
  assert.equal(range.endMin, 780);

  // Active only in week 1, not week 2
  assert.equal(isCourseActiveInWeek(lunchMeeting, 1, semester), true);
  assert.equal(isCourseActiveInWeek(lunchMeeting, 2, semester), false);

  // On 2026-09-08 (Week 1 Tuesday), sorted by real time: morning -> 12:00 meeting -> afternoon 5-7
  const list = getCoursesForDate(
    [afternoonCourse, lunchMeeting, morningCourse],
    new Date(2026, 8, 8),
    semester
  );
  assert.deepEqual(
    list.map((i) => i.course.name),
    ['电路原理(2)', '课题组午间会议', '概率统计A']
  );
  assert.equal(list[1].startTime, '12:00');
  assert.equal(list[1].endTime, '13:00');
});

test('matchClassroomToBuilding matches Ningbo University North and East campus classrooms accurately', () => {
  const b1 = matchClassroomToBuilding('@北区2号教学楼110(白板)');
  assert.equal(b1?.id, 'nbu_north_2');
  assert.equal(buildNavigationQuery('@北区2号教学楼110', b1), '宁波大学北区2号教学楼');

  const b2 = matchClassroomToBuilding('@东区4-509');
  assert.equal(b2?.id, 'nbu_east_4');

  const b3 = matchClassroomToBuilding('@东区8-');
  assert.equal(b3?.id, 'nbu_east_7_8');

  const b4 = matchClassroomToBuilding('@北区室外匹克球场(缓设)');
  assert.equal(b4?.id, 'nbu_north_sports');
});

test('time-range DDL tasks parse startAt/dueAt, format range cleanly, and compute in-progress countdown', () => {
  const localStart = new Date(2026, 11, 12, 14, 0, 0);
  const localEnd = new Date(2026, 11, 12, 16, 0, 0);
  const raw = JSON.stringify({
    summary: '已识别时间段活动',
    actions: [
      {
        type: 'CREATE_TASK',
        task: {
          title: '【正式答辩】挑战杯院赛',
          courseName: '科创竞赛',
          startAt: localStart.toISOString(),
          dueAt: localEnd.toISOString(),
          location: '安中大楼报告厅',
          priority: 'high',
          notes: '提前15分钟拷PPT',
          subtasks: ['完成教学评价', '阅读选课须知'],
        },
      },
    ],
  });

  const env = extractAndValidateAIEnvelope(raw);
  assert.equal(env.actions.length, 1);
  assert.equal(env.actions[0].type, 'CREATE_TASK');
  if (env.actions[0].type === 'CREATE_TASK') {
    assert.ok(env.actions[0].task.startAt);
    assert.deepEqual(env.actions[0].task.subtasks, ['完成教学评价', '阅读选课须知']);
    const sameDayStr = formatTaskTimeRange(
      env.actions[0].task.startAt,
      env.actions[0].task.dueAt
    );
    assert.ok(sameDayStr.includes('14:00 - 16:00'));

    const multiDayStr = formatTaskTimeRange(
      new Date(2026, 11, 10, 9, 0, 0).toISOString(),
      new Date(2026, 11, 15, 17, 0, 0).toISOString()
    );
    assert.ok(multiDayStr.includes('→'));

    const baseTask: TaskItem = {
      id: 't_range_1',
      title: env.actions[0].task.title,
      courseName: '科创竞赛',
      startAt: env.actions[0].task.startAt,
      dueAt: env.actions[0].task.dueAt,
      location: '安中大楼报告厅',
      priority: 'high',
      status: 'todo',
      notes: '',
      remindOffsetsMin: [1440, 180, 30],
      sourceType: 'text',
      sourceSnippet: '',
      sourceImageUri: '',
      notificationIds: [],
      calendarEventId: '',
      revisionCount: 0,
      createdAt: '2026-12-10T00:00:00Z',
      updatedAt: '2026-12-10T00:00:00Z',
    };

    const beforeBadge = getCountdownBadge(
      baseTask,
      new Date(2026, 11, 12, 12, 0, 0)
    );
    assert.equal(beforeBadge.label, '2h后开始');
    assert.equal(beforeBadge.urgency, 'critical');

    const duringBadge = getCountdownBadge(
      baseTask,
      new Date(2026, 11, 12, 15, 0, 0)
    );
    assert.equal(duringBadge.label, '进行中 · 剩1h');
    assert.equal(duringBadge.urgency, 'critical');
  }
});

test('inferSemesterLabel and getResourceSemesterLabel classify autumn/spring semesters accurately', () => {
  assert.equal(inferSemesterLabel('2026-09-07'), '2026秋');
  assert.equal(inferSemesterLabel('2026-12-10T10:00:00+08:00'), '2026秋');
  assert.equal(inferSemesterLabel('2027-01-12'), '2026秋');
  assert.equal(inferSemesterLabel('2027-03-01'), '2027春');
  assert.equal(
    getResourceSemesterLabel({
      semesterLabel: '大二上',
      createdAt: '2026-12-10T00:00:00Z',
    }),
    '大二上'
  );
  assert.equal(
    getResourceSemesterLabel({
      semesterLabel: '',
      createdAt: '2026-10-15T00:00:00Z',
    }),
    '2026秋'
  );
});

test('mapMinutesToPeriodGridY maps in-period, lunch-break, and late-night times monotonically', () => {
  const rowH = 56;
  const breakH = 44;
  const yMorning = mapMinutesToPeriodGridY(8 * 60 + 20, DEFAULT_BELL_SCHEDULE, rowH, 12, breakH);
  const yLunch = mapMinutesToPeriodGridY(12 * 60 + 30, DEFAULT_BELL_SCHEDULE, rowH, 12, breakH);
  const yPeriod5 = getPeriodTopY(5, rowH, breakH);
  const yDinner = mapMinutesToPeriodGridY(18 * 60 + 5, DEFAULT_BELL_SCHEDULE, rowH, 12, breakH);
  const yPeriod9 = getPeriodTopY(9, rowH, breakH);
  const yLate = mapMinutesToPeriodGridY(23 * 60 + 59, DEFAULT_BELL_SCHEDULE, rowH, 12, breakH);

  assert.equal(getBreakBandForMinute(12 * 60, DEFAULT_BELL_SCHEDULE), 'lunch');
  assert.equal(getBreakBandForMinute(18 * 60 + 5, DEFAULT_BELL_SCHEDULE), 'dinner');
  assert.equal(getBreakBandForMinute(14 * 60, DEFAULT_BELL_SCHEDULE), null);
  assert.ok(yMorning >= 0 && yMorning < rowH);
  // Lunch time sits strictly inside the lunch break band (between period 4 end and period 5 top)
  assert.ok(yLunch >= 4 * rowH && yLunch < yPeriod5);
  // Dinner time sits strictly inside the dinner break band (between period 8 end and period 9 top)
  assert.ok(yDinner >= 8 * rowH + breakH && yDinner < yPeriod9);
  assert.ok(yLate > yPeriod9);
});

test('alertConfig defaults to vibrate_only and produces distinct Android channel IDs per alert mode', () => {
  assert.equal(DEFAULT_ALERT_PREF.alertMode, 'vibrate_only');
  assert.equal(DEFAULT_ALERT_PREF.vibrateStrength, 'strong');
  const strongPattern = getVibrationPattern('strong');
  const standardPattern = getVibrationPattern('standard');
  assert.ok(strongPattern.length > standardPattern.length);

  const c1 = getDdlChannelId({ alertMode: 'sound_and_vibrate', vibrateStrength: 'strong' });
  const c2 = getDdlChannelId({ alertMode: 'vibrate_only', vibrateStrength: 'strong' });
  assert.notEqual(c1, c2);
  assert.notEqual(
    getClassChannelId({ alertMode: 'vibrate_only', vibrateStrength: 'standard' }),
    getClassChannelId({ alertMode: 'sound_only', vibrateStrength: 'standard' })
  );
});
