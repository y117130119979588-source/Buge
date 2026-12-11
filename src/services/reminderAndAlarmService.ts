import { Platform, Vibration } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Calendar from 'expo-calendar';
import * as IntentLauncher from 'expo-intent-launcher';
import * as SecureStore from 'expo-secure-store';
import type {
  AlarmDraft,
  CourseItem,
  SemesterConfig,
  TaskItem,
} from '../domain/types.ts';
import {
  getUpcomingClassOccurrences,
  isoWeekdayToAndroidCalendarDay,
} from '../domain/timetableMath.ts';
import {
  DEFAULT_ALERT_PREF,
  getClassChannelId,
  getDdlChannelId,
  getVibrationPattern,
  type AlertMode,
  type AlertPreference,
  type VibrateStrength,
} from '../domain/alertConfig.ts';

export type { AlertMode, AlertPreference, VibrateStrength };
export { getClassChannelId, getDdlChannelId, getVibrationPattern };

const SYSTEM_CALENDAR_NAME = '不鸽 · DDL与课表';
const ALERT_PREF_STORE_KEY = 'buge_alert_preference_v1';

let cachedAlertPref: AlertPreference | null = null;
let handlerConfigured = false;
let foregroundListenerRegistered = false;

export async function loadAlertPreference(): Promise<AlertPreference> {
  if (cachedAlertPref) return cachedAlertPref;
  try {
    const raw = await SecureStore.getItemAsync(ALERT_PREF_STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AlertPreference>;
      cachedAlertPref = {
        alertMode:
          parsed.alertMode === 'vibrate_only' ||
          parsed.alertMode === 'sound_only' ||
          parsed.alertMode === 'sound_and_vibrate'
            ? parsed.alertMode
            : DEFAULT_ALERT_PREF.alertMode,
        vibrateStrength:
          parsed.vibrateStrength === 'standard' ||
          parsed.vibrateStrength === 'strong'
            ? parsed.vibrateStrength
            : DEFAULT_ALERT_PREF.vibrateStrength,
      };
      return cachedAlertPref;
    }
  } catch {}
  cachedAlertPref = { ...DEFAULT_ALERT_PREF };
  return cachedAlertPref;
}

export async function saveAlertPreference(
  next: AlertPreference
): Promise<AlertPreference> {
  cachedAlertPref = next;
  try {
    await SecureStore.setItemAsync(ALERT_PREF_STORE_KEY, JSON.stringify(next));
  } catch {}
  await initializeNotificationChannels(next);
  return next;
}

export function previewVibrationPattern(strength: VibrateStrength): void {
  if (Platform.OS === 'web') return;
  try {
    Vibration.cancel();
    Vibration.vibrate(getVibrationPattern(strength));
  } catch {}
}

export async function initializeNotificationChannels(
  explicitPref?: AlertPreference
): Promise<boolean> {
  try {
    const pref = explicitPref ?? (await loadAlertPreference());
    const enableVibrate = pref.alertMode !== 'sound_only';
    const enableSound = pref.alertMode !== 'vibrate_only';
    const pattern = getVibrationPattern(pref.vibrateStrength);

    if (!handlerConfigured || explicitPref) {
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldPlaySound: enableSound,
          shouldSetBadge: true,
          shouldShowBanner: true,
          shouldShowList: true,
        }),
      });
      handlerConfigured = true;
    }

    if (!foregroundListenerRegistered) {
      Notifications.addNotificationReceivedListener(() => {
        const cur = cachedAlertPref ?? DEFAULT_ALERT_PREF;
        if (cur.alertMode !== 'sound_only') {
          previewVibrationPattern(cur.vibrateStrength);
        }
      });
      foregroundListenerRegistered = true;
    }

    if (Platform.OS === 'android') {
      const ddlChannelId = getDdlChannelId(pref);
      const classChannelId = getClassChannelId(pref);

      await Notifications.setNotificationChannelAsync(ddlChannelId, {
        name:
          pref.alertMode === 'vibrate_only'
            ? 'DDL 仅震动提醒'
            : 'DDL 截止强提醒',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: enableVibrate ? pattern : undefined,
        lightColor: '#4F46E5',
        enableVibrate,
        sound: enableSound ? 'default' : null,
      });

      await Notifications.setNotificationChannelAsync(classChannelId, {
        name:
          pref.alertMode === 'vibrate_only'
            ? '课前仅震动提醒'
            : '课前教室提醒',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: enableVibrate ? pattern : undefined,
        lightColor: '#0D9488',
        enableVibrate,
        sound: enableSound ? 'default' : null,
      });
    }

    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted) {
      const req = await Notifications.requestPermissionsAsync();
      return req.granted;
    }
    return true;
  } catch {
    return false;
  }
}

export async function sendTestVibrationNotification(): Promise<boolean> {
  const pref = await loadAlertPreference();
  if (pref.alertMode !== 'sound_only') {
    previewVibrationPattern(pref.vibrateStrength);
  }
  const granted = await initializeNotificationChannels(pref);
  if (!granted || Platform.OS === 'web') return false;
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: '📳 「不鸽」震动提醒测试',
        body:
          pref.alertMode === 'vibrate_only'
            ? '当前为「图书馆仅强震动」模式，无声音打扰！'
            : pref.alertMode === 'sound_only'
            ? '当前为「仅响铃」模式'
            : '响铃 + 强震动通道工作正常！',
        sound: pref.alertMode !== 'vibrate_only',
        data: { kind: 'vibration_test' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 3,
        channelId: getDdlChannelId(pref),
      },
    });
    return true;
  } catch {
    return false;
  }
}

export async function openAppNotificationSettings(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await IntentLauncher.startActivityAsync(
      IntentLauncher.ActivityAction.APP_NOTIFICATION_SETTINGS,
      {
        extra: {
          'android.provider.extra.APP_PACKAGE': 'com.campus.ddlassistant',
        },
      }
    );
  } catch {
    try {
      await IntentLauncher.startActivityAsync(
        IntentLauncher.ActivityAction.APPLICATION_DETAILS_SETTINGS
      );
    } catch {}
  }
}

export interface AlarmDispatchResult {
  dispatchedToSystem: boolean;
  message: string;
}

/**
 * Invokes Android's native system Clock via android.intent.action.SET_ALARM.
 * In the standalone APK (with com.android.alarm.permission.SET_ALARM), EXTRA_SKIP_UI=true
 * writes the alarm silently into the system Clock app so it rings even if this app is killed.
 */
export async function dispatchSystemClockAlarm(
  alarm: AlarmDraft
): Promise<AlarmDispatchResult> {
  const timeStr = `${String(alarm.hour).padStart(2, '0')}:${String(
    alarm.minute
  ).padStart(2, '0')}`;

  if (Platform.OS === 'android') {
    const androidDays = alarm.isoDaysOfWeek.map(isoWeekdayToAndroidCalendarDay);
    const baseExtras: Record<string, unknown> = {
      'android.intent.extra.alarm.HOUR': alarm.hour,
      'android.intent.extra.alarm.MINUTES': alarm.minute,
      'android.intent.extra.alarm.MESSAGE': alarm.label,
      'android.intent.extra.alarm.VIBRATE': true,
    };
    if (androidDays.length > 0) {
      baseExtras['android.intent.extra.alarm.DAYS'] = androidDays;
    }

    try {
      await IntentLauncher.startActivityAsync('android.intent.action.SET_ALARM', {
        extra: {
          ...baseExtras,
          'android.intent.extra.alarm.SKIP_UI': alarm.skipUi,
        },
      });
      return {
        dispatchedToSystem: true,
        message: `已写入手机系统闹钟：${timeStr}「${alarm.label}」`,
      };
    } catch {
      // Fallback 1: Try opening system clock pre-filled without SKIP_UI
      try {
        await IntentLauncher.startActivityAsync(
          'android.intent.action.SET_ALARM',
          {
            extra: {
              ...baseExtras,
              'android.intent.extra.alarm.SKIP_UI': false,
            },
          }
        );
        return {
          dispatchedToSystem: true,
          message: `已唤起系统时钟预设 ${timeStr}「${alarm.label}」`,
        };
      } catch {
        // Fallback 2: Running inside Expo Go sandbox without SET_ALARM manifest permission
        await scheduleFallbackAlarmNotification(alarm);
        return {
          dispatchedToSystem: false,
          message: `当前预览壳未授予 SET_ALARM 权限，已设本地高优提醒（${timeStr}）；安装正式 APK 后即可静默写入系统真闹钟`,
        };
      }
    }
  }

  await scheduleFallbackAlarmNotification(alarm);
  return {
    dispatchedToSystem: false,
    message: `已设定 ${timeStr}「${alarm.label}」定时响铃提醒`,
  };
}

async function scheduleFallbackAlarmNotification(alarm: AlarmDraft): Promise<void> {
  try {
    const pref = await loadAlertPreference();
    await initializeNotificationChannels(pref);
    const now = new Date();
    const target = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      alarm.hour,
      alarm.minute,
      0
    );
    if (target.getTime() <= now.getTime()) {
      target.setDate(target.getDate() + 1);
    }
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `⏰ 闹钟：${alarm.label}`,
        body: `设定时间 ${String(alarm.hour).padStart(2, '0')}:${String(
          alarm.minute
        ).padStart(2, '0')} 已到`,
        sound: pref.alertMode !== 'vibrate_only',
        data: { kind: 'fallback_alarm' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: target,
        channelId: getDdlChannelId(pref),
      },
    });
  } catch {
    // Ignore notification errors in unsupported web preview
  }
}

async function ensureCampusSystemCalendar(): Promise<Calendar.ExpoCalendar | null> {
  if (Platform.OS === 'web') return null;
  try {
    const perm = await Calendar.requestCalendarPermissions();
    if (!perm.granted) return null;

    const calendars = await Calendar.getCalendars(Calendar.EntityTypes.EVENT);
    const existing = calendars.find((c) => c.title === SYSTEM_CALENDAR_NAME);
    if (existing) return existing;

    if (Platform.OS === 'android') {
      const created = await Calendar.createCalendar({
        title: SYSTEM_CALENDAR_NAME,
        color: '#4F46E5',
        entityType: Calendar.EntityTypes.EVENT,
        name: 'campus_ddl_local',
        ownerAccount: 'campus_ddl_local',
        accessLevel: Calendar.CalendarAccessLevel.OWNER,
        source: {
          isLocalAccount: true,
          name: SYSTEM_CALENDAR_NAME,
          type: Calendar.CalendarType.LOCAL,
        },
      });
      return created;
    }

    const defaultCal = calendars.find((c) => c.allowsModifications) ?? calendars[0];
    return defaultCal ?? null;
  } catch {
    return null;
  }
}

async function safeDeleteCalendarEvent(eventId: string): Promise<void> {
  if (!eventId) return;
  try {
    const ev = await Calendar.ExpoCalendarEvent.get(eventId);
    await ev.delete();
  } catch {
    // Ignore if user manually deleted event in system calendar
  }
}

export async function cancelTaskRemindersAndCalendar(
  task: TaskItem
): Promise<void> {
  for (const notifId of task.notificationIds) {
    try {
      await Notifications.cancelScheduledNotificationAsync(notifId);
    } catch {
      // Ignore already fired notifications
    }
  }
  if (task.calendarEventId) {
    await safeDeleteCalendarEvent(task.calendarEventId);
  }
}

function formatOffsetLabel(offsetMin: number): string {
  if (offsetMin <= 0) return '现在已到截止时间';
  if (offsetMin < 60) return `还有 ${offsetMin} 分钟截止`;
  if (offsetMin % 1440 === 0) return `还有 ${offsetMin / 1440} 天截止`;
  if (offsetMin % 60 === 0) return `还有 ${offsetMin / 60} 小时截止`;
  return `还有 ${(offsetMin / 60).toFixed(1)} 小时截止`;
}

/**
 * Schedules multi-stage local notifications AND syncs to Android System Calendar
 * so domestic ROM battery killers can never silence an upcoming DDL.
 */
export async function syncTaskRemindersAndCalendar(
  task: TaskItem,
  enableCalendarSync: boolean
): Promise<{ notificationIds: string[]; calendarEventId: string }> {
  // 1. Cancel previous local notifications
  for (const oldId of task.notificationIds) {
    try {
      await Notifications.cancelScheduledNotificationAsync(oldId);
    } catch {}
  }

  // If completed, also clean up system calendar reminder
  if (task.status === 'done') {
    if (task.calendarEventId) {
      await safeDeleteCalendarEvent(task.calendarEventId);
    }
    return { notificationIds: [], calendarEventId: '' };
  }

  const dueDate = new Date(task.dueAt);
  if (Number.isNaN(dueDate.getTime())) {
    return { notificationIds: [], calendarEventId: task.calendarEventId };
  }

  const parsedStart = task.startAt ? new Date(task.startAt) : null;
  const hasValidRange =
    parsedStart !== null &&
    !Number.isNaN(parsedStart.getTime()) &&
    parsedStart.getTime() < dueDate.getTime();

  const now = new Date();
  const newNotificationIds: string[] = [];

  // 2. Schedule multi-stage local notifications
  try {
    const pref = await loadAlertPreference();
    const granted = await initializeNotificationChannels(pref);
    const enableSound = pref.alertMode !== 'vibrate_only';
    const ddlChannelId = getDdlChannelId(pref);
    if (granted) {
      if (hasValidRange && parsedStart) {
        const startTrigger = new Date(parsedStart.getTime() - 15 * 60 * 1000);
        if (startTrigger.getTime() > now.getTime() + 5000) {
          const startNotifId = await Notifications.scheduleNotificationAsync({
            content: {
              title: `⏱️ 时段即将开始：${task.title}`,
              body: `还有 15 分钟开始${
                task.courseName ? ` · ${task.courseName}` : ''
              }${task.location ? ` @ ${task.location}` : ''}`,
              sound: enableSound,
              data: { kind: 'ddl_reminder', taskId: task.id },
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: startTrigger,
              channelId: ddlChannelId,
            },
          });
          newNotificationIds.push(startNotifId);
        }
      }

      const offsets = Array.from(new Set([...task.remindOffsetsMin, 0])).sort(
        (a, b) => b - a
      );
      for (const offsetMin of offsets) {
        const triggerTime = new Date(dueDate.getTime() - offsetMin * 60 * 1000);
        if (triggerTime.getTime() > now.getTime() + 5000) {
          const id = await Notifications.scheduleNotificationAsync({
            content: {
              title: `📌 DDL 提醒：${task.title}`,
              body: `${formatOffsetLabel(offsetMin)}${
                task.courseName ? ` · ${task.courseName}` : ''
              }${task.location ? ` @ ${task.location}` : ''}`,
              sound: enableSound,
              data: { kind: 'ddl_reminder', taskId: task.id },
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: triggerTime,
              channelId: ddlChannelId,
            },
          });
          newNotificationIds.push(id);
        }
      }
    }
  } catch {}

  // 3. Sync to Android System Calendar (Dual-Insurance Anti-Kill)
  let calendarEventId = task.calendarEventId;
  if (enableCalendarSync) {
    try {
      const cal = await ensureCampusSystemCalendar();
      if (cal) {
        const startDate =
          hasValidRange && parsedStart
            ? parsedStart
            : new Date(dueDate.getTime() - 45 * 60 * 1000);
        const eventDetails: Partial<Calendar.ModifiableEventProperties> = {
          title: `[DDL] ${task.title}${task.courseName ? ` (${task.courseName})` : ''}`,
          startDate,
          endDate: dueDate,
          location: task.location || null,
          notes: task.notes || '由「不鸽」自动同步',
          alarms: [{ relativeOffset: -30 }, { relativeOffset: -180 }],
        };

        if (calendarEventId) {
          try {
            const existingEv = await Calendar.ExpoCalendarEvent.get(calendarEventId);
            await existingEv.update(eventDetails);
          } catch {
            const createdEv = await cal.createEvent(eventDetails);
            calendarEventId = createdEv.id;
          }
        } else {
          const createdEv = await cal.createEvent(eventDetails);
          calendarEventId = createdEv.id;
        }
      }
    } catch {}
  } else if (calendarEventId) {
    await safeDeleteCalendarEvent(calendarEventId);
    calendarEventId = '';
  }

  return { notificationIds: newNotificationIds, calendarEventId };
}

/**
 * Schedules a rolling 7-day window of pre-class notifications (e.g., 20 min before class)
 * showing exact course name, classroom, and bell time.
 */
export async function rescheduleRollingCourseNotifications(
  courses: CourseItem[],
  semester: SemesterConfig
): Promise<number> {
  if (Platform.OS === 'web') return 0;
  try {
    const pref = await loadAlertPreference();
    const granted = await initializeNotificationChannels(pref);
    if (!granted) return 0;
    const enableSound = pref.alertMode !== 'vibrate_only';
    const classChannelId = getClassChannelId(pref);

    // Cancel previously scheduled course_reminder notifications only
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const item of scheduled) {
      if (item.content.data?.kind === 'course_reminder') {
        await Notifications.cancelScheduledNotificationAsync(item.identifier);
      }
    }

    if (courses.length === 0 || semester.preClassRemindMin <= 0) {
      return 0;
    }

    const now = new Date();
    const upcoming = getUpcomingClassOccurrences(courses, semester, now, 7);
    let count = 0;

    for (const occ of upcoming.slice(0, 36)) {
      if (occ.remindAt.getTime() <= now.getTime() + 5000) continue;
      const hh = String(occ.classStartAt.getHours()).padStart(2, '0');
      const mm = String(occ.classStartAt.getMinutes()).padStart(2, '0');

      await Notifications.scheduleNotificationAsync({
        content: {
          title: `🎒 ${semester.preClassRemindMin}分钟后上课：${occ.course.name}`,
          body: `地点：${occ.course.classroom || '未填教室'} · ${hh}:${mm} 开始（第${
            occ.course.startPeriod
          }-${occ.course.endPeriod}节）`,
          sound: enableSound,
          data: { kind: 'course_reminder', courseId: occ.course.id },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: occ.remindAt,
          channelId: classChannelId,
        },
      });
      count += 1;
    }
    return count;
  } catch {
    return 0;
  }
}

export async function openBatteryWhitelistSettings(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await IntentLauncher.startActivityAsync(
      IntentLauncher.ActivityAction.IGNORE_BATTERY_OPTIMIZATION_SETTINGS
    );
  } catch {
    try {
      await IntentLauncher.startActivityAsync(
        IntentLauncher.ActivityAction.APPLICATION_DETAILS_SETTINGS
      );
    } catch {}
  }
}
