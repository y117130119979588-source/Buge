export type TaskPriority = 'high' | 'medium' | 'low';
export type TaskStatus = 'todo' | 'in_progress' | 'done';
export type InputSourceType = 'manual' | 'image' | 'text' | 'voice' | 'share';

export interface TaskSubtask {
  id: string;
  title: string;
  done: boolean;
}

export type TaskRecurrence = 'none' | 'daily' | 'weekly';

export interface TaskItem {
  id: string;
  title: string;
  courseName: string;
  /** 可选：时间段型任务的开始时间（ISO 8601）；若为空则为单点 DDL */
  startAt?: string;
  dueAt: string; // ISO 8601 string（单点 DDL 为截止时间；时间段任务为结束时间）
  location: string;
  priority: TaskPriority;
  status: TaskStatus;
  notes: string;
  remindOffsetsMin: number[]; // e.g., [1440, 180, 30]
  sourceType: InputSourceType;
  sourceSnippet: string;
  sourceImageUri: string;
  notificationIds: string[];
  calendarEventId: string;
  revisionCount: number;
  createdAt: string;
  updatedAt: string;
  subtasks?: TaskSubtask[];
  recurrence?: TaskRecurrence;
}

export interface TaskSnapshot {
  title: string;
  courseName: string;
  startAt?: string;
  dueAt: string;
  location: string;
  priority: TaskPriority;
  status: TaskStatus;
  notes: string;
}

export interface TaskRevision {
  id: string;
  taskId: string;
  beforeSnapshot: TaskSnapshot;
  afterSnapshot: TaskSnapshot;
  changeReason: string;
  createdAt: string;
}

export type TaskPatch = Partial<TaskSnapshot> & {
  remindOffsetsMin?: number[];
  subtasks?: TaskSubtask[];
  recurrence?: TaskRecurrence;
};

export interface TaskDiffField {
  field: keyof TaskSnapshot;
  label: string;
  beforeValue: string;
  afterValue: string;
}

export interface BellPeriod {
  period: number; // 1..12
  startTime: string; // "HH:mm"
  endTime: string; // "HH:mm"
}

export interface SemesterConfig {
  id: string;
  name: string;
  firstMondayDate: string; // "YYYY-MM-DD"
  totalWeeks: number;
  preClassRemindMin: number;
  syncCoursesToCalendar: boolean;
  syncTasksToCalendar: boolean;
  bellSchedule: BellPeriod[];
}

export type ScheduleItemType = 'course' | 'event';

export interface CourseItem {
  id: string;
  semesterId: string;
  name: string;
  teacher: string;
  classroom: string;
  dayOfWeek: number; // ISO 1=Monday .. 7=Sunday
  startPeriod: number;
  endPeriod: number;
  activeWeeks: number[];
  weekLabel: string;
  colorTag: string;
  notes: string;
  /** 'course' = 常规按节次课程; 'event' = 会议/活动/自定义时段日程 */
  itemType?: ScheduleItemType;
  /** 自定义精确开始时间 "HH:mm"（如 "12:00"），设置后脱离课序号限制 */
  customStartTime?: string;
  /** 自定义精确结束时间 "HH:mm"（如 "13:00"） */
  customEndTime?: string;
  /** 一次性指定日期 "YYYY-MM-DD"（若设置，仅在该天显示，不按周重复） */
  specificDate?: string;
}

export interface ResolvedTodayCourse {
  course: CourseItem;
  startTime: string; // "HH:mm"
  endTime: string; // "HH:mm"
  isActiveThisWeek: boolean;
}

export interface AlarmDraft {
  hour: number; // 0..23
  minute: number; // 0..59
  label: string;
  isoDaysOfWeek: number[]; // empty = one-off alarm; [1..7] = repeating ISO weekdays
  skipUi: boolean;
}

export interface AlarmRecord extends AlarmDraft {
  id: string;
  sourceText: string;
  dispatchedToSystem: boolean;
  createdAt: string;
}

export interface CourseDraft {
  name: string;
  teacher?: string;
  classroom?: string;
  dayOfWeek: number; // 1..7
  startPeriod: number;
  endPeriod: number;
  weekExpr?: string;
  activeWeeks?: number[];
  notes?: string;
  itemType?: ScheduleItemType;
  customStartTime?: string;
  customEndTime?: string;
  specificDate?: string;
}

export type AIAction =
  | {
      type: 'CREATE_TASK';
      task: {
        title: string;
        courseName?: string;
        startAt?: string;
        dueAt: string;
        location?: string;
        priority?: TaskPriority;
        notes?: string;
        subtasks?: string[];
        remindOffsetsMin?: number[];
      };
    }
  | {
      type: 'UPDATE_TASK';
      targetTaskId: string;
      confidence?: number;
      reason: string;
      patch: TaskPatch;
    }
  | {
      type: 'SET_ALARM';
      alarm: AlarmDraft;
    }
  | {
      type: 'PARSE_TIMETABLE';
      courses: CourseDraft[];
    }
  | {
      type: 'PARSE_BELL_SCHEDULE';
      periods: BellPeriod[];
    };

export interface AIActionEnvelope {
  summary: string;
  actions: AIAction[];
}

export type AIProviderPresetId =
  | 'gemini'
  | 'zhipu'
  | 'deepseek'
  | 'dashscope'
  | 'siliconflow'
  | 'doubao'
  | 'custom';

export type ResourceSourceType = 'wechat_local' | 'google_drive' | 'web_link';

export interface StudyResource {
  id: string;
  title: string;
  subject: string;
  /** 归档学期标签，如 "2026秋"、"2027春"、"大二上" */
  semesterLabel?: string;
  sourceType: ResourceSourceType;
  uriOrUrl: string;
  mimeType: string;
  tags: string[];
  notes: string;
  createdAt: string;
}

export interface AIProviderProfile {
  baseUrl: string;
  apiKey: string;
  visionModel: string;
  textModel: string;
}

export interface AIProviderConfig {
  presetId: AIProviderPresetId;
  baseUrl: string;
  apiKey: string;
  visionModel: string;
  textModel: string;
  asrBaseUrl: string;
  asrApiKey: string;
  asrModel: string;
  profiles?: Partial<Record<AIProviderPresetId, AIProviderProfile>>;
}
