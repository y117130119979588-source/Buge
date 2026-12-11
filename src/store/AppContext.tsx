import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import * as Linking from 'expo-linking';
import { Directory, File, Paths } from 'expo-file-system';
import type {
  AIAction,
  AIActionEnvelope,
  AIProviderConfig,
  AlarmDraft,
  AlarmRecord,
  CourseDraft,
  CourseItem,
  InputSourceType,
  SemesterConfig,
  StudyResource,
  TaskItem,
  TaskPatch,
  TaskRevision,
} from '../domain/types.ts';
import {
  batchUpdateStudyResourceSemester,
  deleteCourseById,
  deleteRevisionById,
  deleteStudyResourceById,
  deleteTaskById,
  getActiveSemester,
  getAllStudyResources,
  getAllTasks,
  getCoursesBySemester,
  getRecentAlarms,
  insertAlarmRecord,
  replaceAllCoursesForSemester,
  saveSemesterConfig,
  saveTaskWithRevision,
  upsertCourse,
  upsertStudyResource,
  upsertTask,
} from '../db/database.ts';
import {
  analyzeWithMultimodalAI,
  buildInteractiveDemoEnvelope,
  getDefaultAIConfig,
  loadAIConfig,
  saveAIConfig,
  type ParseIntentHint,
} from '../services/aiService.ts';
import {
  cancelTaskRemindersAndCalendar,
  dispatchSystemClockAlarm,
  initializeNotificationChannels,
  rescheduleRollingCourseNotifications,
  syncTaskRemindersAndCalendar,
} from '../services/reminderAndAlarmService.ts';
import {
  applyTaskPatchWithRevision,
  rollbackTaskWithRevision,
} from '../domain/taskDiff.ts';
import {
  formatActiveWeeks,
  getUpcomingClassOccurrences,
  parseWeekExpression,
  pickCourseColor,
} from '../domain/timetableMath.ts';
import { getCountdownBadge } from '../domain/timelineGrouping.ts';
import { inferSemesterLabel } from '../domain/resourceClassifier.ts';

export interface PendingReviewState {
  envelope: AIActionEnvelope;
  sourceType: InputSourceType;
  sourceSnippet: string;
  sourceImageUri: string;
}

export interface SharedIncomingPayload {
  text?: string;
  imageUri?: string;
  imageBase64?: string;
}

interface AppContextValue {
  ready: boolean;
  aiLoading: boolean;
  tasks: TaskItem[];
  courses: CourseItem[];
  semester: SemesterConfig | null;
  alarms: AlarmRecord[];
  resources: StudyResource[];
  aiConfig: AIProviderConfig;
  toastMessage: string | null;
  pendingReview: PendingReviewState | null;
  pendingTimetableDrafts: CourseDraft[] | null;
  sharedIncoming: SharedIncomingPayload | null;
  activeTab: 'timeline' | 'timetable' | 'resources' | 'settings';
  setActiveTab: (tab: 'timeline' | 'timetable' | 'resources' | 'settings') => void;
  cancelAIRequest: () => void;
  addStudyResource: (res: Omit<StudyResource, 'id' | 'createdAt'>) => Promise<void>;
  updateStudyResource: (res: StudyResource) => Promise<void>;
  archiveResourcesToSemester: (ids: string[], semesterLabel: string) => Promise<void>;
  removeStudyResource: (id: string) => Promise<void>;
  showToast: (msg: string) => void;
  clearPendingReview: () => void;
  clearPendingTimetableDrafts: () => void;
  clearSharedIncoming: () => void;
  reloadAllData: () => Promise<void>;
  submitToAI: (params: {
    text?: string;
    imageUri?: string;
    imageBase64?: string;
    imagesBase64?: string[];
    imageMimeType?: string;
    sourceType: InputSourceType;
    hint?: ParseIntentHint;
  }) => Promise<void>;
  runOfflineDemo: (mode: 'ddl_and_diff' | 'timetable' | 'alarm') => Promise<void>;
  commitAIActions: (actions: AIAction[], meta: {
    sourceType: InputSourceType;
    sourceSnippet: string;
    sourceImageUri: string;
  }) => Promise<void>;
  triggerImmediateAlarm: (alarm: AlarmDraft, sourceText: string) => Promise<void>;
  createManualTask: (draft: {
    title: string;
    courseName: string;
    startAt?: string;
    dueAt: string;
    location: string;
    priority: TaskItem['priority'];
    notes: string;
  }) => Promise<void>;
  toggleTaskStatus: (taskId: string) => Promise<void>;
  applyManualTaskEdit: (
    taskId: string,
    patch: TaskPatch,
    reason?: string
  ) => Promise<void>;
  rollbackTaskToRevision: (
    task: TaskItem,
    revision: TaskRevision
  ) => Promise<void>;
  removeTask: (taskId: string) => Promise<void>;
  confirmTimetableImport: (
    drafts: CourseDraft[],
    replaceExisting: boolean
  ) => Promise<void>;
  saveSingleCourse: (course: CourseItem) => Promise<void>;
  removeCourse: (courseId: string) => Promise<void>;
  updateSemester: (next: SemesterConfig) => Promise<void>;
  rescheduleAllNotifications: () => Promise<void>;
  updateAIConfig: (next: AIProviderConfig) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [semester, setSemester] = useState<SemesterConfig | null>(null);
  const [alarms, setAlarms] = useState<AlarmRecord[]>([]);
  const [resources, setResources] = useState<StudyResource[]>([]);
  const [aiConfig, setAiConfig] = useState<AIProviderConfig>(getDefaultAIConfig());
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [pendingReview, setPendingReview] = useState<PendingReviewState | null>(
    null
  );
  const [pendingTimetableDrafts, setPendingTimetableDrafts] = useState<
    CourseDraft[] | null
  >(null);
  const [sharedIncoming, setSharedIncoming] =
    useState<SharedIncomingPayload | null>(null);
  const [activeTab, setActiveTab] = useState<
    'timeline' | 'timetable' | 'resources' | 'settings'
  >('timeline');

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 4200);
  }, []);

  const cancelAIRequest = useCallback(() => {
    if (aiAbortRef.current) {
      aiAbortRef.current.abort();
      aiAbortRef.current = null;
    }
    setAiLoading(false);
    showToast('已停止本次 AI 识别');
  }, [showToast]);

  const reloadAllData = useCallback(async () => {
    const [sem, allTasks, savedAiCfg, recentAlarms, allRes] = await Promise.all([
      getActiveSemester(),
      getAllTasks(),
      loadAIConfig(),
      getRecentAlarms(20),
      getAllStudyResources(),
    ]);
    const semCourses = await getCoursesBySemester(sem.id);
    setSemester(sem);
    setTasks(allTasks);
    setCourses(semCourses);
    setAlarms(recentAlarms);
    setResources(allRes);
    setAiConfig(savedAiCfg);
    await rescheduleRollingCourseNotifications(semCourses, sem);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        await initializeNotificationChannels();
        await reloadAllData();
      } catch (err) {
        console.warn('Startup initialization fallback:', err);
      } finally {
        setReady(true);
      }
    })();
  }, [reloadAllData]);

  // Listen for Android System Share Sheet & WeChat "Open with..." deep links
  const handleShareUrl = useCallback(
    async (url: string | null) => {
      if (!url) return;
      if (url.startsWith('campusddl://archive')) {
        try {
          const parsed = Linking.parse(url);
          const fileUri =
            typeof parsed.queryParams?.fileUri === 'string'
              ? parsed.queryParams.fileUri
              : '';
          const fileName =
            typeof parsed.queryParams?.fileName === 'string'
              ? parsed.queryParams.fileName
              : '微信归档资料.pdf';
          const mimeType =
            typeof parsed.queryParams?.mimeType === 'string'
              ? parsed.queryParams.mimeType
              : 'application/pdf';

          if (!fileUri) return;
          const vaultDir = new Directory(Paths.document, 'study_vault');
          if (!vaultDir.exists) {
            vaultDir.create({ intermediates: true, idempotent: true });
          }
          let finalUri = fileUri;
          try {
            const src = new File(fileUri);
            const dest = new File(
              vaultDir,
              `${Date.now()}_${fileName.replace(/[^\w.\-\u4e00-\u9fa5]/g, '_')}`
            );
            await src.copy(dest);
            finalUri = dest.uri;
          } catch {}

          const matchedCourse = courses.find((c) => {
            const clean = c.name.replace(/[（(].*?[）)]/g, '').trim();
            return (
              clean.length >= 2 &&
              fileName.toLowerCase().includes(clean.slice(0, 2).toLowerCase())
            );
          });
          const item: StudyResource = {
            id: makeId('res'),
            title: fileName,
            subject: matchedCourse?.name || '微信归档资料',
            semesterLabel: inferSemesterLabel(semester?.firstMondayDate),
            sourceType: 'wechat_local',
            uriOrUrl: finalUri,
            mimeType,
            tags: ['微信直达', /\.pdf$/i.test(fileName) ? 'PDF' : '文档'],
            notes: '通过微信“用其他应用打开”自动归档',
            createdAt: new Date().toISOString(),
          };
          await upsertStudyResource(item);
          setResources(await getAllStudyResources());
          setActiveTab('resources');
          showToast(`📁 已从微信自动归档「${fileName}」至「${item.subject}」`);
        } catch {}
        return;
      }

      if (!url.startsWith('campusddl://share')) return;
      try {
        const parsed = Linking.parse(url);
        const sharedText =
          typeof parsed.queryParams?.text === 'string'
            ? parsed.queryParams.text
            : undefined;
        const sharedImageUri =
          typeof parsed.queryParams?.imageUri === 'string'
            ? parsed.queryParams.imageUri
            : undefined;

        let imageBase64: string | undefined;
        if (sharedImageUri) {
          const f = new File(sharedImageUri);
          if (f.exists) {
            imageBase64 = await f.base64();
          }
        }
        if (sharedText || sharedImageUri) {
          setSharedIncoming({
            text: sharedText,
            imageUri: sharedImageUri,
            imageBase64,
          });
          showToast('已接收外部分享内容，点击一键智能解析');
        }
      } catch {}
    },
    [courses, showToast]
  );

  useEffect(() => {
    Linking.getInitialURL().then(handleShareUrl).catch(() => {});
    const sub = Linking.addEventListener('url', (ev) => {
      handleShareUrl(ev.url);
    });
    return () => sub.remove();
  }, [handleShareUrl]);

  const triggerImmediateAlarm = useCallback(
    async (alarm: AlarmDraft, sourceText: string) => {
      const res = await dispatchSystemClockAlarm(alarm);
      const record: AlarmRecord = {
        ...alarm,
        id: makeId('alarm'),
        sourceText,
        dispatchedToSystem: res.dispatchedToSystem,
        createdAt: new Date().toISOString(),
      };
      await insertAlarmRecord(record);
      setAlarms((prev) => [record, ...prev.slice(0, 19)]);
      showToast(`⏰ ${res.message}`);
    },
    [showToast]
  );

  const routeEnvelopeResult = useCallback(
    async (
      envelope: AIActionEnvelope,
      meta: {
        sourceType: InputSourceType;
        sourceSnippet: string;
        sourceImageUri: string;
      }
    ) => {
      if (envelope.actions.length === 0) {
        showToast('未在内容中识别到明确的 DDL、课表或闹钟信息');
        return;
      }

      // 1. Handle Bell Schedule updates automatically (merge recognized periods with existing schedule)
      const bellAction = envelope.actions.find(
        (a) => a.type === 'PARSE_BELL_SCHEDULE'
      );
      if (bellAction && bellAction.type === 'PARSE_BELL_SCHEDULE' && semester) {
        const mergedMap = new Map(
          semester.bellSchedule.map((b) => [b.period, b])
        );
        for (const p of bellAction.periods) {
          mergedMap.set(p.period, p);
        }
        const mergedBellSchedule = Array.from(mergedMap.values()).sort(
          (a, b) => a.period - b.period
        );
        const nextSem: SemesterConfig = {
          ...semester,
          bellSchedule: mergedBellSchedule,
        };
        await saveSemesterConfig(nextSem);
        setSemester(nextSem);
        await rescheduleRollingCourseNotifications(courses, nextSem);
        showToast(
          `⏰ 已从图片自动同步 ${bellAction.periods.length} 个节次的真实上课时间`
        );
      }

      // 2. Separate Timetable actions for visual grid preview
      const timetableAction = envelope.actions.find(
        (a) => a.type === 'PARSE_TIMETABLE'
      );
      if (timetableAction && timetableAction.type === 'PARSE_TIMETABLE') {
        setPendingTimetableDrafts(timetableAction.courses);
        setActiveTab('timetable');
      }

      // 3. Immediate execution for single natural-language alarm ("我说一句什么时候，你就给我订了")
      const alarmActions = envelope.actions.filter(
        (a): a is Extract<AIAction, { type: 'SET_ALARM' }> =>
          a.type === 'SET_ALARM'
      );
      const taskActions = envelope.actions.filter(
        (a) => a.type === 'CREATE_TASK' || a.type === 'UPDATE_TASK'
      );

      if (alarmActions.length > 0 && alarmActions.length <= 2 && taskActions.length === 0) {
        for (const act of alarmActions) {
          await triggerImmediateAlarm(act.alarm, meta.sourceSnippet || envelope.summary);
        }
        return;
      }

      // 4. Open confirmation / Before->After Diff card modal for DDL creations & updates (or multi-alarms)
      const reviewable = [...taskActions, ...alarmActions];
      if (reviewable.length > 0) {
        setPendingReview({
          envelope: {
            summary: envelope.summary,
            actions: reviewable,
          },
          ...meta,
        });
      }
    },
    [courses, semester, showToast, triggerImmediateAlarm]
  );

  const submitToAI = useCallback(
    async (params: {
      text?: string;
      imageUri?: string;
      imageBase64?: string;
      imagesBase64?: string[];
      imageMimeType?: string;
      sourceType: InputSourceType;
      hint?: ParseIntentHint;
    }) => {
      if (!semester) return;
      if (aiAbortRef.current) {
        aiAbortRef.current.abort();
      }
      const controller = new AbortController();
      aiAbortRef.current = controller;
      setAiLoading(true);
      try {
        const envelope = await analyzeWithMultimodalAI(aiConfig, {
          text: params.text,
          imageBase64: params.imageBase64,
          imagesBase64: params.imagesBase64,
          imageMimeType: params.imageMimeType,
          hint: params.hint ?? 'auto',
          activeTasks: tasks,
          semester,
          signal: controller.signal,
        });
        await routeEnvelopeResult(envelope, {
          sourceType: params.sourceType,
          sourceSnippet: (params.text ?? '').slice(0, 140),
          sourceImageUri: params.imageUri ?? '',
        });
      } finally {
        if (aiAbortRef.current === controller) {
          aiAbortRef.current = null;
        }
        setAiLoading(false);
      }
    },
    [aiConfig, routeEnvelopeResult, semester, tasks]
  );

  const runOfflineDemo = useCallback(
    async (mode: 'ddl_and_diff' | 'timetable' | 'alarm') => {
      const envelope = buildInteractiveDemoEnvelope(mode, tasks, new Date());
      await routeEnvelopeResult(envelope, {
        sourceType: 'manual',
        sourceSnippet: '免 Key 交互演示数据',
        sourceImageUri: '',
      });
    },
    [routeEnvelopeResult, tasks]
  );

  const commitAIActions = useCallback(
    async (
      actions: AIAction[],
      meta: {
        sourceType: InputSourceType;
        sourceSnippet: string;
        sourceImageUri: string;
      }
    ) => {
      if (!semester) return;
      const nowIso = new Date().toISOString();
      let createdCount = 0;
      let updatedCount = 0;

      for (const act of actions) {
        if (act.type === 'SET_ALARM') {
          await triggerImmediateAlarm(act.alarm, meta.sourceSnippet);
        } else if (act.type === 'CREATE_TASK') {
          const baseTask: TaskItem = {
            id: makeId('task'),
            title: act.task.title,
            courseName: act.task.courseName ?? '',
            startAt: act.task.startAt || undefined,
            dueAt: act.task.dueAt,
            location: act.task.location ?? '',
            priority: act.task.priority ?? 'medium',
            status: 'todo',
            notes: act.task.notes ?? '',
            subtasks: (act.task.subtasks ?? []).map((st, sIdx) => ({
              id: `sub_${Date.now()}_${sIdx}_${Math.random().toString(36).slice(2, 5)}`,
              title: st,
              done: false,
            })),
            remindOffsetsMin: act.task.remindOffsetsMin ?? [1440, 180, 30],
            sourceType: meta.sourceType,
            sourceSnippet: meta.sourceSnippet,
            sourceImageUri: meta.sourceImageUri,
            notificationIds: [],
            calendarEventId: '',
            revisionCount: 0,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          const synced = await syncTaskRemindersAndCalendar(
            baseTask,
            semester.syncTasksToCalendar
          );
          await upsertTask({ ...baseTask, ...synced });
          createdCount += 1;
        } else if (act.type === 'UPDATE_TASK') {
          const existing = tasks.find((t) => t.id === act.targetTaskId);
          if (!existing) continue;
          const { updatedTask, revision } = applyTaskPatchWithRevision(
            existing,
            act.patch,
            act.reason,
            nowIso
          );
          const synced = await syncTaskRemindersAndCalendar(
            updatedTask,
            semester.syncTasksToCalendar
          );
          await saveTaskWithRevision({ ...updatedTask, ...synced }, revision);
          updatedCount += 1;
        }
      }

      const freshTasks = await getAllTasks();
      setTasks(freshTasks);
      setPendingReview(null);

      if (createdCount > 0 || updatedCount > 0) {
        const parts: string[] = [];
        if (createdCount > 0) parts.push(`新增 ${createdCount} 项 DDL`);
        if (updatedCount > 0) parts.push(`迭代更新 ${updatedCount} 项 DDL`);
        showToast(`✅ 已${parts.join('、')}，并自动排好提醒`);
      }
    },
    [semester, showToast, tasks, triggerImmediateAlarm]
  );

  const createManualTask = useCallback(
    async (draft: {
      title: string;
      courseName: string;
      startAt?: string;
      dueAt: string;
      location: string;
      priority: TaskItem['priority'];
      notes: string;
    }) => {
      if (!semester) return;
      const nowIso = new Date().toISOString();
      const task: TaskItem = {
        id: makeId('task'),
        title: draft.title.trim(),
        courseName: draft.courseName.trim(),
        startAt: draft.startAt || undefined,
        dueAt: draft.dueAt,
        location: draft.location.trim(),
        priority: draft.priority,
        status: 'todo',
        notes: draft.notes.trim(),
        remindOffsetsMin: [1440, 180, 30],
        sourceType: 'manual',
        sourceSnippet: '',
        sourceImageUri: '',
        notificationIds: [],
        calendarEventId: '',
        revisionCount: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const synced = await syncTaskRemindersAndCalendar(
        task,
        semester.syncTasksToCalendar
      );
      await upsertTask({ ...task, ...synced });
      setTasks(await getAllTasks());
      showToast('✅ 已添加至时间线并设置提醒');
    },
    [semester, showToast]
  );

  // Keep Android Home Screen Widget snapshot synced locally in Paths.document/widget_snapshot.json
  useEffect(() => {
    if (!ready || !semester) return;
    (async () => {
      try {
        const now = new Date();
        const upcoming = getUpcomingClassOccurrences(courses, semester, now, 2);
        const nextOcc = upcoming[0];
        let nextClassTitle = '今日暂无后续课程';
        let nextClassMeta = '放心安排自习与 DDL 冲刺';
        if (nextOcc) {
          const hh = String(nextOcc.classStartAt.getHours()).padStart(2, '0');
          const mm = String(nextOcc.classStartAt.getMinutes()).padStart(2, '0');
          const isToday =
            nextOcc.classStartAt.getDate() === now.getDate() &&
            nextOcc.classStartAt.getMonth() === now.getMonth();
          nextClassTitle = `${isToday ? '今天' : '明天'} ${hh}:${mm} · ${nextOcc.course.name}`;
          nextClassMeta = nextOcc.course.classroom
            ? `@${nextOcc.course.classroom}`
            : '点击打开课表查看详情';
        }
        const topTasks = tasks
          .filter((t) => t.status !== 'done')
          .sort(
            (a, b) =>
              new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime()
          )
          .slice(0, 3)
          .map((t) => ({
            title: t.title,
            badge: getCountdownBadge(t, now).label,
          }));
        const snapshotFile = new File(Paths.document, 'widget_snapshot.json');
        await snapshotFile.write(
          JSON.stringify({
            nextClassTitle,
            nextClassMeta,
            tasks: topTasks,
            updatedAt: now.toISOString(),
          })
        );
      } catch {
        // Non-fatal
      }
    })();
  }, [courses, ready, semester, tasks]);

  const toggleTaskStatus = useCallback(
    async (taskId: string) => {
      if (!semester) return;
      const existing = tasks.find((t) => t.id === taskId);
      if (!existing) return;

      // Recurring task (daily / weekly): roll dueAt forward instead of archiving
      if (
        existing.status !== 'done' &&
        (existing.recurrence === 'daily' || existing.recurrence === 'weekly')
      ) {
        const addDays = existing.recurrence === 'daily' ? 1 : 7;
        const base = new Date(existing.dueAt);
        const nextDue = new Date(
          (Number.isNaN(base.getTime()) ? Date.now() : base.getTime()) +
            addDays * 24 * 60 * 60 * 1000
        );
        const rolled: TaskItem = {
          ...existing,
          dueAt: nextDue.toISOString(),
          status: 'todo',
          subtasks: (existing.subtasks ?? []).map((s) => ({ ...s, done: false })),
          updatedAt: new Date().toISOString(),
        };
        const synced = await syncTaskRemindersAndCalendar(
          rolled,
          semester.syncTasksToCalendar
        );
        await upsertTask({ ...rolled, ...synced });
        setTasks(await getAllTasks());
        showToast(
          existing.recurrence === 'daily'
            ? '🔁 每日重复任务已打卡，已自动排至明天'
            : '🔁 每周重复任务已完成，已自动排至下周'
        );
        return;
      }

      const nextStatus: TaskItem['status'] =
        existing.status === 'done' ? 'todo' : 'done';
      const updated: TaskItem = {
        ...existing,
        status: nextStatus,
        updatedAt: new Date().toISOString(),
      };
      const synced = await syncTaskRemindersAndCalendar(
        updated,
        semester.syncTasksToCalendar
      );
      await upsertTask({ ...updated, ...synced });
      setTasks(await getAllTasks());
    },
    [semester, showToast, tasks]
  );

  const applyManualTaskEdit = useCallback(
    async (taskId: string, patch: TaskPatch, reason = '手动编辑修改') => {
      if (!semester) return;
      const existing = tasks.find((t) => t.id === taskId);
      if (!existing) return;
      const { updatedTask, revision } = applyTaskPatchWithRevision(
        existing,
        patch,
        reason,
        new Date().toISOString()
      );
      const synced = await syncTaskRemindersAndCalendar(
        updatedTask,
        semester.syncTasksToCalendar
      );
      await saveTaskWithRevision({ ...updatedTask, ...synced }, revision);
      setTasks(await getAllTasks());
      showToast('✅ 已保存修改并同步提醒时间');
    },
    [semester, showToast, tasks]
  );

  const rollbackTaskToRevision = useCallback(
    async (task: TaskItem, revision: TaskRevision) => {
      if (!semester) return;
      const rolled = rollbackTaskWithRevision(
        task,
        revision,
        new Date().toISOString()
      );
      const synced = await syncTaskRemindersAndCalendar(
        rolled,
        semester.syncTasksToCalendar
      );
      await upsertTask({
        ...rolled,
        ...synced,
        revisionCount: Math.max(0, task.revisionCount - 1),
      });
      await deleteRevisionById(revision.id);
      setTasks(await getAllTasks());
      showToast('↩️ 已成功撤回到修改前的版本');
    },
    [semester, showToast]
  );

  const removeTask = useCallback(
    async (taskId: string) => {
      const existing = tasks.find((t) => t.id === taskId);
      if (existing) {
        await cancelTaskRemindersAndCalendar(existing);
      }
      await deleteTaskById(taskId);
      setTasks(await getAllTasks());
      showToast('已删除该事项并清理提醒');
    },
    [showToast, tasks]
  );

  const confirmTimetableImport = useCallback(
    async (drafts: CourseDraft[], replaceExisting: boolean) => {
      if (!semester) return;
      const newItems: CourseItem[] = drafts.map((d) => {
        const activeWeeks =
          d.activeWeeks && d.activeWeeks.length > 0
            ? d.activeWeeks
            : parseWeekExpression(d.weekExpr ?? '1-16周', semester.totalWeeks);
        return {
          id: makeId('course'),
          semesterId: semester.id,
          name: d.name.trim(),
          teacher: (d.teacher ?? '').trim(),
          classroom: (d.classroom ?? '').trim(),
          dayOfWeek: d.dayOfWeek,
          startPeriod: d.startPeriod,
          endPeriod: d.endPeriod,
          activeWeeks,
          weekLabel: d.weekExpr?.trim() || formatActiveWeeks(activeWeeks),
          colorTag: pickCourseColor(d.name.trim()),
          notes: (d.notes ?? '').trim(),
          itemType: d.itemType ?? 'course',
          customStartTime: d.customStartTime,
          customEndTime: d.customEndTime,
          specificDate: d.specificDate,
        };
      });

      const merged = replaceExisting ? newItems : [...courses, ...newItems];
      await replaceAllCoursesForSemester(semester.id, merged);
      const freshCourses = await getCoursesBySemester(semester.id);
      setCourses(freshCourses);
      setPendingTimetableDrafts(null);

      const scheduledCount = await rescheduleRollingCourseNotifications(
        freshCourses,
        semester
      );
      showToast(
        `🎓 已导入 ${newItems.length} 门课程，已排好近期 ${scheduledCount} 节次课前提醒`
      );
    },
    [courses, semester, showToast]
  );

  const saveSingleCourse = useCallback(
    async (course: CourseItem) => {
      if (!semester) return;
      await upsertCourse(course);
      const fresh = await getCoursesBySemester(semester.id);
      setCourses(fresh);
      await rescheduleRollingCourseNotifications(fresh, semester);
      showToast('✅ 课程已保存并刷新课前提醒');
    },
    [semester, showToast]
  );

  const removeCourse = useCallback(
    async (courseId: string) => {
      if (!semester) return;
      await deleteCourseById(courseId);
      const fresh = await getCoursesBySemester(semester.id);
      setCourses(fresh);
      await rescheduleRollingCourseNotifications(fresh, semester);
      showToast('已移除该课程');
    },
    [semester, showToast]
  );

  const updateSemester = useCallback(
    async (next: SemesterConfig) => {
      await saveSemesterConfig(next);
      setSemester(next);
      await rescheduleRollingCourseNotifications(courses, next);
      showToast('✅ 学期与作息配置已更新');
    },
    [courses, showToast]
  );

  const rescheduleAllNotifications = useCallback(async () => {
    if (!semester) return;
    await rescheduleRollingCourseNotifications(courses, semester);
    for (const t of tasks) {
      if (t.status === 'done') continue;
      const synced = await syncTaskRemindersAndCalendar(
        t,
        semester.syncTasksToCalendar
      );
      await upsertTask({ ...t, ...synced });
    }
    setTasks(await getAllTasks());
  }, [courses, semester, tasks]);

  const updateAIConfig = useCallback(
    async (next: AIProviderConfig) => {
      const normalized: AIProviderConfig = {
        ...next,
        profiles: {
          ...(next.profiles ?? {}),
          [next.presetId]: {
            baseUrl: next.baseUrl,
            apiKey: next.apiKey,
            visionModel: next.visionModel,
            textModel: next.textModel,
          },
        },
      };
      await saveAIConfig(normalized);
      setAiConfig(normalized);
      showToast('✅ AI 模型配置已加密保存（各厂商 Key 独立保留）');
    },
    [showToast]
  );

  const addStudyResource = useCallback(
    async (draft: Omit<StudyResource, 'id' | 'createdAt'>) => {
      const defaultSem = inferSemesterLabel(semester?.firstMondayDate);
      const item: StudyResource = {
        ...draft,
        semesterLabel: draft.semesterLabel?.trim() || defaultSem,
        id: makeId('res'),
        createdAt: new Date().toISOString(),
      };
      await upsertStudyResource(item);
      setResources(await getAllStudyResources());
      showToast(`📁 已归档至「${item.semesterLabel} · ${item.subject}」`);
    },
    [semester?.firstMondayDate, showToast]
  );

  const updateStudyResource = useCallback(
    async (updated: StudyResource) => {
      await upsertStudyResource(updated);
      setResources(await getAllStudyResources());
      showToast(`已更新资料「${updated.title}」`);
    },
    [showToast]
  );

  const archiveResourcesToSemester = useCallback(
    async (ids: string[], semesterLabel: string) => {
      const clean = semesterLabel.trim();
      if (!clean || ids.length === 0) return;
      await batchUpdateStudyResourceSemester(ids, clean);
      setResources(await getAllStudyResources());
      showToast(`📦 已将 ${ids.length} 份资料归档至「${clean}」`);
    },
    [showToast]
  );

  const removeStudyResource = useCallback(
    async (id: string) => {
      const target = resources.find((r) => r.id === id);
      if (
        target &&
        target.sourceType === 'wechat_local' &&
        target.uriOrUrl.includes('study_vault')
      ) {
        try {
          const f = new File(target.uriOrUrl);
          if (f.exists) {
            f.delete();
          }
        } catch {
          // Non-fatal: still remove DB record
        }
      }
      await deleteStudyResourceById(id);
      setResources(await getAllStudyResources());
      showToast('已移除该资料条目');
    },
    [resources, showToast]
  );

  return (
    <AppContext.Provider
      value={{
        ready,
        aiLoading,
        tasks,
        courses,
        semester,
        alarms,
        resources,
        aiConfig,
        toastMessage,
        pendingReview,
        pendingTimetableDrafts,
        sharedIncoming,
        activeTab,
        setActiveTab,
        cancelAIRequest,
        addStudyResource,
        updateStudyResource,
        archiveResourcesToSemester,
        removeStudyResource,
        showToast,
        clearPendingReview: () => setPendingReview(null),
        clearPendingTimetableDrafts: () => setPendingTimetableDrafts(null),
        clearSharedIncoming: () => setSharedIncoming(null),
        reloadAllData,
        submitToAI,
        runOfflineDemo,
        commitAIActions,
        triggerImmediateAlarm,
        createManualTask,
        toggleTaskStatus,
        applyManualTaskEdit,
        rollbackTaskToRevision,
        removeTask,
        confirmTimetableImport,
        saveSingleCourse,
        removeCourse,
        updateSemester,
        rescheduleAllNotifications,
        updateAIConfig,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useAppStore(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useAppStore must be used within AppProvider');
  }
  return ctx;
}
