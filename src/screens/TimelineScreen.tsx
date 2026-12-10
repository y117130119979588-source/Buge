import React, { useEffect, useMemo, useState } from 'react';
import {
  ImageBackground,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import * as SecureStore from 'expo-secure-store';
import { type ThemePalette } from '../theme/palette.ts';
import { useTheme } from '../theme/ThemeContext.tsx';
import { useAppStore } from '../store/AppContext.tsx';
import type { TaskItem } from '../domain/types.ts';
import {
  getCoursesForDate,
  getCurrentAcademicWeek,
  hasCustomTime,
} from '../domain/timetableMath.ts';
import {
  getCountdownBadge,
  groupTasksIntoTimeline,
  type CountdownUrgency,
} from '../domain/timelineGrouping.ts';
import { formatTaskTimeRange } from '../domain/taskDiff.ts';
import { TaskDetailModal } from '../components/TaskDetailModal.tsx';
import { FocusTimerModal } from '../components/FocusTimerModal.tsx';
import { CampusMapModal } from '../components/CampusMapModal.tsx';
import { prepareImagesForAI } from '../services/imagePrepareService.ts';

const EXAM_KEYWORD_RE = /(考试|期末|期中|答辩|测验|四级|六级|考研|雅思|托福|结课考)/i;

function getUrgencyColors(
  theme: ThemePalette
): Record<CountdownUrgency, { bg: string; text: string }> {
  return {
    overdue: { bg: theme.dangerSoft, text: theme.danger },
    critical: {
      bg: theme.isDark ? '#431407' : '#FFEDD5',
      text: theme.isDark ? '#FB923C' : '#C2410C',
    },
    soon: { bg: theme.warningSoft, text: theme.warning },
    normal: { bg: theme.surfaceAccent, text: theme.primary },
    done: { bg: theme.successSoft, text: theme.success },
  };
}

type PlanLayoutMode = 'timeline' | 'board' | 'focus';
const PLAN_LAYOUT_STORE_KEY = 'campus_plan_layout_v1';

export function TimelineScreen() {
  const { theme: THEME, cycleTheme } = useTheme();
  const styles = useMemo(() => createStyles(THEME), [THEME]);
  const URGENCY_COLORS = useMemo(() => getUrgencyColors(THEME), [THEME]);
  const [planLayout, setPlanLayoutState] = useState<PlanLayoutMode>('timeline');

  useEffect(() => {
    SecureStore.getItemAsync(PLAN_LAYOUT_STORE_KEY)
      .then((saved) => {
        if (saved === 'timeline' || saved === 'board' || saved === 'focus') {
          setPlanLayoutState(saved);
        }
      })
      .catch(() => {});
  }, []);

  const setPlanLayout = (mode: PlanLayoutMode) => {
    setPlanLayoutState(mode);
    SecureStore.setItemAsync(PLAN_LAYOUT_STORE_KEY, mode).catch(() => {});
  };
  const {
    tasks,
    courses,
    semester,
    alarms,
    resources,
    toggleTaskStatus,
    submitToAI,
    runOfflineDemo,
    triggerImmediateAlarm,
    setActiveTab,
    showToast,
  } = useAppStore();

  const [selectedTask, setSelectedTask] = useState<TaskItem | null>(null);
  const [focusTask, setFocusTask] = useState<TaskItem | null>(null);
  const [focusModalOpen, setFocusModalOpen] = useState(false);
  const [campusMapOpen, setCampusMapOpen] = useState(false);
  const [campusMapQuery, setCampusMapQuery] = useState('');
  const [showCompleted, setShowCompleted] = useState(false);

  const now = new Date();
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const todayLabel = `${now.getMonth() + 1}月${now.getDate()}日 · ${
    weekdays[now.getDay()]
  }`;

  const currentWeek = useMemo(() => {
    if (!semester) return 1;
    return getCurrentAcademicWeek(now, semester.firstMondayDate);
  }, [now, semester]);

  const todayCourses = useMemo(() => {
    if (!semester) return [];
    return getCoursesForDate(courses, now, semester, false);
  }, [courses, now, semester]);

  const { activeSections, completedItems } = useMemo(
    () => groupTasksIntoTimeline(tasks, now),
    [now, tasks]
  );

  const flatActiveTasks = useMemo(
    () => activeSections.flatMap((s) => s.items),
    [activeSections]
  );

  const upcomingExamTasks = useMemo(() => {
    const nowMs = now.getTime();
    return tasks
      .filter((t) => {
        if (t.status === 'done') return false;
        const text = `${t.title} ${t.courseName} ${t.notes}`;
        if (!EXAM_KEYWORD_RE.test(text)) return false;
        const dueMs = new Date(t.dueAt).getTime();
        return !Number.isNaN(dueMs) && dueMs >= nowMs - 12 * 3600 * 1000;
      })
      .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime())
      .slice(0, 5);
  }, [now, tasks]);

  const handleQuickClipboardParse = async () => {
    const clip = await Clipboard.getStringAsync();
    if (!clip || !clip.trim()) {
      showToast('剪贴板暂无文字，请先去微信/QQ复制一条群通知');
      return;
    }
    try {
      await submitToAI({
        text: clip.trim(),
        sourceType: 'text',
        hint: 'auto',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '解析失败';
      if (msg === 'MISSING_API_KEY') {
        showToast('请先在「设置」填写大模型 API Key，或点击体验演示模式');
        setActiveTab('settings');
      } else {
        showToast(msg);
      }
    }
  };

  const handleQuickScreenshotParse = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      showToast('请授予相册权限以选择聊天截图');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: 5,
      quality: 0.72,
      base64: false,
    });
    if (!res.canceled && res.assets && res.assets.length > 0) {
      try {
        const prepared = await prepareImagesForAI(res.assets);
        if (prepared.hadLongScreenshot) {
          showToast(
            `✂️ 检测到长截屏，已自动切分为 ${prepared.imagesBase64.length} 段高清图识别中...`
          );
        }
        await submitToAI({
          imageUri: prepared.previewUri,
          imagesBase64: prepared.imagesBase64,
          sourceType: 'image',
          hint: 'auto',
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : '解析失败';
        if (msg === 'MISSING_API_KEY') {
          showToast('请先在「设置」填写 API Key，或使用免 Key 演示');
          setActiveTab('settings');
        } else {
          showToast(msg);
        }
      }
    }
  };

  const activeTaskCount = useMemo(
    () => tasks.filter((t) => t.status !== 'done').length,
    [tasks]
  );

  return (
    <View style={styles.container}>
      {/* Elevated Theme Hero Overview Card */}
      <ImageBackground
        source={THEME.heroImage}
        style={styles.heroCard}
        imageStyle={{ borderRadius: 22 }}
        resizeMode="cover"
      >
        <View style={styles.heroScrim}>
        <View style={styles.heroTop}>
          <View>
            <Text style={styles.heroDate}>{todayLabel}</Text>
            <Text style={styles.heroTitle}>不鸽 · 今日排期</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Pressable
              style={styles.heroWeekBadge}
              onPress={() => {
                const next = cycleTheme();
                showToast(`🎨 已切换主题：${next.name}`);
              }}
            >
              <Ionicons name="color-palette" size={13} color="#FFFFFF" />
              <Text style={styles.heroWeekText}>{THEME.name}</Text>
            </Pressable>
            <Pressable
              style={styles.heroWeekBadge}
              onPress={() => setActiveTab('timetable')}
            >
              <Ionicons name="school" size={13} color="#FFFFFF" />
              <Text style={styles.heroWeekText}>
                第 {Math.max(1, currentWeek)} 周
              </Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.heroStatsRow}>
          <Pressable
            style={styles.heroStatTile}
            onPress={() => setActiveTab('timetable')}
          >
            <Text style={styles.heroStatNum}>{todayCourses.length}</Text>
            <Text style={styles.heroStatLabel}>今日课程</Text>
          </Pressable>
          <View style={styles.heroStatTile}>
            <Text style={styles.heroStatNum}>{activeTaskCount}</Text>
            <Text style={styles.heroStatLabel}>待办 DDL</Text>
          </View>
          <Pressable
            style={styles.heroStatTile}
            onPress={() => setActiveTab('resources')}
          >
            <Text style={styles.heroStatNum}>{resources.length}</Text>
            <Text style={styles.heroStatLabel}>复习资料</Text>
          </Pressable>
        </View>
        </View>
      </ImageBackground>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* One-Tap Quick Actions Row */}
        <View style={styles.quickCaptureRow}>
          <Pressable
            style={styles.quickActionCard}
            onPress={handleQuickScreenshotParse}
          >
            <View style={[styles.quickIconCircle, { backgroundColor: THEME.primarySoft }]}>
              <Ionicons name="image" size={17} color={THEME.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.quickCardTitle}>传群聊截图</Text>
              <Text style={styles.quickCardSub}>提炼DDL / 识别延期</Text>
            </View>
          </Pressable>

          <Pressable
            style={styles.quickActionCard}
            onPress={handleQuickClipboardParse}
          >
            <View style={[styles.quickIconCircle, { backgroundColor: THEME.tealSoft }]}>
              <Ionicons name="clipboard" size={17} color={THEME.teal} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.quickCardTitle}>读剪贴板通知</Text>
              <Text style={styles.quickCardSub}>复制后一键排期</Text>
            </View>
          </Pressable>
        </View>

        {/* Upcoming Exam Countdown Strip */}
        {upcomingExamTasks.length > 0 ? (
          <View style={styles.sectionBlock}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>🎯 考试 / 答辩倒计时</Text>
              <Pressable
                onPress={() => {
                  setFocusTask(upcomingExamTasks[0]);
                  setFocusModalOpen(true);
                }}
              >
                <Text style={styles.sectionLink}>🍅 开始冲刺专注 ›</Text>
              </Pressable>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 10 }}
            >
              {upcomingExamTasks.map((ex) => {
                const diffMs = new Date(ex.dueAt).getTime() - now.getTime();
                const daysLeft = Math.max(
                  0,
                  Math.ceil(diffMs / (24 * 3600 * 1000))
                );
                return (
                  <Pressable
                    key={ex.id}
                    style={styles.examCard}
                    onPress={() => setSelectedTask(ex)}
                  >
                    <View style={styles.examDaysBox}>
                      <Text style={styles.examDaysNum}>{daysLeft}</Text>
                      <Text style={styles.examDaysUnit}>天</Text>
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.examTitle} numberOfLines={1}>
                        {ex.title}
                      </Text>
                      <Text style={styles.examSub} numberOfLines={1}>
                        {formatTaskTimeRange(ex.startAt, ex.dueAt)}
                        {ex.location ? ` · @${ex.location}` : ''}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        {/* Today's Classes Strip */}
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>
              🎒 今日课程 ({todayCourses.length})
            </Text>
            <Pressable onPress={() => setActiveTab('timetable')}>
              <Text style={styles.sectionLink}>完整周课表 ›</Text>
            </Pressable>
          </View>

          {courses.length === 0 ? (
            <Pressable
              style={styles.emptyCourseBanner}
              onPress={() => setActiveTab('timetable')}
            >
              <Ionicons
                name="camera-outline"
                size={20}
                color={THEME.primary}
              />
              <Text style={styles.emptyCourseText}>
                还没有导入课表，点此拍一张教务课表截图自动生成并开启课前提醒
              </Text>
            </Pressable>
          ) : todayCourses.length === 0 ? (
            <View style={styles.freeDayCard}>
              <Text style={styles.freeDayText}>
                ✨ 今天没有排课，正是消灭手头 DDL 的好时机！
              </Text>
            </View>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 10 }}
            >
              {todayCourses.map((item) => (
                <Pressable
                  key={item.course.id}
                  style={[
                    styles.todayCourseCard,
                    { borderLeftColor: item.course.colorTag },
                  ]}
                  onPress={() => {
                    setCampusMapQuery(item.course.classroom || item.course.name);
                    setCampusMapOpen(true);
                  }}
                >
                  <Text style={styles.courseTimeText}>
                    {item.startTime} - {item.endTime} ·{' '}
                    {hasCustomTime(item.course)
                      ? '自由日程'
                      : `第${item.course.startPeriod}-${item.course.endPeriod}节`}
                  </Text>
                  <Text style={styles.courseNameText} numberOfLines={1}>
                    {item.course.name}
                  </Text>
                  <View style={styles.courseRoomRow}>
                    <Ionicons
                      name="location"
                      size={12}
                      color={THEME.primary}
                    />
                    <Text style={styles.courseRoomText} numberOfLines={1}>
                      {item.course.classroom
                        ? item.course.classroom.replace(/^@+/, '')
                        : '未填教室'}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          )}
        </View>

        {/* Recent Voice/Quick Alarms Pill Strip */}
        {alarms.length > 0 ? (
          <View style={styles.alarmStrip}>
            <View style={styles.alarmStripLeft}>
              <Ionicons name="alarm" size={16} color={THEME.teal} />
              <Text style={styles.alarmStripText} numberOfLines={1}>
                最近闹钟：{String(alarms[0].hour).padStart(2, '0')}:
                {String(alarms[0].minute).padStart(2, '0')}「{alarms[0].label}」
              </Text>
            </View>
            <Pressable
              style={styles.alarmReBtn}
              onPress={() =>
                triggerImmediateAlarm(alarms[0], '快捷重设最近闹钟')
              }
            >
              <Text style={styles.alarmReBtnText}>再订一次</Text>
            </Pressable>
          </View>
        ) : null}

        {/* Plan Layout Mode Switcher */}
        {activeSections.length > 0 ? (
          <View style={styles.layoutBar}>
            <Text style={styles.sectionTitle}>📌 计划排期</Text>
            <View style={styles.layoutSegment}>
              {(
                [
                  { id: 'timeline', label: '时间流', icon: 'git-commit-outline' },
                  { id: 'board', label: '双列看板', icon: 'grid-outline' },
                  { id: 'focus', label: '头号冲刺', icon: 'flame-outline' },
                ] as const
              ).map((m) => {
                const active = planLayout === m.id;
                return (
                  <Pressable
                    key={m.id}
                    style={[
                      styles.layoutPill,
                      active && styles.layoutPillActive,
                    ]}
                    onPress={() => setPlanLayout(m.id)}
                  >
                    <Ionicons
                      name={m.icon}
                      size={12}
                      color={active ? '#FFFFFF' : THEME.textSecondary}
                    />
                    <Text
                      style={[
                        styles.layoutPillText,
                        active && styles.layoutPillTextActive,
                      ]}
                    >
                      {m.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* DDL Plan Views: Timeline / 2-Column Board / Focus Sprint */}
        {activeSections.length === 0 && completedItems.length === 0 ? (
          <View style={styles.emptyStateCard}>
            <View style={styles.emptyIconWrap}>
              <Ionicons
                name="sparkles-outline"
                size={28}
                color={THEME.primary}
              />
            </View>
            <Text style={styles.emptyTitle}>你的智能时间线已就绪</Text>
            <Text style={styles.emptyDesc}>
              平时收到微信/QQ群的作业通知截图、消息复制，或者按住底部语音说“明早7点半叫我抢课”，AI
              会自动帮你排成时间线并在变动时弹出对比确认卡片。
            </Text>
            <View style={styles.emptyBtnRow}>
              <Pressable
                style={styles.demoPrimaryBtn}
                onPress={() => runOfflineDemo('ddl_and_diff')}
              >
                <Text style={styles.demoPrimaryBtnText}>
                  🚀 免 Key 体验提取与变更对比
                </Text>
              </Pressable>
            </View>
          </View>
        ) : planLayout === 'board' ? (
          <View style={styles.boardGrid}>
            {flatActiveTasks.map((task) => {
              const badge = getCountdownBadge(task, now);
              const colors = URGENCY_COLORS[badge.urgency];
              return (
                <Pressable
                  key={task.id}
                  style={styles.boardCard}
                  onPress={() => setSelectedTask(task)}
                >
                  <View
                    style={[
                      styles.boardTopStripe,
                      { backgroundColor: colors.text },
                    ]}
                  />
                  <View style={styles.boardCardBody}>
                    <View style={styles.boardCardTopRow}>
                      <View
                        style={[
                          styles.countdownPill,
                          { backgroundColor: colors.bg },
                        ]}
                      >
                        <Text
                          style={[
                            styles.countdownText,
                            { color: colors.text },
                          ]}
                        >
                          {badge.label}
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => toggleTaskStatus(task.id)}
                        hitSlop={8}
                      >
                        <Ionicons
                          name="ellipse-outline"
                          size={20}
                          color={colors.text}
                        />
                      </Pressable>
                    </View>
                    <Text style={styles.boardCardTitle} numberOfLines={2}>
                      {task.title}
                    </Text>
                    <Text style={styles.boardCardDue} numberOfLines={1}>
                      {formatTaskTimeRange(task.startAt, task.dueAt)}
                    </Text>
                    {task.courseName ? (
                      <View style={styles.courseTag}>
                        <Text style={styles.courseTagText} numberOfLines={1}>
                          {task.courseName}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ) : planLayout === 'focus' && flatActiveTasks.length > 0 ? (
          <View style={styles.focusWrap}>
            {(() => {
              const topTask = flatActiveTasks[0];
              const badge = getCountdownBadge(topTask, now);
              const restTasks = flatActiveTasks.slice(1);
              return (
                <>
                  <ImageBackground
                    source={THEME.heroImage}
                    style={[
                      styles.focusHeroCard,
                      { backgroundColor: THEME.heroFallbackBg },
                    ]}
                    imageStyle={{ borderRadius: 20 }}
                    resizeMode="cover"
                  >
                    <View style={styles.focusHeroScrim}>
                      <View style={styles.focusTopRow}>
                        <View style={styles.focusTagPill}>
                          <Ionicons name="flame" size={13} color="#FDE047" />
                          <Text style={styles.focusTagText}>当前头号目标</Text>
                        </View>
                        <Text style={styles.focusCountdownBig}>
                          {badge.label}
                        </Text>
                      </View>
                      <Text style={styles.focusTitle} numberOfLines={2}>
                        {topTask.title}
                      </Text>
                      <Text style={styles.focusMeta}>
                        {topTask.startAt ? '时段：' : '截止：'}
                        {formatTaskTimeRange(topTask.startAt, topTask.dueAt)}
                        {topTask.courseName ? ` · ${topTask.courseName}` : ''}
                        {topTask.location ? ` · @${topTask.location}` : ''}
                      </Text>
                      <View style={styles.focusActionRow}>
                        <Pressable
                          style={styles.focusDoneBtn}
                          onPress={() => toggleTaskStatus(topTask.id)}
                        >
                          <Ionicons
                            name="checkmark-circle"
                            size={16}
                            color={THEME.primary}
                          />
                          <Text style={styles.focusDoneBtnText}>标记完成</Text>
                        </Pressable>
                        <Pressable
                          style={styles.focusDetailBtn}
                          onPress={() => setSelectedTask(topTask)}
                        >
                          <Text style={styles.focusDetailBtnText}>
                            查看详情 ›
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  </ImageBackground>

                  {restTasks.length > 0 ? (
                    <View style={styles.focusQueueCard}>
                      <Text style={styles.focusQueueHeader}>
                        接下来排队（{restTasks.length}）
                      </Text>
                      {restTasks.map((t) => {
                        const b = getCountdownBadge(t, now);
                        const c = URGENCY_COLORS[b.urgency];
                        return (
                          <Pressable
                            key={t.id}
                            style={styles.focusQueueRow}
                            onPress={() => setSelectedTask(t)}
                          >
                            <Pressable
                              onPress={() => toggleTaskStatus(t.id)}
                              hitSlop={8}
                            >
                              <Ionicons
                                name="ellipse-outline"
                                size={18}
                                color={c.text}
                              />
                            </Pressable>
                            <Text
                              style={styles.focusQueueTitle}
                              numberOfLines={1}
                            >
                              {t.title}
                            </Text>
                            <View
                              style={[
                                styles.countdownPill,
                                { backgroundColor: c.bg },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.countdownText,
                                  { color: c.text },
                                ]}
                              >
                                {b.label}
                              </Text>
                            </View>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : null}
                </>
              );
            })()}
          </View>
        ) : (
          activeSections.map((section) => (
            <View key={section.key} style={styles.timelineGroup}>
              <View style={styles.groupTitleRow}>
                <View
                  style={[
                    styles.groupDot,
                    { backgroundColor: section.accentColor },
                  ]}
                />
                <Text style={styles.groupTitleText}>{section.title}</Text>
                <Text style={styles.groupCountText}>{section.items.length}</Text>
              </View>

              <View
                style={[
                  styles.groupList,
                  styles.timelineRailWrap,
                  { borderLeftColor: `${section.accentColor}44` },
                ]}
              >
                {section.items.map((task) => {
                  const badge = getCountdownBadge(task, now);
                  const colors = URGENCY_COLORS[badge.urgency];

                  return (
                    <Pressable
                      key={task.id}
                      style={[
                        styles.taskCard,
                        {
                          borderLeftWidth: 3.5,
                          borderLeftColor:
                            task.priority === 'high'
                              ? THEME.danger
                              : task.priority === 'low'
                              ? THEME.teal
                              : THEME.primary,
                        },
                      ]}
                      onPress={() => setSelectedTask(task)}
                    >
                      <Pressable
                        style={styles.checkBtn}
                        onPress={() => toggleTaskStatus(task.id)}
                        hitSlop={10}
                      >
                        <Ionicons
                          name="ellipse-outline"
                          size={22}
                          color={
                            task.priority === 'high'
                              ? THEME.danger
                              : THEME.primary
                          }
                        />
                      </Pressable>

                      <View style={styles.taskMain}>
                        <View style={styles.taskTopLine}>
                          <Text style={styles.taskTitle} numberOfLines={2}>
                            {task.title}
                          </Text>
                          <View
                            style={[
                              styles.countdownPill,
                              { backgroundColor: colors.bg },
                            ]}
                          >
                            <Text
                              style={[
                                styles.countdownText,
                                { color: colors.text },
                              ]}
                            >
                              {badge.label}
                            </Text>
                          </View>
                        </View>

                        <View style={styles.metaRow}>
                          {task.startAt ? (
                            <View style={styles.checklistPill}>
                              <Text style={styles.checklistPillText}>时段</Text>
                            </View>
                          ) : null}
                          <Text style={styles.dueText}>
                            {formatTaskTimeRange(task.startAt, task.dueAt)}
                          </Text>
                          {task.revisionCount > 0 ? (
                            <View style={styles.revBadge}>
                              <Text style={styles.revBadgeText}>
                                已迭代 {task.revisionCount} 次
                              </Text>
                            </View>
                          ) : null}
                          {task.subtasks && task.subtasks.length > 0 ? (
                            <View style={styles.checklistPill}>
                              <Text style={styles.checklistPillText}>
                                ☑ {task.subtasks.filter((s) => s.done).length}/
                                {task.subtasks.length}
                              </Text>
                            </View>
                          ) : null}
                          {task.recurrence && task.recurrence !== 'none' ? (
                            <View style={styles.checklistPill}>
                              <Text style={styles.checklistPillText}>
                                🔁 {task.recurrence === 'daily' ? '每天' : '每周'}
                              </Text>
                            </View>
                          ) : null}
                        </View>

                        {task.courseName || task.location ? (
                          <View style={styles.tagsRow}>
                            {task.courseName ? (
                              <View style={styles.courseTag}>
                                <Text style={styles.courseTagText}>
                                  {task.courseName}
                                </Text>
                              </View>
                            ) : null}
                            {task.location ? (
                              <View style={styles.locTag}>
                                <Ionicons
                                  name="location-outline"
                                  size={11}
                                  color={THEME.textSecondary}
                                />
                                <Text
                                  style={styles.locTagText}
                                  numberOfLines={1}
                                >
                                  {task.location}
                                </Text>
                              </View>
                            ) : null}
                          </View>
                        ) : null}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))
        )}

        {/* Completed Collapsible Section */}
        {completedItems.length > 0 ? (
          <View style={{ marginTop: 8 }}>
            <Pressable
              style={styles.completedToggle}
              onPress={() => setShowCompleted((v) => !v)}
            >
              <Ionicons
                name={showCompleted ? 'chevron-down' : 'chevron-forward'}
                size={16}
                color={THEME.textSecondary}
              />
              <Text style={styles.completedToggleText}>
                已完成事项 ({completedItems.length})
              </Text>
            </Pressable>

            {showCompleted
              ? completedItems.map((task) => (
                  <Pressable
                    key={task.id}
                    style={[styles.taskCard, styles.taskCardDone]}
                    onPress={() => setSelectedTask(task)}
                  >
                    <Pressable
                      style={styles.checkBtn}
                      onPress={() => toggleTaskStatus(task.id)}
                      hitSlop={10}
                    >
                      <Ionicons
                        name="checkmark-circle"
                        size={22}
                        color={THEME.success}
                      />
                    </Pressable>
                    <View style={styles.taskMain}>
                      <Text style={styles.taskTitleDone}>{task.title}</Text>
                      <Text style={styles.dueText}>
                        {formatTaskTimeRange(task.startAt, task.dueAt)}
                      </Text>
                    </View>
                  </Pressable>
                ))
              : null}
          </View>
        ) : null}
      </ScrollView>

      <TaskDetailModal
        task={selectedTask}
        onClose={() => setSelectedTask(null)}
        onStartFocus={(t) => {
          setFocusTask(t);
          setFocusModalOpen(true);
        }}
      />

      <FocusTimerModal
        visible={focusModalOpen}
        task={focusTask}
        onClose={() => setFocusModalOpen(false)}
        onCompleteTask={(id) => void toggleTaskStatus(id)}
        onToast={showToast}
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
  heroCard: {
    marginHorizontal: 14,
    marginTop: 8,
    marginBottom: 10,
    backgroundColor: THEME.heroFallbackBg,
    borderRadius: 22,
    overflow: 'hidden',
    elevation: 5,
    shadowColor: '#0F172A',
    shadowOpacity: THEME.isDark ? 0.35 : 0.16,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
  },
  heroScrim: {
    backgroundColor: THEME.isDark
      ? 'rgba(9, 14, 26, 0.36)'
      : 'rgba(15, 23, 42, 0.24)',
    padding: 16,
    gap: 13,
  },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroDate: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.heroEyebrowColor,
    letterSpacing: 0.3,
  },
  heroTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#FFFFFF',
    marginTop: 2,
    letterSpacing: 0.2,
  },
  heroWeekBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(15, 23, 42, 0.32)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.24)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
  },
  heroWeekText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  heroStatsRow: {
    flexDirection: 'row',
    gap: 9,
  },
  heroStatTile: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.28)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 14,
    paddingVertical: 9,
    alignItems: 'center',
  },
  heroStatNum: {
    fontSize: 17,
    fontWeight: '800',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  heroStatLabel: {
    fontSize: 11,
    color: '#E0E7FF',
    marginTop: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 10,
  },
  dateSub: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  screenTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: THEME.textPrimary,
    marginTop: 2,
  },
  weekPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: THEME.primarySoft,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 12,
  },
  weekPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.primary,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 24,
    gap: 14,
  },
  quickCaptureRow: {
    flexDirection: 'row',
    gap: 10,
  },
  quickActionCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    backgroundColor: THEME.surface,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: THEME.border,
    elevation: THEME.isDark ? 0 : 2,
    shadowColor: '#0F172A',
    shadowOpacity: THEME.isDark ? 0 : 0.05,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  quickIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  quickCardTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  quickCardSub: {
    fontSize: 11,
    color: THEME.textMuted,
    marginTop: 1,
  },
  sectionBlock: {
    gap: 8,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  sectionLink: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.primary,
  },
  emptyCourseBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: THEME.surfaceAccent,
    padding: 12,
    borderRadius: 13,
  },
  emptyCourseText: {
    fontSize: 12,
    lineHeight: 17,
    color: THEME.primaryDark,
    flex: 1,
  },
  freeDayCard: {
    backgroundColor: THEME.surface,
    paddingVertical: 11,
    paddingHorizontal: 13,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  freeDayText: {
    fontSize: 12,
    color: THEME.textSecondary,
  },
  todayCourseCard: {
    width: 172,
    backgroundColor: THEME.surface,
    borderRadius: 14,
    padding: 11,
    borderWidth: 1,
    borderColor: THEME.border,
    borderLeftWidth: 4,
    gap: 4,
  },
  courseTimeText: {
    fontSize: 11,
    fontWeight: '600',
    color: THEME.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  courseNameText: {
    fontSize: 14,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  courseRoomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  courseRoomText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.primary,
  },
  alarmStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: THEME.tealSoft,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
  },
  alarmStripLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  alarmStripText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.teal,
    flex: 1,
  },
  alarmReBtn: {
    backgroundColor: THEME.surface,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  alarmReBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.teal,
  },
  emptyStateCard: {
    backgroundColor: THEME.surface,
    borderRadius: 18,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: THEME.border,
    marginTop: 4,
  },
  emptyIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: THEME.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: THEME.textPrimary,
    marginBottom: 6,
  },
  emptyDesc: {
    fontSize: 13,
    lineHeight: 19,
    color: THEME.textSecondary,
    textAlign: 'center',
    marginBottom: 14,
  },
  emptyBtnRow: {
    flexDirection: 'row',
    gap: 8,
  },
  demoPrimaryBtn: {
    backgroundColor: THEME.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  demoPrimaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  timelineGroup: {
    gap: 8,
  },
  groupTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  groupDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  groupTitleText: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  groupCountText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.textMuted,
  },
  groupList: {
    gap: 9,
  },
  taskCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: THEME.surface,
    borderRadius: 16,
    padding: 13,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 10,
    elevation: THEME.isDark ? 0 : 2,
    shadowColor: '#0F172A',
    shadowOpacity: THEME.isDark ? 0 : 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  taskCardDone: {
    opacity: 0.68,
    marginTop: 7,
  },
  checkBtn: {
    paddingTop: 1,
  },
  taskMain: {
    flex: 1,
    gap: 5,
  },
  taskTopLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  taskTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: THEME.textPrimary,
    flex: 1,
    lineHeight: 20,
  },
  taskTitleDone: {
    fontSize: 14,
    fontWeight: '600',
    color: THEME.textSecondary,
    textDecorationLine: 'line-through',
  },
  countdownPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  countdownText: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dueText: {
    fontSize: 12,
    color: THEME.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  revBadge: {
    backgroundColor: THEME.warningSoft,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  revBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: THEME.warning,
  },
  tagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  courseTag: {
    backgroundColor: THEME.surfaceAccent,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  courseTagText: {
    fontSize: 11,
    fontWeight: '600',
    color: THEME.primary,
  },
  locTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: THEME.bg,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    maxWidth: 190,
  },
  locTagText: {
    fontSize: 11,
    color: THEME.textSecondary,
  },
  completedToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
  },
  completedToggleText: {
    fontSize: 13,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  layoutBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    marginTop: 2,
  },
  layoutSegment: {
    flexDirection: 'row',
    backgroundColor: THEME.surface,
    borderRadius: 11,
    padding: 3,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 2,
  },
  layoutPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  layoutPillActive: {
    backgroundColor: THEME.primary,
  },
  layoutPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  layoutPillTextActive: {
    color: '#FFFFFF',
  },
  timelineRailWrap: {
    borderLeftWidth: 2,
    paddingLeft: 10,
    marginLeft: 4,
  },
  boardGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 14,
  },
  boardCard: {
    width: '48.3%',
    backgroundColor: THEME.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: THEME.border,
    overflow: 'hidden',
    elevation: 1,
  },
  boardTopStripe: {
    height: 4,
    width: '100%',
  },
  boardCardBody: {
    padding: 11,
    gap: 7,
  },
  boardCardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  boardCardTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.textPrimary,
    lineHeight: 18,
    minHeight: 36,
  },
  boardCardDue: {
    fontSize: 11,
    color: THEME.textSecondary,
  },
  focusWrap: {
    gap: 12,
    marginBottom: 14,
  },
  focusHeroCard: {
    borderRadius: 20,
    overflow: 'hidden',
    elevation: 4,
  },
  focusHeroScrim: {
    backgroundColor: 'rgba(15, 23, 42, 0.42)',
    padding: 16,
    gap: 10,
  },
  focusTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  focusTagPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 99,
  },
  focusTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  focusCountdownBig: {
    fontSize: 15,
    fontWeight: '900',
    color: '#FEF08A',
  },
  focusTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#FFFFFF',
    lineHeight: 27,
  },
  focusMeta: {
    fontSize: 12,
    color: '#E2E8F0',
  },
  focusActionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  focusDoneBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    paddingVertical: 10,
    borderRadius: 12,
  },
  focusDoneBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: THEME.primary,
  },
  focusDetailBtn: {
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  focusDetailBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  focusQueueCard: {
    backgroundColor: THEME.surface,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 8,
  },
  focusQueueHeader: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  focusQueueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 5,
    borderTopWidth: 1,
    borderTopColor: THEME.border,
  },
  focusQueueTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: THEME.textPrimary,
  },
  examCard: {
    width: 215,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: THEME.surface,
    borderRadius: 15,
    padding: 11,
    borderWidth: 1,
    borderColor: THEME.dangerSoft,
    borderLeftWidth: 4,
    borderLeftColor: THEME.danger,
  },
  examDaysBox: {
    flexDirection: 'row',
    alignItems: 'baseline',
    backgroundColor: THEME.dangerSoft,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 10,
  },
  examDaysNum: {
    fontSize: 20,
    fontWeight: '900',
    color: THEME.danger,
  },
  examDaysUnit: {
    fontSize: 10,
    fontWeight: '700',
    color: THEME.danger,
    marginLeft: 1,
  },
  examTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  examSub: {
    fontSize: 11,
    color: THEME.textSecondary,
  },
  checklistPill: {
    backgroundColor: THEME.surfaceSubtle,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  checklistPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: THEME.primary,
  },
});
}
