export type TaskPriority = 'high' | 'medium' | 'low';
export type TaskStatus = 'todo' | 'in_progress' | 'done';
export type InputSourceType = 'manual' | 'image' | 'text' | 'voice' | 'share';

export interface TaskItem {
  id: string;
  title: string;
  courseName: string;
  dueAt: string; // ISO 8601 string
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
}

export interface TaskSnapshot {
  title: string;
  courseName: string;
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
}

export type AIAction =
  | {
      type: 'CREATE_TASK';
      task: {
        title: string;
        courseName?: string;
        dueAt: string;
        location?: string;
        priority?: TaskPriority;
        notes?: string;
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
