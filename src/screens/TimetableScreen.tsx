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
import { THEME } from '../theme/palette.ts';
import { useAppStore } from '../store/AppContext.tsx';
import type { CourseItem } from '../domain/types.ts';
import {
  formatActiveWeeks,
  getCurrentAcademicWeek,
  getIsoWeekday,
  parseWeekExpression,
  pickCourseColor,
} from '../domain/timetableMath.ts';
import { prepareImagesForAI } from '../services/imagePrepareService.ts';

const DAY_HEADERS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const ROW_HEIGHT = 54;

export function TimetableScreen() {
  const {
    courses,
    semester,
    submitToAI,
    runOfflineDemo,
    saveSingleCourse,
    removeCourse,
    setActiveTab,
    showToast,
  } = useAppStore();

  const actualCurrentWeek = useMemo(() => {
    if (!semester) return 1;
    return Math.max(1, getCurrentAcademicWeek(new Date(), semester.firstMondayDate));
  }, [semester]);

  const [viewingWeek, setViewingWeek] = useState(actualCurrentWeek);
  const [editingCourse, setEditingCourse] = useState<CourseItem | null>(null);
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
          quality: 0.72,
          base64: false,
        })
      : await ImagePicker.launchImageLibraryAsync({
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
            `✂️ 检测到长课表截图，已自动切分为 ${prepared.imagesBase64.length} 段高清图识别中...`
          );
        }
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

  const openNewCourseEditor = (dayOfWeek = 1, startPeriod = 1) => {
    if (!semester) return;
    const blank: CourseItem = {
      id: `course_${Date.now()}`,
      semesterId: semester.id,
      name: '',
      teacher: '',
      classroom: '',
      dayOfWeek,
      startPeriod,
      endPeriod: Math.min(12, startPeriod + 1),
      activeWeeks: Array.from({ length: 16 }, (_, i) => i + 1),
      weekLabel: '1-16周',
      colorTag: '#4F46E5',
      notes: '',
    };
    setWeekExprInput('1-16周');
    setEditingCourse(blank);
  };

  const openExistingCourseEditor = (course: CourseItem) => {
    setWeekExprInput(course.weekLabel || formatActiveWeeks(course.activeWeeks));
    setEditingCourse({ ...course });
  };

  const handleSaveCourseModal = async () => {
    if (!editingCourse || !editingCourse.name.trim()) {
      showToast('请填写课程名称');
      return;
    }
    const parsedWeeks = parseWeekExpression(
      weekExprInput,
      semester?.totalWeeks ?? 20
    );
    await saveSingleCourse({
      ...editingCourse,
      name: editingCourse.name.trim(),
      activeWeeks: parsedWeeks,
      weekLabel: weekExprInput.trim() || formatActiveWeeks(parsedWeeks),
      colorTag: editingCourse.name
        ? pickCourseColor(editingCourse.name.trim())
        : editingCourse.colorTag,
    });
    setEditingCourse(null);
  };

  const periods = semester?.bellSchedule ?? [];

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
          <Pressable onPress={() => setViewingWeek(actualCurrentWeek)}>
            <Text style={styles.weekTitle}>
              第 {viewingWeek} 周
              {viewingWeek === actualCurrentWeek ? ' (本周)' : ' (点此回本周)'}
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

      {/* Weekday Header Row */}
      <View style={styles.dayHeaderBar}>
        <View style={styles.leftAxisCorner}>
          <Text style={styles.cornerText}>节次</Text>
        </View>
        {DAY_HEADERS.map((label, idx) => {
          const isToday =
            viewingWeek === actualCurrentWeek && idx + 1 === todayIsoDay;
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
            </View>
          );
        })}
      </View>

      {/* 12-Period Scrollable Timetable Grid */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 20 }}
      >
        <View style={styles.gridBody}>
          {/* Left Period & Bell Time Axis */}
          <View style={styles.leftAxisCol}>
            {Array.from({ length: 12 }, (_, idx) => {
              const pNum = idx + 1;
              const bell = periods.find((b) => b.period === pNum);
              return (
                <View key={pNum} style={styles.axisCell}>
                  <Text style={styles.axisPeriodNum}>{pNum}</Text>
                  <Text style={styles.axisBellText}>
                    {bell?.startTime ?? ''}
                  </Text>
                </View>
              );
            })}
          </View>

          {/* 7 Weekday Columns */}
          {DAY_HEADERS.map((_, colIdx) => {
            const isoDay = colIdx + 1;
            const dayCourses = courses.filter((c) => c.dayOfWeek === isoDay);

            // Prefer active courses in viewingWeek when two courses share a slot (e.g. odd vs even week)
            const sortedForRender = [...dayCourses].sort((a, b) => {
              const aActive = a.activeWeeks.includes(viewingWeek) ? 1 : 0;
              const bActive = b.activeWeeks.includes(viewingWeek) ? 1 : 0;
              return aActive - bActive;
            });

            return (
              <View key={`col_${isoDay}`} style={styles.dayColumn}>
                {/* Background faint grid cells */}
                {Array.from({ length: 12 }, (__, rIdx) => (
                  <Pressable
                    key={`cell_${isoDay}_${rIdx}`}
                    style={styles.bgGridCell}
                    onLongPress={() => openNewCourseEditor(isoDay, rIdx + 1)}
                  />
                ))}

                {/* Positioned Course Blocks */}
                {sortedForRender.map((course) => {
                  const isActive = course.activeWeeks.includes(viewingWeek);
                  const top = (course.startPeriod - 1) * ROW_HEIGHT + 2;
                  const span = Math.max(
                    1,
                    course.endPeriod - course.startPeriod + 1
                  );
                  const height = span * ROW_HEIGHT - 4;

                  return (
                    <Pressable
                      key={course.id}
                      style={[
                        styles.courseBlock,
                        {
                          top,
                          height,
                          backgroundColor: isActive
                            ? `${course.colorTag}1C`
                            : '#F1F5F9',
                          borderLeftWidth: 3.5,
                          borderLeftColor: isActive
                            ? course.colorTag
                            : '#CBD5E1',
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
                        numberOfLines={3}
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
                          numberOfLines={2}
                        >
                          @{course.classroom}
                        </Text>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            );
          })}
        </View>
      </ScrollView>

      {/* Course Edit / Manual Add Modal */}
      <Modal
        visible={Boolean(editingCourse)}
        animationType="slide"
        transparent
        onRequestClose={() => setEditingCourse(null)}
      >
        <View style={styles.modalBackdrop}>
          {editingCourse ? (
            <View style={styles.modalSheet}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>编辑课程详情</Text>
                <Pressable onPress={() => setEditingCourse(null)}>
                  <Ionicons name="close" size={22} color={THEME.textSecondary} />
                </Pressable>
              </View>

              <Text style={styles.label}>课程名称</Text>
              <TextInput
                style={styles.input}
                value={editingCourse.name}
                onChangeText={(v) =>
                  setEditingCourse({ ...editingCourse, name: v })
                }
                placeholder="例如：高等数学A"
              />

              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>上课教室</Text>
                  <TextInput
                    style={styles.input}
                    value={editingCourse.classroom}
                    onChangeText={(v) =>
                      setEditingCourse({ ...editingCourse, classroom: v })
                    }
                    placeholder="如：教三-201"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>任课教师</Text>
                  <TextInput
                    style={styles.input}
                    value={editingCourse.teacher}
                    onChangeText={(v) =>
                      setEditingCourse({ ...editingCourse, teacher: v })
                    }
                    placeholder="选填"
                  />
                </View>
              </View>

              <Text style={styles.label}>上课星期</Text>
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

              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>开始节次 (1-12)</Text>
                  <TextInput
                    style={styles.input}
                    keyboardType="number-pad"
                    value={String(editingCourse.startPeriod)}
                    onChangeText={(v) => {
                      const n = Math.min(12, Math.max(1, Number(v) || 1));
                      setEditingCourse({
                        ...editingCourse,
                        startPeriod: n,
                        endPeriod: Math.max(n, editingCourse.endPeriod),
                      });
                    }}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>结束节次 (1-12)</Text>
                  <TextInput
                    style={styles.input}
                    keyboardType="number-pad"
                    value={String(editingCourse.endPeriod)}
                    onChangeText={(v) => {
                      const n = Math.min(
                        12,
                        Math.max(editingCourse.startPeriod, Number(v) || 1)
                      );
                      setEditingCourse({ ...editingCourse, endPeriod: n });
                    }}
                  />
                </View>
              </View>

              <Text style={styles.label}>
                上课周次（支持：1-16周、1-15单周、2-16双周、1-5,8-12周）
              </Text>
              <TextInput
                style={styles.input}
                value={weekExprInput}
                onChangeText={setWeekExprInput}
              />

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
                  <Text style={styles.saveCourseText}>保存课程</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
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
    width: 40,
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
    width: 40,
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
  courseBlock: {
    position: 'absolute',
    left: 1.5,
    right: 1.5,
    borderRadius: 8,
    paddingHorizontal: 3,
    paddingVertical: 4,
    overflow: 'hidden',
    justifyContent: 'space-between',
  },
  blockTitle: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FFFFFF',
    lineHeight: 13,
  },
  blockRoom: {
    fontSize: 9,
    fontWeight: '600',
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
});
