import * as SQLite from 'expo-sqlite';
import { File, Paths } from 'expo-file-system';
import type {
  AlarmRecord,
  CourseItem,
  SemesterConfig,
  StudyResource,
  TaskItem,
  TaskRevision,
} from '../domain/types.ts';
import {
  calculateFirstMondayFromCurrentWeek,
  DEFAULT_BELL_SCHEDULE,
} from '../domain/timetableMath.ts';

const DB_NAME = 'campus_ddl_assistant.db';
const JSON_FALLBACK_FILENAME = 'campus_ddl_local_store_v1.json';
const TARGET_SCHEMA_VERSION = 6;

export interface FullBackupPayload {
  schemaVersion: number;
  exportedAt: string;
  semester: SemesterConfig;
  courses: CourseItem[];
  tasks: TaskItem[];
  revisions: TaskRevision[];
  alarms: AlarmRecord[];
  resources?: StudyResource[];
}

function createDefaultSemester(): SemesterConfig {
  return {
    id: 'default_semester',
    name: '当前学期',
    firstMondayDate: calculateFirstMondayFromCurrentWeek(new Date(), 15),
    totalWeeks: 18,
    preClassRemindMin: 20,
    syncCoursesToCalendar: false,
    syncTasksToCalendar: true,
    bellSchedule: DEFAULT_BELL_SCHEDULE,
  };
}

function createEmptyStore(): FullBackupPayload {
  return {
    schemaVersion: TARGET_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    semester: createDefaultSemester(),
    courses: [],
    tasks: [],
    revisions: [],
    alarms: [],
    resources: [],
  };
}

// ==================== Automatic Storage Engine Selector ====================
// Some domestic Android ROMs running inside Expo Go trigger an NDK std::filesystem bug
// ("Path already points to a non-normal file") when expo-sqlite creates /files/SQLite.
// When that happens, we transparently fall back to persistent Java/Kotlin File JSON storage
// via expo-file-system so all data remains 100% persisted locally on the phone.

type StorageMode = 'uninitialized' | 'sqlite' | 'json_file';

let storageMode: StorageMode = 'uninitialized';
let dbInstance: SQLite.SQLiteDatabase | null = null;
let jsonCache: FullBackupPayload | null = null;
let initPromise: Promise<StorageMode> | null = null;

async function loadJsonStore(): Promise<FullBackupPayload> {
  if (jsonCache) return jsonCache;
  try {
    const file = new File(Paths.document, JSON_FALLBACK_FILENAME);
    if (file.exists) {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as Partial<FullBackupPayload>;
      if (parsed && parsed.semester) {
        jsonCache = {
          schemaVersion: TARGET_SCHEMA_VERSION,
          exportedAt: parsed.exportedAt ?? new Date().toISOString(),
          semester: parsed.semester,
          courses: Array.isArray(parsed.courses) ? parsed.courses : [],
          tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
          revisions: Array.isArray(parsed.revisions) ? parsed.revisions : [],
          alarms: Array.isArray(parsed.alarms) ? parsed.alarms : [],
          resources: Array.isArray(parsed.resources) ? parsed.resources : [],
        };
        return jsonCache;
      }
    }
  } catch {
    // Initialize fresh store below
  }
  jsonCache = createEmptyStore();
  await persistJsonStore(jsonCache);
  return jsonCache;
}

async function persistJsonStore(store: FullBackupPayload): Promise<void> {
  jsonCache = store;
  try {
    const file = new File(Paths.document, JSON_FALLBACK_FILENAME);
    await file.write(
      JSON.stringify({
        ...store,
        exportedAt: new Date().toISOString(),
      })
    );
  } catch {
    try {
      const cacheFile = new File(Paths.cache, JSON_FALLBACK_FILENAME);
      await cacheFile.write(JSON.stringify(store));
    } catch {
      // Keep in-memory cache alive even if sandbox denies disk write
    }
  }
}

async function initEngine(): Promise<StorageMode> {
  if (storageMode !== 'uninitialized') return storageMode;
  if (initPromise) return initPromise;

  initPromise = (async (): Promise<StorageMode> => {
    // Attempt 1: Native SQLite (default directory, then Paths.document directory)
    try {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await db.execAsync(
        'PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;'
      );
      await migrateDb(db);
      await ensureDefaultSemesterSqlite(db);
      dbInstance = db;
      storageMode = 'sqlite';
      return storageMode;
    } catch {
      try {
        const docDirPath = Paths.document.uri
          .replace(/^file:\/\//, '')
          .replace(/\/+$/, '');
        const db = await SQLite.openDatabaseAsync(
          DB_NAME,
          undefined,
          docDirPath
        );
        await db.execAsync('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;');
        await migrateDb(db);
        await ensureDefaultSemesterSqlite(db);
        dbInstance = db;
        storageMode = 'sqlite';
        return storageMode;
      } catch {
        // Seamless fallback to persistent JSON file engine via expo-file-system
        await loadJsonStore();
        storageMode = 'json_file';
        return storageMode;
      }
    }
  })();

  return initPromise;
}

async function getSqliteDb(): Promise<SQLite.SQLiteDatabase | null> {
  const mode = await initEngine();
  return mode === 'sqlite' ? dbInstance : null;
}

async function migrateDb(db: SQLite.SQLiteDatabase): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>(
    'PRAGMA user_version;'
  );
  const currentVersion = row?.user_version ?? 0;

  if (currentVersion < 1) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS semester_configs (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        first_monday_date TEXT NOT NULL,
        total_weeks INTEGER NOT NULL DEFAULT 18,
        pre_class_remind_min INTEGER NOT NULL DEFAULT 20,
        sync_courses_to_calendar INTEGER NOT NULL DEFAULT 0,
        sync_tasks_to_calendar INTEGER NOT NULL DEFAULT 1,
        bell_schedule_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY NOT NULL,
        title TEXT NOT NULL,
        course_name TEXT NOT NULL DEFAULT '',
        due_at TEXT NOT NULL,
        location TEXT NOT NULL DEFAULT '',
        priority TEXT NOT NULL DEFAULT 'medium',
        status TEXT NOT NULL DEFAULT 'todo',
        notes TEXT NOT NULL DEFAULT '',
        remind_offsets_json TEXT NOT NULL DEFAULT '[1440,180,30]',
        source_type TEXT NOT NULL DEFAULT 'manual',
        source_snippet TEXT NOT NULL DEFAULT '',
        source_image_uri TEXT NOT NULL DEFAULT '',
        notification_ids_json TEXT NOT NULL DEFAULT '[]',
        calendar_event_id TEXT NOT NULL DEFAULT '',
        revision_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_tasks_due_at ON tasks(due_at);
      CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);

      CREATE TABLE IF NOT EXISTS task_revisions (
        id TEXT PRIMARY KEY NOT NULL,
        task_id TEXT NOT NULL,
        before_snapshot_json TEXT NOT NULL,
        after_snapshot_json TEXT NOT NULL,
        change_reason TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_revisions_task_id ON task_revisions(task_id);

      CREATE TABLE IF NOT EXISTS courses (
        id TEXT PRIMARY KEY NOT NULL,
        semester_id TEXT NOT NULL,
        name TEXT NOT NULL,
        teacher TEXT NOT NULL DEFAULT '',
        classroom TEXT NOT NULL DEFAULT '',
        day_of_week INTEGER NOT NULL,
        start_period INTEGER NOT NULL,
        end_period INTEGER NOT NULL,
        active_weeks_json TEXT NOT NULL,
        week_label TEXT NOT NULL DEFAULT '1-16周',
        color_tag TEXT NOT NULL DEFAULT '#4F46E5',
        notes TEXT NOT NULL DEFAULT '',
        FOREIGN KEY (semester_id) REFERENCES semester_configs(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_courses_semester ON courses(semester_id);

      CREATE TABLE IF NOT EXISTS alarm_logs (
        id TEXT PRIMARY KEY NOT NULL,
        hour INTEGER NOT NULL,
        minute INTEGER NOT NULL,
        label TEXT NOT NULL,
        iso_days_json TEXT NOT NULL DEFAULT '[]',
        skip_ui INTEGER NOT NULL DEFAULT 1,
        source_text TEXT NOT NULL DEFAULT '',
        dispatched_to_system INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      PRAGMA user_version = 1;
    `);
  }

  if (currentVersion < 2) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS study_resources (
        id TEXT PRIMARY KEY NOT NULL,
        title TEXT NOT NULL,
        subject TEXT NOT NULL DEFAULT '未分类',
        source_type TEXT NOT NULL DEFAULT 'wechat_local',
        uri_or_url TEXT NOT NULL,
        mime_type TEXT NOT NULL DEFAULT '',
        tags_json TEXT NOT NULL DEFAULT '[]',
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_resources_subject ON study_resources(subject);

      PRAGMA user_version = 2;
    `);
  }

  if (currentVersion < 3) {
    const safeAlter = async (sql: string) => {
      try {
        await db.execAsync(sql);
      } catch {
        // Column may already exist
      }
    };
    await safeAlter(
      "ALTER TABLE courses ADD COLUMN item_type TEXT NOT NULL DEFAULT 'course';"
    );
    await safeAlter(
      "ALTER TABLE courses ADD COLUMN custom_start_time TEXT NOT NULL DEFAULT '';"
    );
    await safeAlter(
      "ALTER TABLE courses ADD COLUMN custom_end_time TEXT NOT NULL DEFAULT '';"
    );
    await safeAlter(
      "ALTER TABLE courses ADD COLUMN specific_date TEXT NOT NULL DEFAULT '';"
    );
    await db.execAsync('PRAGMA user_version = 3;');
  }

  if (currentVersion < 4) {
    const safeAlter = async (sql: string) => {
      try {
        await db.execAsync(sql);
      } catch {
        // Column may already exist
      }
    };
    await safeAlter(
      "ALTER TABLE tasks ADD COLUMN subtasks_json TEXT NOT NULL DEFAULT '[]';"
    );
    await safeAlter(
      "ALTER TABLE tasks ADD COLUMN recurrence TEXT NOT NULL DEFAULT 'none';"
    );
    await db.execAsync('PRAGMA user_version = 4;');
  }

  if (currentVersion < 5) {
    const safeAlter = async (sql: string) => {
      try {
        await db.execAsync(sql);
      } catch {
        // Column may already exist
      }
    };
    await safeAlter(
      "ALTER TABLE tasks ADD COLUMN start_at TEXT NOT NULL DEFAULT '';"
    );
    await db.execAsync('PRAGMA user_version = 5;');
  }

  if (currentVersion < 6) {
    const safeAlter = async (sql: string) => {
      try {
        await db.execAsync(sql);
      } catch {
        // Column may already exist
      }
    };
    await safeAlter(
      "ALTER TABLE study_resources ADD COLUMN semester_label TEXT NOT NULL DEFAULT '';"
    );
    await db.execAsync(`PRAGMA user_version = ${TARGET_SCHEMA_VERSION};`);
  }
}

async function ensureDefaultSemesterSqlite(
  db: SQLite.SQLiteDatabase
): Promise<void> {
  const existing = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM semester_configs LIMIT 1;'
  );
  if (existing) return;

  const def = createDefaultSemester();
  await db.runAsync(
    `INSERT INTO semester_configs
      (id, name, first_monday_date, total_weeks, pre_class_remind_min, sync_courses_to_calendar, sync_tasks_to_calendar, bell_schedule_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
    [
      def.id,
      def.name,
      def.firstMondayDate,
      def.totalWeeks,
      def.preClassRemindMin,
      def.syncCoursesToCalendar ? 1 : 0,
      def.syncTasksToCalendar ? 1 : 0,
      JSON.stringify(def.bellSchedule),
    ]
  );
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

// ==================== Semester Repository ====================

export async function getActiveSemester(): Promise<SemesterConfig> {
  const db = await getSqliteDb();
  if (!db) {
    const store = await loadJsonStore();
    return store.semester;
  }

  const row = await db.getFirstAsync<Record<string, unknown>>(
    'SELECT * FROM semester_configs LIMIT 1;'
  );
  if (!row) return createDefaultSemester();

  return {
    id: String(row.id),
    name: String(row.name),
    firstMondayDate: String(row.first_monday_date),
    totalWeeks: Number(row.total_weeks),
    preClassRemindMin: Number(row.pre_class_remind_min),
    syncCoursesToCalendar: Number(row.sync_courses_to_calendar) === 1,
    syncTasksToCalendar: Number(row.sync_tasks_to_calendar) === 1,
    bellSchedule: safeJsonParse(
      String(row.bell_schedule_json),
      DEFAULT_BELL_SCHEDULE
    ),
  };
}

export async function saveSemesterConfig(config: SemesterConfig): Promise<void> {
  const db = await getSqliteDb();
  if (!db) {
    const store = await loadJsonStore();
    await persistJsonStore({ ...store, semester: config });
    return;
  }

  await db.runAsync(
    `INSERT OR REPLACE INTO semester_configs
      (id, name, first_monday_date, total_weeks, pre_class_remind_min, sync_courses_to_calendar, sync_tasks_to_calendar, bell_schedule_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
    [
      config.id,
      config.name,
      config.firstMondayDate,
      config.totalWeeks,
      config.preClassRemindMin,
      config.syncCoursesToCalendar ? 1 : 0,
      config.syncTasksToCalendar ? 1 : 0,
      JSON.stringify(config.bellSchedule),
    ]
  );
}

// ==================== Tasks & Revisions Repository ====================

function mapRowToTask(row: Record<string, unknown>): TaskItem {
  const startAtRaw = String(row.start_at ?? '').trim();
  return {
    id: String(row.id),
    title: String(row.title),
    courseName: String(row.course_name ?? ''),
    startAt: startAtRaw || undefined,
    dueAt: String(row.due_at),
    location: String(row.location ?? ''),
    priority: (row.priority as TaskItem['priority']) || 'medium',
    status: (row.status as TaskItem['status']) || 'todo',
    notes: String(row.notes ?? ''),
    remindOffsetsMin: safeJsonParse<number[]>(
      String(row.remind_offsets_json),
      [1440, 180, 30]
    ),
    sourceType: (row.source_type as TaskItem['sourceType']) || 'manual',
    sourceSnippet: String(row.source_snippet ?? ''),
    sourceImageUri: String(row.source_image_uri ?? ''),
    notificationIds: safeJsonParse<string[]>(
      String(row.notification_ids_json),
      []
    ),
    calendarEventId: String(row.calendar_event_id ?? ''),
    revisionCount: Number(row.revision_count ?? 0),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    subtasks: safeJsonParse<TaskItem['subtasks']>(
      String(row.subtasks_json ?? '[]'),
      []
    ),
    recurrence:
      row.recurrence === 'daily' || row.recurrence === 'weekly'
        ? row.recurrence
        : 'none',
  };
}

export async function getAllTasks(): Promise<TaskItem[]> {
  const db = await getSqliteDb();
  if (!db) {
    const store = await loadJsonStore();
    return [...store.tasks].sort(
      (a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime()
    );
  }

  const rows = await db.getAllAsync<Record<string, unknown>>(
    'SELECT * FROM tasks ORDER BY due_at ASC;'
  );
  return rows.map(mapRowToTask);
}

export async function upsertTask(task: TaskItem): Promise<void> {
  const db = await getSqliteDb();
  if (!db) {
    const store = await loadJsonStore();
    const exists = store.tasks.some((t) => t.id === task.id);
    const nextTasks = exists
      ? store.tasks.map((t) => (t.id === task.id ? task : t))
      : [...store.tasks, task];
    await persistJsonStore({ ...store, tasks: nextTasks });
    return;
  }

  await db.runAsync(
    `INSERT OR REPLACE INTO tasks (
      id, title, course_name, start_at, due_at, location, priority, status, notes,
      remind_offsets_json, source_type, source_snippet, source_image_uri,
      notification_ids_json, calendar_event_id, revision_count, created_at, updated_at,
      subtasks_json, recurrence
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
    [
      task.id,
      task.title,
      task.courseName,
      task.startAt ?? '',
      task.dueAt,
      task.location,
      task.priority,
      task.status,
      task.notes,
      JSON.stringify(task.remindOffsetsMin),
      task.sourceType,
      task.sourceSnippet,
      task.sourceImageUri,
      JSON.stringify(task.notificationIds),
      task.calendarEventId,
      task.revisionCount,
      task.createdAt,
      task.updatedAt,
      JSON.stringify(task.subtasks ?? []),
      task.recurrence ?? 'none',
    ]
  );
}

export async function saveTaskWithRevision(
  updatedTask: TaskItem,
  revision: TaskRevision
): Promise<void> {
  const db = await getSqliteDb();
  if (!db) {
    const store = await loadJsonStore();
    const exists = store.tasks.some((t) => t.id === updatedTask.id);
    const nextTasks = exists
      ? store.tasks.map((t) => (t.id === updatedTask.id ? updatedTask : t))
      : [...store.tasks, updatedTask];
    await persistJsonStore({
      ...store,
      tasks: nextTasks,
      revisions: [...store.revisions, revision],
    });
    return;
  }

  await db.withTransactionAsync(async () => {
    await upsertTask(updatedTask);
    await db.runAsync(
      `INSERT INTO task_revisions
        (id, task_id, before_snapshot_json, after_snapshot_json, change_reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?);`,
      [
        revision.id,
        revision.taskId,
        JSON.stringify(revision.beforeSnapshot),
        JSON.stringify(revision.afterSnapshot),
        revision.changeReason,
        revision.createdAt,
      ]
    );
  });
}

export async function deleteTaskById(taskId: string): Promise<void> {
  const db = await getSqliteDb();
  if (!db) {
    const store = await loadJsonStore();
    await persistJsonStore({
      ...store,
      tasks: store.tasks.filter((t) => t.id !== taskId),
      revisions: store.revisions.filter((r) => r.taskId !== taskId),
    });
    return;
  }

  await db.runAsync('DELETE FROM tasks WHERE id = ?;', [taskId]);
}

export async function getRevisionsForTask(
  taskId: string
): Promise<TaskRevision[]> {
  const db = await getSqliteDb();
  if (!db) {
    const store = await loadJsonStore();
    return store.revisions
      .filter((r) => r.taskId === taskId)
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
  }

  const rows = await db.getAllAsync<Record<string, unknown>>(
    'SELECT * FROM task_revisions WHERE task_id = ? ORDER BY created_at DESC;',
    [taskId]
  );
  return rows.map((r) => ({
    id: String(r.id),
    taskId: String(r.task_id),
    beforeSnapshot: safeJsonParse(String(r.before_snapshot_json), {
      title: '',
      courseName: '',
      dueAt: '',
      location: '',
      priority: 'medium' as const,
      status: 'todo' as const,
      notes: '',
    }),
    afterSnapshot: safeJsonParse(String(r.after_snapshot_json), {
      title: '',
      courseName: '',
      dueAt: '',
      location: '',
      priority: 'medium' as const,
      status: 'todo' as const,
      notes: '',
    }),
    changeReason: String(r.change_reason ?? ''),
    createdAt: String(r.created_at),
  }));
}

export async function deleteRevisionById(revisionId: string): Promise<void> {
  const db = await getSqliteDb();
  if (!db) {
    const store = await loadJsonStore();
    await persistJsonStore({
      ...store,
      revisions: store.revisions.filter((r) => r.id !== revisionId),
    });
    return;
  }

  await db.runAsync('DELETE FROM task_revisions WHERE id = ?;', [revisionId]);
}

// ==================== Courses Repository ====================

export async function getCoursesBySemester(
  semesterId: string
): Promise<CourseItem[]> {
  const db = await getSqliteDb();
  if (!db) {
    const store = await loadJsonStore();
    return store.courses
      .filter((c) => c.semesterId === semesterId)
      .sort(
        (a, b) => a.dayOfWeek - b.dayOfWeek || a.startPeriod - b.startPeriod
      );
  }

  const rows = await db.getAllAsync<Record<string, unknown>>(
    'SELECT * FROM courses WHERE semester_id = ? ORDER BY day_of_week ASC, start_period ASC;',
    [semesterId]
  );
  return rows.map((r) => ({
    id: String(r.id),
    semesterId: String(r.semester_id),
    name: String(r.name),
    teacher: String(r.teacher ?? ''),
    classroom: String(r.classroom ?? ''),
    dayOfWeek: Number(r.day_of_week),
    startPeriod: Number(r.start_period),
    endPeriod: Number(r.end_period),
    activeWeeks: safeJsonParse<number[]>(String(r.active_weeks_json), []),
    weekLabel: String(r.week_label ?? '1-16周'),
    colorTag: String(r.color_tag ?? '#4F46E5'),
    notes: String(r.notes ?? ''),
    itemType:
      String(r.item_type ?? 'course') === 'event' ? 'event' : 'course',
    customStartTime: String(r.custom_start_time ?? '') || undefined,
    customEndTime: String(r.custom_end_time ?? '') || undefined,
    specificDate: String(r.specific_date ?? '') || undefined,
  }));
}

export async function upsertCourse(course: CourseItem): Promise<void> {
  const db = await getSqliteDb();
  if (!db) {
    const store = await loadJsonStore();
    const exists = store.courses.some((c) => c.id === course.id);
    const nextCourses = exists
      ? store.courses.map((c) => (c.id === course.id ? course : c))
      : [...store.courses, course];
    await persistJsonStore({ ...store, courses: nextCourses });
    return;
  }

  await db.runAsync(
    `INSERT OR REPLACE INTO courses (
      id, semester_id, name, teacher, classroom, day_of_week,
      start_period, end_period, active_weeks_json, week_label, color_tag, notes,
      item_type, custom_start_time, custom_end_time, specific_date
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
    [
      course.id,
      course.semesterId,
      course.name,
      course.teacher,
      course.classroom,
      course.dayOfWeek,
      course.startPeriod,
      course.endPeriod,
      JSON.stringify(course.activeWeeks),
      course.weekLabel,
      course.colorTag,
      course.notes,
      course.itemType ?? 'course',
      course.customStartTime ?? '',
      course.customEndTime ?? '',
      course.specificDate ?? '',
    ]
  );
}

export async function replaceAllCoursesForSemester(
  semesterId: string,
  courses: CourseItem[]
): Promise<void> {
  const db = await getSqliteDb();
  if (!db) {
    const store = await loadJsonStore();
    const otherCourses = store.courses.filter(
      (c) => c.semesterId !== semesterId
    );
    const normalized = courses.map((c) => ({ ...c, semesterId }));
    await persistJsonStore({
      ...store,
      courses: [...otherCourses, ...normalized],
    });
    return;
  }

  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM courses WHERE semester_id = ?;', [
      semesterId,
    ]);
    for (const c of courses) {
      await db.runAsync(
        `INSERT INTO courses (
          id, semester_id, name, teacher, classroom, day_of_week,
          start_period, end_period, active_weeks_json, week_label, color_tag, notes,
          item_type, custom_start_time, custom_end_time, specific_date
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          c.id,
          semesterId,
          c.name,
          c.teacher,
          c.classroom,
          c.dayOfWeek,
          c.startPeriod,
          c.endPeriod,
          JSON.stringify(c.activeWeeks),
          c.weekLabel,
          c.colorTag,
          c.notes,
          c.itemType ?? 'course',
          c.customStartTime ?? '',
          c.customEndTime ?? '',
          c.specificDate ?? '',
        ]
      );
    }
  });
}

export async function deleteCourseById(courseId: string): Promise<void> {
  const db = await getSqliteDb();
  if (!db) {
    const store = await loadJsonStore();
    await persistJsonStore({
      ...store,
      courses: store.courses.filter((c) => c.id !== courseId),
    });
    return;
  }

  await db.runAsync('DELETE FROM courses WHERE id = ?;', [courseId]);
}

// ==================== Alarm Logs Repository ====================

export async function insertAlarmRecord(record: AlarmRecord): Promise<void> {
  const db = await getSqliteDb();
  if (!db) {
    const store = await loadJsonStore();
    const filtered = store.alarms.filter((a) => a.id !== record.id);
    await persistJsonStore({ ...store, alarms: [record, ...filtered] });
    return;
  }

  await db.runAsync(
    `INSERT OR REPLACE INTO alarm_logs
      (id, hour, minute, label, iso_days_json, skip_ui, source_text, dispatched_to_system, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
    [
      record.id,
      record.hour,
      record.minute,
      record.label,
      JSON.stringify(record.isoDaysOfWeek),
      record.skipUi ? 1 : 0,
      record.sourceText,
      record.dispatchedToSystem ? 1 : 0,
      record.createdAt,
    ]
  );
}

export async function getRecentAlarms(limit = 15): Promise<AlarmRecord[]> {
  const db = await getSqliteDb();
  if (!db) {
    const store = await loadJsonStore();
    return [...store.alarms]
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      )
      .slice(0, limit);
  }

  const rows = await db.getAllAsync<Record<string, unknown>>(
    'SELECT * FROM alarm_logs ORDER BY created_at DESC LIMIT ?;',
    [limit]
  );
  return rows.map((r) => ({
    id: String(r.id),
    hour: Number(r.hour),
    minute: Number(r.minute),
    label: String(r.label),
    isoDaysOfWeek: safeJsonParse<number[]>(String(r.iso_days_json), []),
    skipUi: Number(r.skip_ui) === 1,
    sourceText: String(r.source_text ?? ''),
    dispatchedToSystem: Number(r.dispatched_to_system) === 1,
    createdAt: String(r.created_at),
  }));
}

// ==================== Study Resources Repository ====================

export async function getAllStudyResources(): Promise<StudyResource[]> {
  const db = await getSqliteDb();
  if (!db) {
    const store = await loadJsonStore();
    return [...(store.resources ?? [])].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  const rows = await db.getAllAsync<Record<string, unknown>>(
    'SELECT * FROM study_resources ORDER BY created_at DESC;'
  );
  return rows.map((r) => {
    const sem = String(r.semester_label ?? '').trim();
    return {
      id: String(r.id),
      title: String(r.title),
      subject: String(r.subject ?? '未分类'),
      semesterLabel: sem || undefined,
      sourceType:
        (r.source_type as StudyResource['sourceType']) || 'wechat_local',
      uriOrUrl: String(r.uri_or_url),
      mimeType: String(r.mime_type ?? ''),
      tags: safeJsonParse<string[]>(String(r.tags_json), []),
      notes: String(r.notes ?? ''),
      createdAt: String(r.created_at),
    };
  });
}

export async function upsertStudyResource(
  res: StudyResource
): Promise<void> {
  const db = await getSqliteDb();
  if (!db) {
    const store = await loadJsonStore();
    const list = store.resources ?? [];
    const exists = list.some((r) => r.id === res.id);
    const next = exists
      ? list.map((r) => (r.id === res.id ? res : r))
      : [res, ...list];
    await persistJsonStore({ ...store, resources: next });
    return;
  }

  await db.runAsync(
    `INSERT OR REPLACE INTO study_resources
      (id, title, subject, semester_label, source_type, uri_or_url, mime_type, tags_json, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
    [
      res.id,
      res.title,
      res.subject,
      res.semesterLabel ?? '',
      res.sourceType,
      res.uriOrUrl,
      res.mimeType,
      JSON.stringify(res.tags),
      res.notes,
      res.createdAt,
    ]
  );
}

export async function batchUpdateStudyResourceSemester(
  ids: string[],
  semesterLabel: string
): Promise<void> {
  if (ids.length === 0) return;
  const cleanLabel = semesterLabel.trim();
  const db = await getSqliteDb();
  if (!db) {
    const store = await loadJsonStore();
    const idSet = new Set(ids);
    const next = (store.resources ?? []).map((r) =>
      idSet.has(r.id) ? { ...r, semesterLabel: cleanLabel || undefined } : r
    );
    await persistJsonStore({ ...store, resources: next });
    return;
  }

  await db.withTransactionAsync(async () => {
    for (const id of ids) {
      await db.runAsync(
        'UPDATE study_resources SET semester_label = ? WHERE id = ?;',
        [cleanLabel, id]
      );
    }
  });
}

export async function deleteStudyResourceById(id: string): Promise<void> {
  const db = await getSqliteDb();
  if (!db) {
    const store = await loadJsonStore();
    await persistJsonStore({
      ...store,
      resources: (store.resources ?? []).filter((r) => r.id !== id),
    });
    return;
  }

  await db.runAsync('DELETE FROM study_resources WHERE id = ?;', [id]);
}

// ==================== Full JSON Backup & Restore ====================

export async function exportFullBackupPayload(): Promise<FullBackupPayload> {
  const db = await getSqliteDb();
  if (!db) {
    const store = await loadJsonStore();
    return {
      ...store,
      schemaVersion: TARGET_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
    };
  }

  const semester = await getActiveSemester();
  const courses = await getCoursesBySemester(semester.id);
  const tasks = await getAllTasks();
  const alarms = await getRecentAlarms(100);
  const resources = await getAllStudyResources();
  const revRows = await db.getAllAsync<Record<string, unknown>>(
    'SELECT * FROM task_revisions ORDER BY created_at ASC;'
  );
  const revisions: TaskRevision[] = revRows.map((r) => ({
    id: String(r.id),
    taskId: String(r.task_id),
    beforeSnapshot: safeJsonParse(String(r.before_snapshot_json), {
      title: '',
      courseName: '',
      dueAt: '',
      location: '',
      priority: 'medium' as const,
      status: 'todo' as const,
      notes: '',
    }),
    afterSnapshot: safeJsonParse(String(r.after_snapshot_json), {
      title: '',
      courseName: '',
      dueAt: '',
      location: '',
      priority: 'medium' as const,
      status: 'todo' as const,
      notes: '',
    }),
    changeReason: String(r.change_reason ?? ''),
    createdAt: String(r.created_at),
  }));

  return {
    schemaVersion: TARGET_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    semester,
    courses,
    tasks,
    revisions,
    alarms,
    resources,
  };
}

export async function restoreFromBackupPayload(
  payload: FullBackupPayload
): Promise<void> {
  if (!payload || !payload.semester || !Array.isArray(payload.tasks)) {
    throw new Error('备份文件格式不合法，缺少必要字段');
  }

  const cleanedTasks = payload.tasks.map((t) => ({
    ...t,
    notificationIds: [],
    calendarEventId: '',
  }));

  const db = await getSqliteDb();
  if (!db) {
    await persistJsonStore({
      schemaVersion: TARGET_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      semester: payload.semester,
      courses: Array.isArray(payload.courses) ? payload.courses : [],
      tasks: cleanedTasks,
      revisions: Array.isArray(payload.revisions) ? payload.revisions : [],
      alarms: Array.isArray(payload.alarms) ? payload.alarms : [],
      resources: Array.isArray(payload.resources) ? payload.resources : [],
    });
    return;
  }

  await db.withTransactionAsync(async () => {
    await db.execAsync(`
      DELETE FROM task_revisions;
      DELETE FROM tasks;
      DELETE FROM courses;
      DELETE FROM alarm_logs;
      DELETE FROM semester_configs;
    `);
  });

  await saveSemesterConfig(payload.semester);
  if (Array.isArray(payload.courses)) {
    await replaceAllCoursesForSemester(payload.semester.id, payload.courses);
  }
  for (const t of cleanedTasks) {
    await upsertTask(t);
  }
  if (Array.isArray(payload.revisions)) {
    for (const rev of payload.revisions) {
      await db.runAsync(
        `INSERT OR REPLACE INTO task_revisions
          (id, task_id, before_snapshot_json, after_snapshot_json, change_reason, created_at)
         VALUES (?, ?, ?, ?, ?, ?);`,
        [
          rev.id,
          rev.taskId,
          JSON.stringify(rev.beforeSnapshot),
          JSON.stringify(rev.afterSnapshot),
          rev.changeReason,
          rev.createdAt,
        ]
      );
    }
  }
  if (Array.isArray(payload.alarms)) {
    for (const a of payload.alarms) {
      await insertAlarmRecord(a);
    }
  }
  if (Array.isArray(payload.resources)) {
    await db.execAsync('DELETE FROM study_resources;');
    for (const r of payload.resources) {
      await upsertStudyResource(r);
    }
  }
}
