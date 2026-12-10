import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { type ThemePalette } from '../theme/palette.ts';
import { useTheme } from '../theme/ThemeContext.tsx';
import { useAppStore } from '../store/AppContext.tsx';
import type { CourseItem, StudyResource, TaskItem } from '../domain/types.ts';
import { ResourceViewerModal } from '../components/ResourceViewerModal.tsx';
import { TaskDetailModal } from '../components/TaskDetailModal.tsx';
import { CampusMapModal } from '../components/CampusMapModal.tsx';
import {
  calculateFirstMondayFromCurrentWeek,
  formatActiveWeeks,
  getBreakBandForMinute,
  getCurrentAcademicWeek,
  getDateForWeekAndDay,
  getIsoWeekday,
  getPeriodTopY,
  hasCustomTime,
  isCourseActiveInWeek,
  mapMinutesToPeriodGridY,
  normalizeHHMM,
  parseWeekExpression,
  pickCourseColor,
  resolveCourseTimeRange,
} from '../domain/timetableMath.ts';
import { prepareImagesForAI } from '../services/imagePrepareService.ts';

const DAY_HEADERS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const ROW_HEIGHT = 64;
const BREAK_ROW_HEIGHT = 48;
const TIMELINE_START_HOUR = 7;
const TIMELINE_END_HOUR = 23;
const TIMELINE_HOUR_HEIGHT = 54;
const TIMELINE_HOURS = Array.from(
  { length: TIMELINE_END_HOUR - TIMELINE_START_HOUR + 1 },
  (_, i) => TIMELINE_START_HOUR + i
);
const QUICK_TIME_PRESETS: Array<{ label: string; start: string; end: string }> = [
  { label: '午间 12:00-13:00', start: '12:00', end: '13:00' },
  { label: '傍晚 17:10-18:00', start: '17:10', end: '18:00' },
  { label: '晚间 20:30-22:00', start: '20:30', end: '22:00' },
];

export function TimetableScreen() {
  const { theme: THEME } = useTheme();
  const styles = useMemo(() => createStyles(THEME), [THEME]);
  const {
    courses,
    tasks,
    resources,
    semester,
    submitToAI,
    runOfflineDemo,
    saveSingleCourse,
    removeCourse,
    toggleTaskStatus,
    addStudyResource,
    updateSemester,
    setActiveTab,
    showToast,
  } = useAppStore();

  const actualCurrentWeek = useMemo(() => {
    if (!semester) return 1;
    return Math.max(1, getCurrentAcademicWeek(new Date(), semester.firstMondayDate));
  }, [semester]);

  const [viewingWeek, setViewingWeek] = useState(actualCurrentWeek);
  const [viewMode, setViewMode] = useState<'period' | 'timeline'>('period');
  const [showWeekend, setShowWeekend] = useState(true);
  const visibleDays = useMemo(
    () => (showWeekend ? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5]),
    [showWeekend]
  );
  const [weekCalibrateOpen, setWeekCalibrateOpen] = useState(false);
  const [calibrateWeekDraft, setCalibrateWeekDraft] = useState(actualCurrentWeek);
  const [editingCourse, setEditingCourse] = useState<CourseItem | null>(null);
  const [linkedViewingResource, setLinkedViewingResource] =
    useState<StudyResource | null>(null);
  const [selectedDdlTask, setSelectedDdlTask] = useState<TaskItem | null>(null);
  const [campusMapOpen, setCampusMapOpen] = useState(false);
  const [campusMapQuery, setCampusMapQuery] = useState('');
  const [editTimeMode, setEditTimeMode] = useState<'period' | 'custom'>('period');
  const [customStartInput, setCustomStartInput] = useState('12:00');
  const [customEndInput, setCustomEndInput] = useState('13:00');
  const [isOneOffEvent, setIsOneOffEvent] = useState(false);
  const [weekExprInput, setWeekExprInput] = useState('1-16周');

  useEffect(() => {
    setViewingWeek(actualCurrentWeek);
  }, [actualCurrentWeek]);

  const todayIsoDay = getIsoWeekday(new Date());

  const handleUploadTimetablePhoto = async (fromCamera: boolean) => {
    const perm = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      showToast('需要相册或相机权限才能识别课表图片');
      return;
    }

    const res = fromCamera
      ? await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          quality: 0.92,
          base64: false,
        })
      : await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsMultipleSelection: true,
          selectionLimit: 5,
          quality: 0.92,
          base64: false,
        });

    if (!res.canceled && res.assets && res.assets.length > 0) {
      try {
        // Never horizontally slice timetable screenshots so 3-period blocks and column headers stay intact
        const prepared = await prepareImagesForAI(res.assets, {
          disableSlicing: true,
          maxWidth: 1800,
          quality: 0.92,
        });
        await submitToAI({
          imageUri: prepared.previewUri,
          imagesBase64: prepared.imagesBase64,
          sourceType: 'image',
          hint: 'timetable',
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : '课表解析失败';
        if (msg === 'MISSING_API_KEY') {
          showToast('请先在设置中填写多模态模型 API Key，或点击下方体验样板课表');
          setActiveTab('settings');
        } else {
          showToast(msg);
        }
      }
    }
  };

  const openNewCourseEditor = (
    dayOfWeek = todayIsoDay,
    startPeriod = 1,
    customPreset?: { start: string; end: string; oneOff?: boolean }
  ) => {
    if (!semester) return;
    const isCustom = Boolean(customPreset);
    const specificDate =
      isCustom && customPreset?.oneOff
        ? getDateForWeekAndDay(semester.firstMondayDate, viewingWeek, dayOfWeek)
        : undefined;
    const blank: CourseItem = {
      id: `${isCustom ? 'event' : 'course'}_${Date.now()}`,
      semesterId: semester.id,
      name: '',
      teacher: '',
      classroom: '',
      dayOfWeek,
      startPeriod,
      endPeriod: Math.min(12, startPeriod + 1),
      activeWeeks: isCustom
        ? [viewingWeek]
        : Array.from({ length: 16 }, (_, i) => i + 1),
      weekLabel: isCustom ? `第${viewingWeek}周` : '1-16周',
      colorTag: isCustom ? '#EA580C' : '#4F46E5',
      notes: '',
      itemType: isCustom ? 'event' : 'course',
      customStartTime: customPreset?.start,
      customEndTime: customPreset?.end,
      specificDate,
    };
    setEditTimeMode(isCustom ? 'custom' : 'period');
    setCustomStartInput(customPreset?.start ?? '12:00');
    setCustomEndInput(customPreset?.end ?? '13:00');
    setIsOneOffEvent(Boolean(customPreset?.oneOff));
    setWeekExprInput(isCustom ? `第${viewingWeek}周` : '1-16周');
    setEditingCourse(blank);
  };

  const openExistingCourseEditor = (course: CourseItem) => {
    const isCustom = hasCustomTime(course);
    setEditTimeMode(isCustom ? 'custom' : 'period');
    setCustomStartInput(course.customStartTime || '12:00');
    setCustomEndInput(course.customEndTime || '13:00');
    setIsOneOffEvent(Boolean(course.specificDate));
    setWeekExprInput(course.weekLabel || formatActiveWeeks(course.activeWeeks));
    setEditingCourse({ ...course });
  };

  const handleSaveCourseModal = async () => {
    if (!editingCourse || !editingCourse.name.trim()) {
      showToast(editTimeMode === 'custom' ? '请填写日程/会议名称' : '请填写课程名称');
      return;
    }

    let nextCustomStart: string | undefined;
    let nextCustomEnd: string | undefined;
    if (editTimeMode === 'custom') {
      const s = normalizeHHMM(customStartInput);
      const e = normalizeHHMM(customEndInput);
      if (!s || !e) {
        showToast('请按 HH:mm 格式填写起止时间，例如 12:00 和 13:00');
        return;
      }
      nextCustomStart = s;
      nextCustomEnd = e;
    }

    const parsedWeeks = parseWeekExpression(
      weekExprInput,
      semester?.totalWeeks ?? 20
    );
    const nextSpecificDate =
      editTimeMode === 'custom' && isOneOffEvent && semester
        ? getDateForWeekAndDay(
            semester.firstMondayDate,
            viewingWeek,
            editingCourse.dayOfWeek
          )
        : undefined;

    await saveSingleCourse({
      ...editingCourse,
      name: editingCourse.name.trim(),
      itemType: editTimeMode === 'custom' ? 'event' : 'course',
      customStartTime: nextCustomStart,
      customEndTime: nextCustomEnd,
      specificDate: nextSpecificDate,
      activeWeeks: nextSpecificDate ? [viewingWeek] : parsedWeeks,
      weekLabel: nextSpecificDate
        ? `仅 ${nextSpecificDate.slice(5)}`
        : weekExprInput.trim() || formatActiveWeeks(parsedWeeks),
      colorTag: editingCourse.name
        ? pickCourseColor(editingCourse.name.trim())
        : editingCourse.colorTag,
    });
    setEditingCourse(null);
  };

  const periods = semester?.bellSchedule ?? [];

  const customEventsThisWeek = useMemo(() => {
    if (!semester) return [];
    return courses
      .filter((c) => hasCustomTime(c) && isCourseActiveInWeek(c, viewingWeek, semester))
      .sort(
        (a, b) =>
          a.dayOfWeek - b.dayOfWeek ||
          resolveCourseTimeRange(a, periods).startMin -
            resolveCourseTimeRange(b, periods).startMin
      );
  }, [courses, periods, semester, viewingWeek]);

  const ddlTasksThisWeek = useMemo(() => {
    if (!semester) return [];
    return tasks
      .filter((t) => {
        if (t.status === 'done') return false;
        const d = new Date(t.dueAt);
        if (Number.isNaN(d.getTime())) return false;
        if (t.recurrence === 'weekly') return true;
        const dueWeek = getCurrentAcademicWeek(d, semester.firstMondayDate);
        if (dueWeek === viewingWeek) return true;
        if (t.startAt) {
          const s = new Date(t.startAt);
          if (!Number.isNaN(s.getTime())) {
            const startWeek = getCurrentAcademicWeek(s, semester.firstMondayDate);
            return startWeek <= viewingWeek && viewingWeek <= dueWeek;
          }
        }
        return false;
      })
      .map((t) => {
        const d = new Date(t.dueAt);
        const s = t.startAt ? new Date(t.startAt) : null;
        const hasValidStart =
          s !== null && !Number.isNaN(s.getTime()) && s.getTime() < d.getTime();
        const sameDayRange =
          hasValidStart &&
          s !== null &&
          s.getFullYear() === d.getFullYear() &&
          s.getMonth() === d.getMonth() &&
          s.getDate() === d.getDate();

        const hh = String(d.getHours()).padStart(2, '0');
        const mm = String(d.getMinutes()).padStart(2, '0');
        const sHH = s ? String(s.getHours()).padStart(2, '0') : '';
        const sMM = s ? String(s.getMinutes()).padStart(2, '0') : '';
        const dueMin = d.getHours() * 60 + d.getMinutes();
        const startMin =
          sameDayRange && s ? s.getHours() * 60 + s.getMinutes() : null;

        return {
          task: t,
          isoDay: getIsoWeekday(d),
          dueTime: sameDayRange ? `${sHH}:${sMM}-${hh}:${mm}` : `${hh}:${mm}`,
          dueMin,
          startMin,
          isSameDayRange: sameDayRange,
        };
      })
      .sort((a, b) => a.isoDay - b.isoDay || (a.startMin ?? a.dueMin) - (b.startMin ?? b.dueMin));
  }, [semester, tasks, viewingWeek]);

  const nowDate = new Date();
  const nowMinutes = nowDate.getHours() * 60 + nowDate.getMinutes();

  const matchesCourseKeyword = (text: string, courseName: string) => {
    const clean = courseName.replace(/[（(].*?[）)]/g, '').trim().toLowerCase();
    if (!clean || clean.length < 2) return false;
    const t = text.toLowerCase();
    return t.includes(clean) || t.includes(clean.slice(0, Math.min(3, clean.length)));
  };

  const linkedTasksForEditing = useMemo(() => {
    if (!editingCourse || !editingCourse.name.trim()) return [];
    return tasks.filter(
      (t) =>
        t.status !== 'done' &&
        (matchesCourseKeyword(t.courseName, editingCourse.name) ||
          matchesCourseKeyword(t.title, editingCourse.name))
    );
  }, [editingCourse, tasks]);

  const linkedResourcesForEditing = useMemo(() => {
    if (!editingCourse || !editingCourse.name.trim()) return [];
    return resources.filter(
      (r) =>
        matchesCourseKeyword(r.subject, editingCourse.name) ||
        matchesCourseKeyword(r.title, editingCourse.name)
    );
  }, [editingCourse, resources]);

  const handleQuickCaptureCoursePhoto = async () => {
    if (!editingCourse || !editingCourse.name.trim()) {
      showToast('请先填写课程名称');
      return;
    }
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        showToast('需要相机权限才能拍摄本课板书');
        return;
      }
      const res = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.9,
      });
      if (res.canceled || !res.assets || res.assets.length === 0) return;
      const asset = res.assets[0];
      const vaultDir = new Directory(Paths.document, 'study_vault');
      if (!vaultDir.exists) {
        vaultDir.create({ intermediates: true, idempotent: true });
      }
      const dateStr = new Date().toISOString().slice(0, 10);
      const rawTitle = `${editingCourse.name}_板书_${dateStr}.jpg`;
      const safeName = `${Date.now()}_${rawTitle.replace(/[^\w.\-\u4e00-\u9fa5]/g, '_')}`;
      let finalUri = asset.uri;
      try {
        const src = new File(asset.uri);
        const dest = new File(vaultDir, safeName);
        await src.copy(dest);
        finalUri = dest.uri;
      } catch {}

      await addStudyResource({
        title: rawTitle,
        subject: editingCourse.name.trim(),
        sourceType: 'wechat_local',
        uriOrUrl: finalUri,
        mimeType: 'image/jpeg',
        tags: ['课堂板书', '课表直拍'],
        notes: `在《${editingCourse.name}》课表页快捷拍摄归档`,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : '拍照归档失败');
    }
  };
  const nowIndicatorTop =
    ((nowMinutes - TIMELINE_START_HOUR * 60) / 60) * TIMELINE_HOUR_HEIGHT;
  const showNowLine =
    viewingWeek === actualCurrentWeek &&
    nowMinutes >= TIMELINE_START_HOUR * 60 &&
    nowMinutes <= (TIMELINE_END_HOUR + 1) * 60;

  return (
    <View style={styles.container}>
      {/* Top Bar & Week Switcher */}
      <View style={styles.header}>
        <View style={styles.weekSwitcher}>
          <Pressable
            style={styles.weekArrow}
            onPress={() => setViewingWeek((w) => Math.max(1, w - 1))}
          >
            <Ionicons name="chevron-back" size={18} color={THEME.textPrimary} />
          </Pressable>
          <Pressable
            onPress={() => {
              if (viewingWeek !== actualCurrentWeek) {
                setViewingWeek(actualCurrentWeek);
              } else {
                setCalibrateWeekDraft(actualCurrentWeek);
                setWeekCalibrateOpen(true);
              }
            }}
          >
            <Text style={styles.weekTitle}>
              第 {viewingWeek} 周
              {viewingWeek === actualCurrentWeek ? ' (校准)' : ' (回本周)'}
            </Text>
          </Pressable>
          <Pressable
            style={styles.weekArrow}
            onPress={() =>
              setViewingWeek((w) =>
                Math.min(semester?.totalWeeks ?? 20, w + 1)
              )
            }
          >
            <Ionicons
              name="chevron-forward"
              size={18}
              color={THEME.textPrimary}
            />
          </Pressable>
        </View>

        <View style={styles.topActions}>
          <Pressable
            style={styles.photoImportBtn}
            onPress={() => handleUploadTimetablePhoto(false)}
          >
            <Ionicons name="camera" size={15} color="#FFFFFF" />
            <Text style={styles.photoImportText}>传照片转课表</Text>
          </Pressable>
          <Pressable
            style={styles.addManualBtn}
            onPress={() => openNewCourseEditor(1, 1)}
          >
            <Ionicons name="add" size={18} color={THEME.primary} />
          </Pressable>
        </View>
      </View>

      {courses.length === 0 ? (
        <View style={styles.emptyBanner}>
          <Text style={styles.emptyBannerTitle}>
            📷 拍一张教务课表截图，自动生成全学期课表
          </Text>
          <Text style={styles.emptyBannerSub}>
            支持单双周、分段周自动判断，并按照学校每节课时间在课前{' '}
            {semester?.preClassRemindMin ?? 20} 分钟提醒你教室位置。
          </Text>
          <View style={styles.emptyActionRow}>
            <Pressable
              style={styles.primaryBtn}
              onPress={() => handleUploadTimetablePhoto(false)}
            >
              <Text style={styles.primaryBtnText}>相册选课表截图</Text>
            </Pressable>
            <Pressable
              style={styles.secondaryBtn}
              onPress={() => runOfflineDemo('timetable')}
            >
              <Text style={styles.secondaryBtnText}>🚀 体验样板课表预览</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* View Mode Switcher + Quick Custom Event Button */}
      <View style={styles.modeBar}>
        <View style={styles.modeSegmentWrap}>
          <Pressable
            style={[
              styles.modeSegmentBtn,
              viewMode === 'period' && styles.modeSegmentBtnActive,
            ]}
            onPress={() => setViewMode('period')}
          >
            <Ionicons
              name="grid-outline"
              size={13}
              color={viewMode === 'period' ? '#FFFFFF' : THEME.textSecondary}
            />
            <Text
              style={[
                styles.modeSegmentText,
                viewMode === 'period' && styles.modeSegmentTextActive,
              ]}
            >
              节次视图
            </Text>
          </Pressable>
          <Pressable
            style={[
              styles.modeSegmentBtn,
              viewMode === 'timeline' && styles.modeSegmentBtnActive,
            ]}
            onPress={() => setViewMode('timeline')}
          >
            <Ionicons
              name="time-outline"
              size={13}
              color={viewMode === 'timeline' ? '#FFFFFF' : THEME.textSecondary}
            />
            <Text
              style={[
                styles.modeSegmentText,
                viewMode === 'timeline' && styles.modeSegmentTextActive,
              ]}
            >
              时间轴视图
            </Text>
          </Pressable>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
          style={{ flexShrink: 1 }}
        >
          <Pressable
            style={[
              styles.quickEventBtn,
              !showWeekend && { backgroundColor: THEME.primarySoft, borderColor: THEME.primary },
            ]}
            onPress={() => setShowWeekend((v) => !v)}
          >
            <Ionicons name="resize-outline" size={13} color={THEME.primary} />
            <Text style={styles.quickEventBtnText}>
              {showWeekend ? '5天宽屏' : '显示周末'}
            </Text>
          </Pressable>
          <Pressable
            style={styles.quickEventBtn}
            onPress={() => {
              setCampusMapQuery('');
              setCampusMapOpen(true);
            }}
          >
            <Ionicons name="map-outline" size={14} color={THEME.primary} />
            <Text style={styles.quickEventBtnText}>宁大地图</Text>
          </Pressable>
          <Pressable
            style={styles.quickEventBtn}
            onPress={() =>
              openNewCourseEditor(todayIsoDay, 4, {
                start: '12:00',
                end: '13:00',
                oneOff: true,
              })
            }
          >
            <Ionicons name="add-circle-outline" size={14} color={THEME.primary} />
            <Text style={styles.quickEventBtnText}>加会议</Text>
          </Pressable>
        </ScrollView>
      </View>

      {/* Custom-Time Events & Weekly DDL Strip when in Period View */}
      {viewMode === 'period' &&
      (customEventsThisWeek.length > 0 || ddlTasksThisWeek.length > 0) ? (
        <View style={styles.customStripWrap}>
          <View style={styles.customStripHeader}>
            <Text style={styles.customStripTitle}>
              本周自由时段 & 待办 DDL（
              {customEventsThisWeek.length + ddlTasksThisWeek.length}）
            </Text>
            <Pressable onPress={() => setViewMode('timeline')}>
              <Text style={styles.customStripLink}>切时间轴查看 →</Text>
            </Pressable>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8 }}
          >
            {ddlTasksThisWeek.map((item) => (
              <Pressable
                key={`ddl_${item.task.id}`}
                style={[
                  styles.customEventChip,
                  {
                    borderLeftColor: THEME.danger,
                    backgroundColor: THEME.dangerSoft,
                  },
                ]}
                onPress={() => setSelectedDdlTask(item.task)}
              >
                <Text
                  style={[styles.customEventChipTime, { color: THEME.danger }]}
                >
                  {item.isSameDayRange ? '⏱️' : '🚩'} {DAY_HEADERS[item.isoDay - 1]}{' '}
                  {item.dueTime}
                  {item.task.recurrence === 'weekly'
                    ? ' 每周'
                    : item.isSameDayRange
                    ? ''
                    : ' 截止'}
                </Text>
                <Text style={styles.customEventChipName} numberOfLines={1}>
                  {item.task.title}
                </Text>
              </Pressable>
            ))}
            {customEventsThisWeek.map((ev) => {
              const range = resolveCourseTimeRange(ev, periods);
              return (
                <Pressable
                  key={ev.id}
                  style={[
                    styles.customEventChip,
                    { borderLeftColor: ev.colorTag },
                  ]}
                  onPress={() => openExistingCourseEditor(ev)}
                >
                  <Text style={styles.customEventChipTime}>
                    {DAY_HEADERS[ev.dayOfWeek - 1]} {range.startTime}-{range.endTime}
                  </Text>
                  <Text style={styles.customEventChipName} numberOfLines={1}>
                    {ev.name}
                    {ev.classroom ? ` · @${ev.classroom.replace(/^@+/, '')}` : ''}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {/* Weekday Header Row (with exact calendar dates) */}
      <View style={styles.dayHeaderBar}>
        <View style={styles.leftAxisCorner}>
          <Text style={styles.cornerText}>
            {semester
              ? `${Number(
                  getDateForWeekAndDay(
                    semester.firstMondayDate,
                    viewingWeek,
                    1
                  ).slice(5, 7)
                )}月`
              : viewMode === 'period'
                ? '节次'
                : '时间'}
          </Text>
        </View>
        {visibleDays.map((isoDay) => {
          const label = DAY_HEADERS[isoDay - 1];
          const isToday =
            viewingWeek === actualCurrentWeek && isoDay === todayIsoDay;
          const dateNum = semester
            ? String(
                Number(
                  getDateForWeekAndDay(
                    semester.firstMondayDate,
                    viewingWeek,
                    isoDay
                  ).slice(8, 10)
                )
              )
            : '';
          return (
            <View
              key={label}
              style={[styles.dayHeaderCell, isToday && styles.dayHeaderToday]}
            >
              <Text
                style={[
                  styles.dayHeaderText,
                  isToday && styles.dayHeaderTextToday,
                ]}
              >
                {label}
              </Text>
              {dateNum ? (
                <Text
                  style={[
                    styles.dayDateNum,
                    isToday && styles.dayHeaderTextToday,
                  ]}
                >
                  {dateNum}
                </Text>
              ) : null}
            </View>
          );
        })}
      </View>

      {/* Scrollable Timetable Grid: Period Mode OR Continuous Clock Timeline Mode */}
      {viewMode === 'period' ? (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 20 }}
        >
          <View style={styles.gridBody}>
            {/* Left Period & Bell Time Axis (with 午休 & 晚饭 Break Bands) */}
            <View style={styles.leftAxisCol}>
              {Array.from({ length: 12 }, (_, idx) => {
                const pNum = idx + 1;
                const bell = periods.find((b) => b.period === pNum);
                const nextBell = periods.find((b) => b.period === pNum + 1);
                return (
                  <React.Fragment key={pNum}>
                    <View style={styles.axisCell}>
                      <Text style={styles.axisPeriodNum}>{pNum}</Text>
                      <Text style={styles.axisBellText}>
                        {bell?.startTime ?? ''}
                      </Text>
                      {bell?.endTime ? (
                        <Text style={styles.axisBellEndText}>{bell.endTime}</Text>
                      ) : null}
                    </View>
                    {pNum === 4 || pNum === 8 ? (
                      <View style={styles.axisBreakCell}>
                        <Text style={styles.axisBreakTitle}>
                          {pNum === 4 ? '午休' : '晚饭'}
                        </Text>
                        <Text style={styles.axisBellEndText}>
                          {bell?.endTime ?? (pNum === 4 ? '11:35' : '17:05')}
                        </Text>
                        <Text style={styles.axisBellEndText}>
                          {nextBell?.startTime ?? (pNum === 4 ? '13:30' : '18:00')}
                        </Text>
                      </View>
                    ) : null}
                  </React.Fragment>
                );
              })}
            </View>

            {/* Weekday Columns */}
            {visibleDays.map((isoDay) => {
              const dayCourses = courses.filter(
                (c) => c.dayOfWeek === isoDay && !hasCustomTime(c)
              );

              const sortedForRender = [...dayCourses].sort((a, b) => {
                const aActive =
                  semester && isCourseActiveInWeek(a, viewingWeek, semester)
                    ? 1
                    : 0;
                const bActive =
                  semester && isCourseActiveInWeek(b, viewingWeek, semester)
                    ? 1
                    : 0;
                return aActive - bActive;
              });

              return (
                <View key={`col_${isoDay}`} style={styles.dayColumn}>
                  {/* Background faint grid cells + 午休/晚饭 break bands */}
                  {Array.from({ length: 12 }, (__, rIdx) => {
                    const pNum = rIdx + 1;
                    return (
                      <React.Fragment key={`cell_${isoDay}_${rIdx}`}>
                        <Pressable
                          style={styles.bgGridCell}
                          onLongPress={() => openNewCourseEditor(isoDay, pNum)}
                        />
                        {pNum === 4 || pNum === 8 ? (
                          <Pressable
                            style={styles.bgBreakCell}
                            onLongPress={() =>
                              openNewCourseEditor(isoDay, pNum + 1, {
                                start: pNum === 4 ? '12:00' : '17:15',
                                end: pNum === 4 ? '13:00' : '17:55',
                                oneOff: true,
                              })
                            }
                          >
                            <Text style={styles.bgBreakWatermark}>
                              {pNum === 4 ? '午休' : '晚饭'}
                            </Text>
                          </Pressable>
                        ) : null}
                      </React.Fragment>
                    );
                  })}

                  {/* Positioned Course Blocks */}
                  {sortedForRender.map((course) => {
                    const isActive = semester
                      ? isCourseActiveInWeek(course, viewingWeek, semester)
                      : course.activeWeeks.includes(viewingWeek);
                    const top =
                      getPeriodTopY(course.startPeriod, ROW_HEIGHT, BREAK_ROW_HEIGHT) +
                      2;
                    const bottom =
                      getPeriodTopY(course.endPeriod, ROW_HEIGHT, BREAK_ROW_HEIGHT) +
                      ROW_HEIGHT;
                    const height = Math.max(ROW_HEIGHT - 4, bottom - top - 2);

                    const titleLines =
                      height >= 175 ? 7 : height >= 115 ? 5 : 3;
                    const roomLines =
                      height >= 175 ? 5 : height >= 115 ? 4 : 2;

                    return (
                      <Pressable
                        key={course.id}
                        style={[
                          styles.courseBlock,
                          {
                            top,
                            height,
                            backgroundColor: isActive
                              ? `${course.colorTag}22`
                              : THEME.surfaceSubtle,
                            borderLeftWidth: 3,
                            borderLeftColor: isActive
                              ? course.colorTag
                              : THEME.borderStrong,
                          },
                        ]}
                        onPress={() => openExistingCourseEditor(course)}
                      >
                        <Text
                          style={[
                            styles.blockTitle,
                            {
                              color: isActive
                                ? THEME.textPrimary
                                : THEME.textSecondary,
                            },
                          ]}
                          numberOfLines={titleLines}
                        >
                          {!isActive ? '[非本周] ' : ''}
                          {course.name}
                        </Text>
                        {course.classroom ? (
                          <Text
                            style={[
                              styles.blockRoom,
                              {
                                color: isActive
                                  ? course.colorTag
                                  : THEME.textMuted,
                              },
                            ]}
                            numberOfLines={roomLines}
                          >
                            @{course.classroom.replace(/^@+/, '')}
                          </Text>
                        ) : null}
                      </Pressable>
                    );
                  })}

                  {/* Weekly / Custom-Time Events & Routines directly inside Period Grid */}
                  {customEventsThisWeek
                    .filter((ev) => ev.dayOfWeek === isoDay)
                    .map((ev) => {
                      const range = resolveCourseTimeRange(ev, periods);
                      const startBand = getBreakBandForMinute(range.startMin, periods);
                      const endBand = getBreakBandForMinute(range.endMin, periods);
                      const inSingleBreak = startBand && startBand === endBand;
                      const top = inSingleBreak
                        ? (startBand === 'lunch'
                            ? 4 * ROW_HEIGHT
                            : 8 * ROW_HEIGHT + BREAK_ROW_HEIGHT) + 2
                        : mapMinutesToPeriodGridY(
                            range.startMin,
                            periods,
                            ROW_HEIGHT,
                            12,
                            BREAK_ROW_HEIGHT
                          );
                      const bottom = inSingleBreak
                        ? top + BREAK_ROW_HEIGHT - 4
                        : mapMinutesToPeriodGridY(
                            range.endMin,
                            periods,
                            ROW_HEIGHT,
                            12,
                            BREAK_ROW_HEIGHT
                          );
                      const height = inSingleBreak
                        ? BREAK_ROW_HEIGHT - 4
                        : Math.max(36, bottom - top - 2);
                      return (
                        <Pressable
                          key={`pev_${ev.id}`}
                          style={[
                            styles.courseBlock,
                            {
                              top: Math.max(2, top),
                              height,
                              backgroundColor: `${ev.colorTag}28`,
                              borderLeftWidth: 3.5,
                              borderLeftColor: ev.colorTag,
                              borderWidth: 1,
                              borderColor: ev.colorTag,
                              borderStyle: 'dashed',
                            },
                          ]}
                          onPress={() => openExistingCourseEditor(ev)}
                        >
                          <Text
                            style={[
                              styles.timelineBlockTime,
                              { color: ev.colorTag },
                            ]}
                            numberOfLines={1}
                          >
                            ⏱️ {range.startTime}
                          </Text>
                          <Text
                            style={[
                              styles.blockTitle,
                              { color: THEME.textPrimary },
                            ]}
                            numberOfLines={2}
                          >
                            {ev.name}
                          </Text>
                        </Pressable>
                      );
                    })}

                  {/* Weekly DDL & Recurring Tasks directly inside Period Grid */}
                  {ddlTasksThisWeek
                    .filter((d) => d.isoDay === isoDay)
                    .map((d) => {
                      const startAnchor =
                        d.isSameDayRange && d.startMin !== null
                          ? d.startMin
                          : d.dueMin;
                      const breakBand = getBreakBandForMinute(startAnchor, periods);
                      const isBreakSinglePoint =
                        !d.isSameDayRange && breakBand !== null;
                      const isBreakRange =
                        d.isSameDayRange &&
                        breakBand !== null &&
                        getBreakBandForMinute(d.dueMin, periods) === breakBand;

                      const top =
                        isBreakSinglePoint || isBreakRange
                          ? (breakBand === 'lunch'
                              ? 4 * ROW_HEIGHT
                              : 8 * ROW_HEIGHT + BREAK_ROW_HEIGHT) + 2
                          : mapMinutesToPeriodGridY(
                              startAnchor,
                              periods,
                              ROW_HEIGHT,
                              12,
                              BREAK_ROW_HEIGHT
                            );
                      const rangeHeight =
                        isBreakSinglePoint || isBreakRange
                          ? BREAK_ROW_HEIGHT - 4
                          : d.isSameDayRange && d.startMin !== null
                          ? Math.max(
                              36,
                              mapMinutesToPeriodGridY(
                                d.dueMin,
                                periods,
                                ROW_HEIGHT,
                                12,
                                BREAK_ROW_HEIGHT
                              ) -
                                top -
                                2
                            )
                          : undefined;
                      return (
                        <Pressable
                          key={`pddl_${d.task.id}`}
                          style={[
                            styles.timelineDdlBlock,
                            rangeHeight !== undefined
                              ? { top: Math.max(2, top), height: rangeHeight }
                              : { top: Math.max(2, top) },
                          ]}
                          onPress={() => setSelectedDdlTask(d.task)}
                        >
                          <Text style={styles.timelineDdlTime} numberOfLines={1}>
                            {d.task.recurrence === 'weekly'
                              ? '🔁'
                              : d.isSameDayRange
                              ? '⏱️'
                              : '🚩'}{' '}
                            {d.dueTime}
                          </Text>
                          <Text
                            style={styles.timelineDdlTitle}
                            numberOfLines={
                              rangeHeight && rangeHeight >= 40 ? 2 : 1
                            }
                          >
                            {d.task.title}
                          </Text>
                        </Pressable>
                      );
                    })}
                </View>
              );
            })}
          </View>
        </ScrollView>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 24 }}
        >
          <View style={styles.gridBody}>
            {/* Left Real-Clock Hour Axis (07:00 - 23:00) */}
            <View style={styles.leftAxisCol}>
              {TIMELINE_HOURS.map((hour) => (
                <View
                  key={`hr_${hour}`}
                  style={[styles.axisCell, { height: TIMELINE_HOUR_HEIGHT }]}
                >
                  <Text style={styles.timelineHourText}>
                    {String(hour).padStart(2, '0')}:00
                  </Text>
                </View>
              ))}
            </View>

            {/* Weekday Columns on Real Clock Scale */}
            {visibleDays.map((isoDay) => {
              const isTodayCol =
                viewingWeek === actualCurrentWeek && isoDay === todayIsoDay;
              const dayItems = courses.filter(
                (c) =>
                  c.dayOfWeek === isoDay &&
                  (!semester || isCourseActiveInWeek(c, viewingWeek, semester))
              );

              return (
                <View key={`tcol_${isoDay}`} style={styles.dayColumn}>
                  {TIMELINE_HOURS.map((hour) => (
                    <Pressable
                      key={`tcell_${isoDay}_${hour}`}
                      style={[
                        styles.bgGridCell,
                        { height: TIMELINE_HOUR_HEIGHT },
                      ]}
                      onLongPress={() =>
                        openNewCourseEditor(isoDay, 1, {
                          start: `${String(hour).padStart(2, '0')}:00`,
                          end: `${String(Math.min(23, hour + 1)).padStart(2, '0')}:00`,
                          oneOff: true,
                        })
                      }
                    />
                  ))}

                  {showNowLine && isTodayCol ? (
                    <View
                      pointerEvents="none"
                      style={[styles.nowLine, { top: nowIndicatorTop }]}
                    />
                  ) : null}

                  {dayItems.map((item) => {
                    const range = resolveCourseTimeRange(item, periods);
                    const top =
                      ((range.startMin - TIMELINE_START_HOUR * 60) / 60) *
                      TIMELINE_HOUR_HEIGHT;
                    const height = Math.max(
                      28,
                      ((range.endMin - range.startMin) / 60) *
                        TIMELINE_HOUR_HEIGHT -
                        2
                    );
                    const isEvent = item.itemType === 'event' || range.isCustomTime;

                    return (
                      <Pressable
                        key={item.id}
                        style={[
                          styles.courseBlock,
                          {
                            top: Math.max(1, top),
                            height,
                            backgroundColor: isEvent
                              ? `${item.colorTag}30`
                              : `${item.colorTag}20`,
                            borderLeftWidth: 3.5,
                            borderLeftColor: item.colorTag,
                            borderStyle: isEvent ? 'dashed' : 'solid',
                            borderWidth: isEvent ? 1 : 0,
                            borderColor: isEvent ? item.colorTag : 'transparent',
                          },
                        ]}
                        onPress={() => openExistingCourseEditor(item)}
                      >
                        <Text
                          style={[
                            styles.timelineBlockTime,
                            { color: item.colorTag },
                          ]}
                          numberOfLines={1}
                        >
                          {range.startTime}
                        </Text>
                        <Text
                          style={[
                            styles.blockTitle,
                            { color: THEME.textPrimary },
                          ]}
                          numberOfLines={2}
                        >
                          {item.name}
                        </Text>
                        {item.classroom && height >= 48 ? (
                          <Text
                            style={[
                              styles.blockRoom,
                              { color: item.colorTag },
                            ]}
                            numberOfLines={1}
                          >
                            @{item.classroom.replace(/^@+/, '')}
                          </Text>
                        ) : null}
                      </Pressable>
                    );
                  })}
                  {/* Pending DDL Markers & Time-Range Blocks on Real Clock Scale */}
                  {ddlTasksThisWeek
                    .filter((d) => d.isoDay === isoDay)
                    .map((d) => {
                      const anchorMin = d.isSameDayRange && d.startMin !== null ? d.startMin : d.dueMin;
                      const clampedStartMin = Math.max(
                        TIMELINE_START_HOUR * 60,
                        Math.min(TIMELINE_END_HOUR * 60 + 25, anchorMin)
                      );
                      const top =
                        ((clampedStartMin - TIMELINE_START_HOUR * 60) / 60) *
                        TIMELINE_HOUR_HEIGHT;
                      const rangeHeight =
                        d.isSameDayRange && d.startMin !== null
                          ? Math.max(
                              34,
                              ((Math.min(TIMELINE_END_HOUR * 60 + 45, d.dueMin) - clampedStartMin) / 60) *
                                TIMELINE_HOUR_HEIGHT -
                                2
                            )
                          : undefined;
                      return (
                        <Pressable
                          key={`tddl_${d.task.id}`}
                          style={[
                            styles.timelineDdlBlock,
                            rangeHeight !== undefined
                              ? { top: Math.max(2, top), height: rangeHeight }
                              : { top: Math.max(2, top - 16) },
                          ]}
                          onPress={() => setSelectedDdlTask(d.task)}
                        >
                          <Text style={styles.timelineDdlTime} numberOfLines={1}>
                            {d.isSameDayRange ? '⏱️' : '🚩'} {d.dueTime}
                          </Text>
                          <Text
                            style={styles.timelineDdlTitle}
                            numberOfLines={rangeHeight && rangeHeight >= 52 ? 2 : 1}
                          >
                            {d.task.title}
                          </Text>
                        </Pressable>
                      );
                    })}
                </View>
              );
            })}
          </View>
        </ScrollView>
      )}

      {/* Quick Current Week Calibrator Modal */}
      <Modal
        visible={weekCalibrateOpen}
        animationType="fade"
        transparent
        onRequestClose={() => setWeekCalibrateOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.calibrateCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>校准当前教学周</Text>
              <Pressable onPress={() => setWeekCalibrateOpen(false)}>
                <Ionicons name="close" size={22} color={THEME.textSecondary} />
              </Pressable>
            </View>
            <Text style={styles.label}>
              设置今天实际属于本学期的第几周（校准后单双周与日期自动对齐）
            </Text>
            <View style={styles.stepperRow}>
              <Pressable
                style={styles.stepperBtn}
                onPress={() => setCalibrateWeekDraft((w) => Math.max(1, w - 1))}
              >
                <Text style={styles.stepperBtnText}>-</Text>
              </Pressable>
              <Text style={styles.stepperVal}>第 {calibrateWeekDraft} 周</Text>
              <Pressable
                style={styles.stepperBtn}
                onPress={() =>
                  setCalibrateWeekDraft((w) =>
                    Math.min(semester?.totalWeeks ?? 25, w + 1)
                  )
                }
              >
                <Text style={styles.stepperBtnText}>+</Text>
              </Pressable>
            </View>
            <Pressable
              style={styles.saveCourseBtn}
              onPress={async () => {
                if (!semester) return;
                const nextFirstMonday = calculateFirstMondayFromCurrentWeek(
                  new Date(),
                  calibrateWeekDraft
                );
                await updateSemester({
                  ...semester,
                  firstMondayDate: nextFirstMonday,
                });
                setViewingWeek(calibrateWeekDraft);
                setWeekCalibrateOpen(false);
                showToast(`已校准当前为第 ${calibrateWeekDraft} 周`);
              }}
            >
              <Text style={styles.saveCourseText}>确认设为本周</Text>
            </Pressable>
            <Pressable
              style={[
                styles.quickCamBtn,
                { justifyContent: 'center', paddingVertical: 10 },
              ]}
              onPress={() => {
                setWeekCalibrateOpen(false);
                setActiveTab('settings');
                showToast('可在「学期周次与学校作息时间表」里调整作息与提醒');
              }}
            >
              <Ionicons name="settings-outline" size={14} color={THEME.primary} />
              <Text style={styles.quickCamBtnText}>
                去「设置与AI」修改 12 节课作息时间与课前提醒 →
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Course Edit / Manual Add Modal */}
      <Modal
        visible={Boolean(editingCourse)}
        animationType="slide"
        transparent
        onRequestClose={() => setEditingCourse(null)}
      >
        <View style={styles.modalBackdrop}>
          {editingCourse ? (
            <ScrollView
              style={styles.modalSheet}
              contentContainerStyle={{ gap: 8, paddingBottom: 26 }}
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>
                  {editTimeMode === 'custom' ? '编辑自由时段 / 会议' : '编辑课程详情'}
                </Text>
                <Pressable onPress={() => setEditingCourse(null)}>
                  <Ionicons name="close" size={22} color={THEME.textSecondary} />
                </Pressable>
              </View>

              {/* Time Mode Toggle: Period vs Free Clock Time */}
              <View style={styles.editModeSwitchRow}>
                <Pressable
                  style={[
                    styles.editModePill,
                    editTimeMode === 'period' && styles.editModePillActive,
                  ]}
                  onPress={() => setEditTimeMode('period')}
                >
                  <Text
                    style={[
                      styles.editModePillText,
                      editTimeMode === 'period' && styles.editModePillTextActive,
                    ]}
                  >
                    按课序号 (1-12节)
                  </Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.editModePill,
                    editTimeMode === 'custom' && styles.editModePillActive,
                  ]}
                  onPress={() => setEditTimeMode('custom')}
                >
                  <Text
                    style={[
                      styles.editModePillText,
                      editTimeMode === 'custom' && styles.editModePillTextActive,
                    ]}
                  >
                    自由时间 (如 12:00-13:00)
                  </Text>
                </Pressable>
              </View>

              <Text style={styles.label}>
                {editTimeMode === 'custom' ? '会议 / 活动名称' : '课程名称'}
              </Text>
              <TextInput
                style={styles.input}
                value={editingCourse.name}
                onChangeText={(v) =>
                  setEditingCourse({ ...editingCourse, name: v })
                }
                placeholder={
                  editTimeMode === 'custom'
                    ? '例如：课题组午间例会 / 社团面试'
                    : '例如：高等数学A'
                }
                placeholderTextColor={THEME.textMuted}
              />

              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={styles.label}>
                      {editTimeMode === 'custom' ? '地点 / 会议室' : '上课教室'}
                    </Text>
                    {editingCourse.classroom.trim() ? (
                      <Pressable
                        onPress={() => {
                          setCampusMapQuery(editingCourse.classroom);
                          setCampusMapOpen(true);
                        }}
                      >
                        <Text style={{ fontSize: 11, fontWeight: '700', color: THEME.primary }}>
                          🧭 找位置 ›
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                  <TextInput
                    style={styles.input}
                    value={editingCourse.classroom}
                    onChangeText={(v) =>
                      setEditingCourse({ ...editingCourse, classroom: v })
                    }
                    placeholder="如：北区2号楼110 / 腾讯会议"
                    placeholderTextColor={THEME.textMuted}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>
                    {editTimeMode === 'custom' ? '联系人 / 备注' : '任课教师'}
                  </Text>
                  <TextInput
                    style={styles.input}
                    value={editingCourse.teacher}
                    onChangeText={(v) =>
                      setEditingCourse({ ...editingCourse, teacher: v })
                    }
                    placeholder="选填"
                    placeholderTextColor={THEME.textMuted}
                  />
                </View>
              </View>

              <Text style={styles.label}>星期</Text>
              <View style={styles.dayRow}>
                {DAY_HEADERS.map((d, idx) => {
                  const iso = idx + 1;
                  const active = editingCourse.dayOfWeek === iso;
                  return (
                    <Pressable
                      key={d}
                      style={[styles.dayBtn, active && styles.dayBtnActive]}
                      onPress={() =>
                        setEditingCourse({ ...editingCourse, dayOfWeek: iso })
                      }
                    >
                      <Text
                        style={[
                          styles.dayBtnText,
                          active && styles.dayBtnTextActive,
                        ]}
                      >
                        {d.slice(1)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {editTimeMode === 'period' ? (
                <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label}>开始节次 (1-12)</Text>
                    <View style={styles.stepperRow}>
                      <Pressable
                        style={styles.stepperBtn}
                        onPress={() => {
                          const n = Math.max(1, editingCourse.startPeriod - 1);
                          setEditingCourse({ ...editingCourse, startPeriod: n });
                        }}
                      >
                        <Text style={styles.stepperBtnText}>-</Text>
                      </Pressable>
                      <Text style={styles.stepperVal}>
                        第 {editingCourse.startPeriod} 节
                      </Text>
                      <Pressable
                        style={styles.stepperBtn}
                        onPress={() => {
                          const n = Math.min(12, editingCourse.startPeriod + 1);
                          setEditingCourse({
                            ...editingCourse,
                            startPeriod: n,
                            endPeriod: Math.max(n, editingCourse.endPeriod),
                          });
                        }}
                      >
                        <Text style={styles.stepperBtnText}>+</Text>
                      </Pressable>
                    </View>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label}>结束节次 (1-12)</Text>
                    <View style={styles.stepperRow}>
                      <Pressable
                        style={styles.stepperBtn}
                        onPress={() => {
                          const n = Math.max(
                            editingCourse.startPeriod,
                            editingCourse.endPeriod - 1
                          );
                          setEditingCourse({ ...editingCourse, endPeriod: n });
                        }}
                      >
                        <Text style={styles.stepperBtnText}>-</Text>
                      </Pressable>
                      <Text style={styles.stepperVal}>
                        第 {editingCourse.endPeriod} 节
                      </Text>
                      <Pressable
                        style={styles.stepperBtn}
                        onPress={() => {
                          const n = Math.min(12, editingCourse.endPeriod + 1);
                          setEditingCourse({ ...editingCourse, endPeriod: n });
                        }}
                      >
                        <Text style={styles.stepperBtnText}>+</Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              ) : (
                <View style={{ gap: 8 }}>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.label}>开始时间 (HH:mm)</Text>
                      <TextInput
                        style={styles.input}
                        value={customStartInput}
                        onChangeText={setCustomStartInput}
                        placeholder="12:00"
                        placeholderTextColor={THEME.textMuted}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.label}>结束时间 (HH:mm)</Text>
                      <TextInput
                        style={styles.input}
                        value={customEndInput}
                        onChangeText={setCustomEndInput}
                        placeholder="13:00"
                        placeholderTextColor={THEME.textMuted}
                      />
                    </View>
                  </View>

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 6 }}
                  >
                    {QUICK_TIME_PRESETS.map((p) => (
                      <Pressable
                        key={p.label}
                        style={styles.presetChip}
                        onPress={() => {
                          setCustomStartInput(p.start);
                          setCustomEndInput(p.end);
                        }}
                      >
                        <Text style={styles.presetChipText}>{p.label}</Text>
                      </Pressable>
                    ))}
                  </ScrollView>

                  <Pressable
                    style={styles.oneOffRow}
                    onPress={() => setIsOneOffEvent((v) => !v)}
                  >
                    <Ionicons
                      name={isOneOffEvent ? 'checkbox' : 'square-outline'}
                      size={18}
                      color={isOneOffEvent ? THEME.primary : THEME.textMuted}
                    />
                    <Text style={styles.oneOffText}>
                      仅第 {viewingWeek} 周这一天（临时会议，不每周重复）
                    </Text>
                  </Pressable>
                </View>
              )}

              {!(editTimeMode === 'custom' && isOneOffEvent) ? (
                <>
                  <Text style={styles.label}>
                    周次（支持：1-16周、1-15单周、2-16双周、1-5,8-12周）
                  </Text>
                  <TextInput
                    style={styles.input}
                    value={weekExprInput}
                    onChangeText={setWeekExprInput}
                    placeholderTextColor={THEME.textMuted}
                  />
                </>
              ) : null}

              {/* Linked DDLs & Study Resources for this Course */}
              {editingCourse.name.trim() ? (
                <View style={styles.linkedCourseBox}>
                  <View style={styles.linkedHeaderRow}>
                    <Text style={styles.linkedBoxTitle}>
                      📚 本课程关联资料与 DDL
                    </Text>
                    <Pressable
                      style={styles.quickCamBtn}
                      onPress={() => void handleQuickCaptureCoursePhoto()}
                    >
                      <Ionicons name="camera" size={13} color={THEME.primary} />
                      <Text style={styles.quickCamBtnText}>拍本课板书</Text>
                    </Pressable>
                  </View>

                  {linkedTasksForEditing.length > 0 ? (
                    <View style={{ gap: 5 }}>
                      <Text style={styles.linkedSubLabel}>
                        待办 DDL（{linkedTasksForEditing.length}）
                      </Text>
                      {linkedTasksForEditing.slice(0, 3).map((t) => (
                        <Pressable
                          key={t.id}
                          style={styles.linkedItemRow}
                          onPress={() => void toggleTaskStatus(t.id)}
                        >
                          <Ionicons
                            name="ellipse-outline"
                            size={15}
                            color={THEME.danger}
                          />
                          <Text style={styles.linkedItemText} numberOfLines={1}>
                            {t.title}
                          </Text>
                          <Text style={styles.linkedActionHint}>完成</Text>
                        </Pressable>
                      ))}
                    </View>
                  ) : null}

                  {linkedResourcesForEditing.length > 0 ? (
                    <View style={{ gap: 5 }}>
                      <Text style={styles.linkedSubLabel}>
                        已归档资料（{linkedResourcesForEditing.length}）
                      </Text>
                      {linkedResourcesForEditing.slice(0, 4).map((r) => (
                        <Pressable
                          key={r.id}
                          style={styles.linkedItemRow}
                          onPress={() => setLinkedViewingResource(r)}
                        >
                          <Ionicons
                            name="document-text-outline"
                            size={15}
                            color={THEME.primary}
                          />
                          <Text style={styles.linkedItemText} numberOfLines={1}>
                            {r.title}
                          </Text>
                          <Text style={styles.linkedActionHint}>翻阅 ›</Text>
                        </Pressable>
                      ))}
                    </View>
                  ) : (
                    <Text style={styles.linkedEmptyText}>
                      暂无关联资料，点右上角「拍本课板书」可直接拍照存入本课资料库。
                    </Text>
                  )}
                </View>
              ) : null}

              <View style={styles.modalFooter}>
                <Pressable
                  style={styles.trashBtn}
                  onPress={async () => {
                    await removeCourse(editingCourse.id);
                    setEditingCourse(null);
                  }}
                >
                  <Ionicons
                    name="trash-outline"
                    size={18}
                    color={THEME.danger}
                  />
                </Pressable>
                <Pressable
                  style={styles.saveCourseBtn}
                  onPress={handleSaveCourseModal}
                >
                  <Text style={styles.saveCourseText}>
                    {editTimeMode === 'custom' ? '保存自由日程' : '保存课程'}
                  </Text>
                </Pressable>
              </View>
            </ScrollView>
          ) : null}
        </View>
      </Modal>

      <ResourceViewerModal
        visible={Boolean(linkedViewingResource)}
        resource={linkedViewingResource}
        siblingImages={linkedResourcesForEditing}
        onClose={() => setLinkedViewingResource(null)}
        onEdit={() => {
          setLinkedViewingResource(null);
          setEditingCourse(null);
          setActiveTab('resources');
        }}
        onToast={showToast}
      />

      <TaskDetailModal
        task={selectedDdlTask}
        onClose={() => setSelectedDdlTask(null)}
      />

      <CampusMapModal
        visible={campusMapOpen}
        initialClassroom={campusMapQuery}
        onClose={() => setCampusMapOpen(false)}
        onToast={showToast}
      />
    </View>
  );
}

function createStyles(THEME: ThemePalette) {
  return StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: THEME.bg,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  weekSwitcher: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  weekArrow: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: THEME.surface,
    borderWidth: 1,
    borderColor: THEME.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  weekTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  photoImportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: THEME.primary,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
  },
  photoImportText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  addManualBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: THEME.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyBanner: {
    marginHorizontal: 14,
    marginBottom: 8,
    backgroundColor: THEME.surface,
    borderRadius: 14,
    padding: 13,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 6,
  },
  emptyBannerTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  emptyBannerSub: {
    fontSize: 12,
    lineHeight: 17,
    color: THEME.textSecondary,
  },
  emptyActionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  primaryBtn: {
    backgroundColor: THEME.primary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  primaryBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  secondaryBtn: {
    backgroundColor: THEME.surfaceAccent,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  secondaryBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.primary,
  },
  dayHeaderBar: {
    flexDirection: 'row',
    backgroundColor: THEME.surface,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: THEME.border,
  },
  leftAxisCorner: {
    width: 34,
    paddingVertical: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cornerText: {
    fontSize: 10,
    fontWeight: '600',
    color: THEME.textMuted,
  },
  dayHeaderCell: {
    flex: 1,
    paddingVertical: 7,
    alignItems: 'center',
  },
  dayHeaderToday: {
    backgroundColor: THEME.primarySoft,
    borderRadius: 8,
    marginVertical: 2,
  },
  dayHeaderText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  dayHeaderTextToday: {
    color: THEME.primary,
    fontWeight: '800',
  },
  gridBody: {
    flexDirection: 'row',
  },
  leftAxisCol: {
    width: 34,
    backgroundColor: THEME.surface,
    borderRightWidth: 1,
    borderRightColor: THEME.border,
  },
  axisCell: {
    height: ROW_HEIGHT,
    justifyContent: 'center',
    alignItems: 'center',
    borderBottomWidth: 0.5,
    borderBottomColor: THEME.border,
  },
  axisBreakCell: {
    height: BREAK_ROW_HEIGHT,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: THEME.surfaceSubtle,
    borderBottomWidth: 0.8,
    borderTopWidth: 0.5,
    borderColor: THEME.border,
  },
  axisBreakTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: THEME.primary,
  },
  axisPeriodNum: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  axisBellText: {
    fontSize: 9,
    color: THEME.textMuted,
    fontVariant: ['tabular-nums'],
  },
  dayColumn: {
    flex: 1,
    position: 'relative',
    borderRightWidth: 0.5,
    borderRightColor: THEME.border,
  },
  bgGridCell: {
    height: ROW_HEIGHT,
    borderBottomWidth: 0.5,
    borderBottomColor: '#E8EEF5',
  },
  bgBreakCell: {
    height: BREAK_ROW_HEIGHT,
    backgroundColor: THEME.isDark ? 'rgba(129, 140, 248, 0.06)' : 'rgba(79, 70, 229, 0.04)',
    borderBottomWidth: 0.8,
    borderTopWidth: 0.5,
    borderColor: THEME.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  bgBreakWatermark: {
    fontSize: 9,
    fontWeight: '600',
    color: THEME.textMuted,
    opacity: 0.55,
  },
  courseBlock: {
    position: 'absolute',
    left: 1,
    right: 1,
    borderRadius: 7,
    paddingHorizontal: 2.5,
    paddingVertical: 3,
    overflow: 'hidden',
    justifyContent: 'flex-start',
    gap: 2.5,
  },
  blockTitle: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FFFFFF',
    lineHeight: 12.5,
  },
  blockRoom: {
    fontSize: 9,
    fontWeight: '600',
    lineHeight: 11.5,
    color: 'rgba(255,255,255,0.9)',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: THEME.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 26,
    gap: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.textSecondary,
    marginTop: 2,
  },
  input: {
    backgroundColor: THEME.bg,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
    fontSize: 13,
    color: THEME.textPrimary,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  dayRow: {
    flexDirection: 'row',
    gap: 6,
  },
  dayBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: THEME.bg,
    alignItems: 'center',
  },
  dayBtnActive: {
    backgroundColor: THEME.primary,
  },
  dayBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  dayBtnTextActive: {
    color: '#FFFFFF',
  },
  modalFooter: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  trashBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: THEME.dangerSoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  saveCourseBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: THEME.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  saveCourseText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  modeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: THEME.surface,
    borderBottomWidth: 1,
    borderBottomColor: THEME.border,
    gap: 8,
  },
  modeSegmentWrap: {
    flexDirection: 'row',
    backgroundColor: THEME.surfaceSubtle,
    borderRadius: 10,
    padding: 2,
    gap: 2,
  },
  modeSegmentBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  modeSegmentBtnActive: {
    backgroundColor: THEME.primary,
  },
  modeSegmentText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  modeSegmentTextActive: {
    color: '#FFFFFF',
  },
  quickEventBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: THEME.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
  },
  quickEventBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.primary,
  },
  customStripWrap: {
    backgroundColor: THEME.surface,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: THEME.border,
    gap: 6,
  },
  customStripHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  customStripTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  customStripLink: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.primary,
  },
  customEventChip: {
    backgroundColor: THEME.surfaceSubtle,
    borderLeftWidth: 3,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 6,
    maxWidth: 190,
  },
  customEventChipTime: {
    fontSize: 10,
    fontWeight: '700',
    color: THEME.primary,
  },
  customEventChipName: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textPrimary,
    marginTop: 1,
  },
  timelineHourText: {
    fontSize: 10,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  timelineBlockTime: {
    fontSize: 9,
    fontWeight: '800',
    marginBottom: 1,
  },
  nowLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: THEME.danger,
    zIndex: 10,
  },
  editModeSwitchRow: {
    flexDirection: 'row',
    backgroundColor: THEME.surfaceSubtle,
    borderRadius: 11,
    padding: 3,
    gap: 4,
  },
  editModePill: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 7,
    borderRadius: 9,
  },
  editModePillActive: {
    backgroundColor: THEME.primary,
  },
  editModePillText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  editModePillTextActive: {
    color: '#FFFFFF',
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: THEME.bg,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: THEME.border,
    padding: 4,
  },
  stepperBtn: {
    width: 34,
    height: 32,
    borderRadius: 8,
    backgroundColor: THEME.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnText: {
    fontSize: 17,
    fontWeight: '800',
    color: THEME.primary,
  },
  stepperVal: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  presetChip: {
    backgroundColor: THEME.surfaceAccent,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  presetChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.primary,
  },
  oneOffRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 4,
  },
  oneOffText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.textPrimary,
  },
  dayDateNum: {
    fontSize: 10,
    fontWeight: '600',
    color: THEME.textMuted,
    marginTop: 1,
  },
  axisBellEndText: {
    fontSize: 8.5,
    color: THEME.textMuted,
    marginTop: 1,
  },
  calibrateCard: {
    backgroundColor: THEME.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 28,
    gap: 12,
  },
  linkedCourseBox: {
    backgroundColor: THEME.bg,
    borderRadius: 14,
    padding: 11,
    gap: 8,
    borderWidth: 1,
    borderColor: THEME.border,
    marginTop: 4,
  },
  linkedHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  linkedBoxTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: THEME.textPrimary,
  },
  quickCamBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: THEME.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  quickCamBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.primary,
  },
  linkedSubLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  linkedItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: THEME.surface,
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  linkedItemText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: THEME.textPrimary,
  },
  linkedActionHint: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.primary,
  },
  linkedEmptyText: {
    fontSize: 11,
    color: THEME.textMuted,
    lineHeight: 16,
  },
  timelineDdlBlock: {
    position: 'absolute',
    left: 2,
    right: 2,
    zIndex: 8,
    backgroundColor: THEME.dangerSoft,
    borderLeftWidth: 3,
    borderLeftColor: THEME.danger,
    borderRadius: 7,
    paddingHorizontal: 3,
    paddingVertical: 2,
  },
  timelineDdlTime: {
    fontSize: 8.5,
    fontWeight: '800',
    color: THEME.danger,
  },
  timelineDdlTitle: {
    fontSize: 9.5,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
});
}
