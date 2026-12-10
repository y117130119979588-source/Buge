import React, { useMemo, useState } from 'react';
import {
  Alert,
  ImageBackground,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { type ThemePalette } from '../theme/palette.ts';
import { useTheme } from '../theme/ThemeContext.tsx';
import { useAppStore } from '../store/AppContext.tsx';
import type { ResourceSourceType, StudyResource } from '../domain/types.ts';
import {
  buildSemesterPresets,
  classifyResourcePreview,
  getResourceSemesterLabel,
  inferSemesterLabel,
  parseTagsInput,
} from '../domain/resourceClassifier.ts';
import { ResourceViewerModal } from '../components/ResourceViewerModal.tsx';

const PRESET_TAGS = ['PPT课件', '考试真题', '复习重点', '课堂板书', '实验资料', '笔记'];

function inferSubjectAndTags(
  title: string,
  courseNames: string[],
  sourceType: ResourceSourceType
): { subject: string; tags: string[] } {
  const lower = title.toLowerCase();
  let matchedSubject = '';

  for (const name of courseNames) {
    const clean = name.replace(/[（(].*?[）)]/g, '').trim();
    if (!clean) continue;
    if (
      lower.includes(clean.toLowerCase()) ||
      (clean.length >= 2 && lower.includes(clean.slice(0, 2).toLowerCase()))
    ) {
      matchedSubject = name;
      break;
    }
  }

  if (!matchedSubject) {
    const commonMap: Array<[RegExp, string]> = [
      [/高数|微积分|线代|概率/i, '数学类'],
      [/大物|物理|力学|电磁/i, '大学物理'],
      [/英语|四级|六级|cet|ielts|托福/i, '英语外语'],
      [/数据结构|算法|计网|操作系统|python|java|c\+\+/i, '计算机专业'],
      [/马原|毛概|思修|近代史|习概|形策/i, '思政通识'],
    ];
    for (const [re, subj] of commonMap) {
      if (re.test(title)) {
        matchedSubject = subj;
        break;
      }
    }
  }

  const tags: string[] = [];
  if (sourceType === 'google_drive') tags.push('Google Drive');
  if (sourceType === 'wechat_local') tags.push('微信/本地文件');
  if (/ppt|pptx|课件|讲义/i.test(title)) tags.push('PPT课件');
  if (/真题|试卷|期末|期中|题库/i.test(title)) tags.push('考试真题');
  if (/复习|重点|总结|提纲|笔记/i.test(title)) tags.push('复习重点');
  if (/实验|报告/i.test(title)) tags.push('实验资料');
  if (/\.pdf$/i.test(title)) tags.push('PDF');

  return {
    subject: matchedSubject || '通用复习资料',
    tags: Array.from(new Set(tags)).slice(0, 3),
  };
}

export function ResourcesScreen() {
  const { theme: THEME } = useTheme();
  const styles = useMemo(() => createStyles(THEME), [THEME]);
  const {
    courses,
    semester,
    resources,
    addStudyResource,
    updateStudyResource,
    archiveResourcesToSemester,
    removeStudyResource,
    showToast,
  } = useAppStore();

  const currentSemesterLabel = useMemo(
    () => inferSemesterLabel(semester?.firstMondayDate),
    [semester?.firstMondayDate]
  );
  const semesterPresets = useMemo(
    () => buildSemesterPresets(currentSemesterLabel),
    [currentSemesterLabel]
  );

  const [selectedSemester, setSelectedSemester] = useState('全部学期');
  const [selectedSubject, setSelectedSubject] = useState('全部');
  const [searchQuery, setSearchQuery] = useState('');
  const [driveModalOpen, setDriveModalOpen] = useState(false);

  // Batch archive to semester modal
  const [archiveModalOpen, setArchiveModalOpen] = useState(false);
  const [archiveTargetSemester, setArchiveTargetSemester] = useState('');

  // In-app viewer state
  const [viewingResourceId, setViewingResourceId] = useState<string | null>(null);

  // Edit resource modal state
  const [editingResource, setEditingResource] = useState<StudyResource | null>(
    null
  );
  const [editTitle, setEditTitle] = useState('');
  const [editSubject, setEditSubject] = useState('');
  const [editSemester, setEditSemester] = useState('');
  const [editTagsText, setEditTagsText] = useState('');
  const [editNotes, setEditNotes] = useState('');

  // Add Google Drive / Link modal state
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkSubject, setLinkSubject] = useState('');
  const [linkSemester, setLinkSemester] = useState('');
  const [linkNotes, setLinkNotes] = useState('');

  const knownCourseNames = useMemo(
    () => Array.from(new Set(courses.map((c) => c.name).filter(Boolean))),
    [courses]
  );

  const semesterStats = useMemo(() => {
    const counts = new Map<string, number>();
    counts.set(currentSemesterLabel, 0);
    for (const r of resources) {
      const sem = getResourceSemesterLabel(r, semester?.firstMondayDate);
      counts.set(sem, (counts.get(sem) ?? 0) + 1);
    }
    const list = Array.from(counts.entries()).sort((a, b) => {
      if (a[0] === currentSemesterLabel) return -1;
      if (b[0] === currentSemesterLabel) return 1;
      return b[0].localeCompare(a[0]);
    });
    return list;
  }, [currentSemesterLabel, resources, semester?.firstMondayDate]);

  const resourcesInSemester = useMemo(() => {
    if (selectedSemester === '全部学期') return resources;
    return resources.filter(
      (r) =>
        getResourceSemesterLabel(r, semester?.firstMondayDate) ===
        selectedSemester
    );
  }, [resources, selectedSemester, semester?.firstMondayDate]);

  const subjectPills = useMemo(() => {
    const set = new Set<string>(['全部']);
    resourcesInSemester.forEach((r) => set.add(r.subject));
    if (
      selectedSemester === '全部学期' ||
      selectedSemester === currentSemesterLabel
    ) {
      knownCourseNames.forEach((n) => set.add(n));
    }
    return Array.from(set);
  }, [
    currentSemesterLabel,
    knownCourseNames,
    resourcesInSemester,
    selectedSemester,
  ]);

  const filteredResources = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return resourcesInSemester.filter((item) => {
      if (selectedSubject !== '全部' && item.subject !== selectedSubject) {
        return false;
      }
      if (!q) return true;
      const sem = getResourceSemesterLabel(item, semester?.firstMondayDate);
      return (
        item.title.toLowerCase().includes(q) ||
        item.subject.toLowerCase().includes(q) ||
        sem.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q)) ||
        item.notes.toLowerCase().includes(q)
      );
    });
  }, [
    resourcesInSemester,
    searchQuery,
    selectedSubject,
    semester?.firstMondayDate,
  ]);

  const viewingResource = useMemo(
    () => resources.find((r) => r.id === viewingResourceId) ?? null,
    [resources, viewingResourceId]
  );

  const siblingImages = useMemo(
    () =>
      filteredResources.filter(
        (item) => classifyResourcePreview(item) === 'image'
      ),
    [filteredResources]
  );

  const openEditModal = (item: StudyResource) => {
    setEditingResource(item);
    setEditTitle(item.title);
    setEditSubject(item.subject);
    setEditSemester(getResourceSemesterLabel(item, semester?.firstMondayDate));
    setEditTagsText(item.tags.join(', '));
    setEditNotes(item.notes);
  };

  const handleSaveEdit = async () => {
    if (!editingResource) return;
    const nextTitle = editTitle.trim() || editingResource.title;
    const nextSubject = editSubject.trim() || '通用复习资料';
    const nextSemester = editSemester.trim() || currentSemesterLabel;
    const nextTags = parseTagsInput(editTagsText);
    await updateStudyResource({
      ...editingResource,
      title: nextTitle,
      subject: nextSubject,
      semesterLabel: nextSemester,
      tags: nextTags,
      notes: editNotes.trim(),
    });
    setEditingResource(null);
  };

  const handleBatchArchiveToSemester = async () => {
    const targetSem = archiveTargetSemester.trim();
    if (!targetSem) {
      showToast('请选择或输入要归档的目标学期名称');
      return;
    }
    const ids = filteredResources.map((r) => r.id);
    if (ids.length === 0) {
      showToast('当前列表没有可归档的资料');
      return;
    }
    await archiveResourcesToSemester(ids, targetSem);
    setSelectedSemester(targetSem);
    setArchiveModalOpen(false);
  };

  const handleConfirmDelete = (item: StudyResource) => {
    Alert.alert(
      '删除资料',
      `确定移除「${item.title}」吗？${
        item.sourceType === 'wechat_local'
          ? '\n（将同时清理 App 资料库中保存的本地副本）'
          : ''
      }`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '删除',
          style: 'destructive',
          onPress: () => {
            if (viewingResourceId === item.id) {
              setViewingResourceId(null);
            }
            void removeStudyResource(item.id);
          },
        },
      ]
    );
  };

  const handleImportPhotos = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        showToast('需要相册权限才能导入板书或笔记照片');
        return;
      }
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        quality: 0.92,
      });
      if (picked.canceled || !picked.assets || picked.assets.length === 0) {
        return;
      }

      const vaultDir = new Directory(Paths.document, 'study_vault');
      if (!vaultDir.exists) {
        vaultDir.create({ intermediates: true, idempotent: true });
      }

      const defaultSubj =
        selectedSubject !== '全部' ? selectedSubject : '通用复习资料';
      const dateStr = new Date().toISOString().slice(0, 10);

      for (let idx = 0; idx < picked.assets.length; idx++) {
        const asset = picked.assets[idx];
        const rawName =
          asset.fileName ||
          `课堂板书_${dateStr}_${idx + 1}.jpg`;
        const safeName = `${Date.now()}_${idx}_${rawName.replace(/[^\w.\-\u4e00-\u9fa5]/g, '_')}`;
        let finalUri = asset.uri;
        try {
          const src = new File(asset.uri);
          const dest = new File(vaultDir, safeName);
          await src.copy(dest);
          finalUri = dest.uri;
        } catch {
          // Keep original URI if copy fails
        }

        const inferred = inferSubjectAndTags(
          rawName,
          knownCourseNames,
          'wechat_local'
        );
        const subject =
          selectedSubject !== '全部'
            ? defaultSubj
            : inferred.subject;

        await addStudyResource({
          title: rawName,
          subject,
          semesterLabel:
            selectedSemester !== '全部学期'
              ? selectedSemester
              : currentSemesterLabel,
          sourceType: 'wechat_local',
          uriOrUrl: finalUri,
          mimeType: asset.mimeType || 'image/jpeg',
          tags: Array.from(new Set(['课堂板书', '图片笔记', ...inferred.tags])).slice(
            0,
            3
          ),
          notes: '从手机相册导入，可在资料库直接左右翻看',
        });
      }
    } catch (err) {
      showToast(
        `导入图片失败：${err instanceof Error ? err.message : '请重试'}`
      );
    }
  };

  const handleImportWeChatFile = async () => {
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets || picked.assets.length === 0) {
        return;
      }

      const vaultDir = new Directory(Paths.document, 'study_vault');
      if (!vaultDir.exists) {
        vaultDir.create({ intermediates: true, idempotent: true });
      }

      for (const asset of picked.assets) {
        const safeName = `${Date.now()}_${asset.name.replace(/[^\w.\-\u4e00-\u9fa5]/g, '_')}`;
        let finalUri = asset.uri;
        try {
          const src = new File(asset.uri);
          const dest = new File(vaultDir, safeName);
          await src.copy(dest);
          finalUri = dest.uri;
        } catch {
          // Keep original cached URI if direct copy isn't permitted
        }

        const inferred = inferSubjectAndTags(
          asset.name,
          knownCourseNames,
          'wechat_local'
        );
        const subject =
          selectedSubject !== '全部' && inferred.subject === '通用复习资料'
            ? selectedSubject
            : inferred.subject;
        await addStudyResource({
          title: asset.name,
          subject,
          semesterLabel:
            selectedSemester !== '全部学期'
              ? selectedSemester
              : currentSemesterLabel,
          sourceType: 'wechat_local',
          uriOrUrl: finalUri,
          mimeType: asset.mimeType || 'application/octet-stream',
          tags: inferred.tags,
          notes: '已归档至手机本地资料库',
        });
      }
    } catch (err) {
      showToast(
        `导入文件失败：${err instanceof Error ? err.message : '请重试'}`
      );
    }
  };

  const handleSaveDriveLink = async () => {
    const url = linkUrl.trim();
    if (!url) {
      showToast('请粘贴 Google Drive 分享链接或网页资料地址');
      return;
    }
    const isDrive = /drive\.google\.com|docs\.google\.com/i.test(url);
    const title =
      linkTitle.trim() ||
      (isDrive ? 'Google Drive 学科复习文件夹' : '在线学习资料链接');
    const inferred = inferSubjectAndTags(
      title,
      knownCourseNames,
      isDrive ? 'google_drive' : 'web_link'
    );

    await addStudyResource({
      title,
      subject: linkSubject.trim() || inferred.subject,
      semesterLabel:
        linkSemester.trim() ||
        (selectedSemester !== '全部学期'
          ? selectedSemester
          : currentSemesterLabel),
      sourceType: isDrive ? 'google_drive' : 'web_link',
      uriOrUrl: url.startsWith('http') ? url : `https://${url}`,
      mimeType: 'text/uri-list',
      tags: inferred.tags,
      notes: linkNotes.trim(),
    });

    setLinkTitle('');
    setLinkUrl('');
    setLinkSubject('');
    setLinkSemester('');
    setLinkNotes('');
    setDriveModalOpen(false);
  };

  const handleOpenResource = (item: StudyResource) => {
    setViewingResourceId(item.id);
  };

  const getFileVisual = (item: StudyResource) => {
    const kind = classifyResourcePreview(item);
    if (item.sourceType === 'google_drive') {
      return {
        icon: 'logo-google' as const,
        bg: '#DCFCE7',
        color: '#15803D',
        badge: '内置网页',
      };
    }
    if (kind === 'image') {
      return {
        icon: 'image' as const,
        bg: '#F3E8FF',
        color: '#7C3AED',
        badge: '直接翻图',
      };
    }
    if (kind === 'pdf') {
      return {
        icon: 'document-text' as const,
        bg: '#FEE2E2',
        color: '#DC2626',
        badge: '内置阅读',
      };
    }
    if (kind === 'text') {
      return {
        icon: 'reader' as const,
        bg: '#CCFBF1',
        color: '#0F766E',
        badge: '内置阅读',
      };
    }
    if (/\.(ppt|pptx)$/i.test(item.title)) {
      return {
        icon: 'easel' as const,
        bg: '#FFEDD5',
        color: '#EA580C',
        badge: '外部打开',
      };
    }
    if (/\.(doc|docx)$/i.test(item.title)) {
      return {
        icon: 'document' as const,
        bg: '#DBEAFE',
        color: '#2563EB',
        badge: '外部打开',
      };
    }
    if (kind === 'web') {
      return {
        icon: 'globe-outline' as const,
        bg: '#E0F2FE',
        color: '#0284C7',
        badge: '内置网页',
      };
    }
    return {
      icon: 'folder-open' as const,
      bg: THEME.primarySoft,
      color: THEME.primary,
      badge: '本地文件',
    };
  };

  return (
    <View style={styles.container}>
      {/* Theme Hero Header Card */}
      <ImageBackground
        source={THEME.heroImage}
        style={styles.heroCard}
        imageStyle={{ borderRadius: 20 }}
        resizeMode="cover"
      >
        <View style={styles.heroTopRow}>
          <View>
            <Text style={styles.heroEyebrow}>STUDY VAULT</Text>
            <Text style={styles.heroTitle}>学科复习资料库</Text>
          </View>
          <View style={styles.heroCountBadge}>
            <Text style={styles.heroCountText}>{resources.length} 份资料</Text>
          </View>
        </View>
        <Text style={styles.heroSub}>
          资料原文件直接保存在手机本地，PDF、课堂板书照片与文本笔记点开即可在 App 内直接翻阅！
        </Text>

        <View style={styles.heroBtnRow}>
          <Pressable
            style={styles.heroBtnPrimary}
            onPress={handleImportWeChatFile}
          >
            <Ionicons name="document-attach" size={15} color={THEME.primary} />
            <Text style={styles.heroBtnPrimaryText}>导入文件</Text>
          </Pressable>
          <Pressable
            style={styles.heroBtnGhost}
            onPress={handleImportPhotos}
          >
            <Ionicons name="images-outline" size={15} color="#FFFFFF" />
            <Text style={styles.heroBtnGhostText}>导入板书图</Text>
          </Pressable>
          <Pressable
            style={styles.heroBtnGhost}
            onPress={() => setDriveModalOpen(true)}
          >
            <Ionicons name="link-outline" size={15} color="#FFFFFF" />
            <Text style={styles.heroBtnGhostText}>存网页链接</Text>
          </Pressable>
        </View>
      </ImageBackground>

      {/* Search + Subject Filter Pills */}
      <View style={styles.searchWrap}>
        <Ionicons name="search" size={16} color={THEME.textMuted} />
        <TextInput
          style={styles.searchInput}
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="搜索学科、真题、PPT 或文件名..."
          placeholderTextColor={THEME.textMuted}
        />
        {searchQuery ? (
          <Pressable onPress={() => setSearchQuery('')}>
            <Ionicons name="close-circle" size={16} color={THEME.textMuted} />
          </Pressable>
        ) : null}
      </View>

      {/* Semester Archive Filter Bar */}
      <View style={styles.semesterBarRow}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.semesterPillRow}
          style={{ flex: 1 }}
        >
          <Pressable
            style={[
              styles.semesterPill,
              selectedSemester === '全部学期' && styles.semesterPillActive,
            ]}
            onPress={() => {
              setSelectedSemester('全部学期');
              setSelectedSubject('全部');
            }}
          >
            <Ionicons
              name="school-outline"
              size={13}
              color={
                selectedSemester === '全部学期' ? '#FFFFFF' : THEME.primary
              }
            />
            <Text
              style={[
                styles.semesterPillText,
                selectedSemester === '全部学期' &&
                  styles.semesterPillTextActive,
              ]}
            >
              全部学期 ({resources.length})
            </Text>
          </Pressable>

          {semesterStats.map(([sem, count]) => {
            const active = selectedSemester === sem;
            return (
              <Pressable
                key={sem}
                style={[
                  styles.semesterPill,
                  active && styles.semesterPillActive,
                ]}
                onPress={() => {
                  setSelectedSemester(sem);
                  setSelectedSubject('全部');
                }}
              >
                <Text
                  style={[
                    styles.semesterPillText,
                    active && styles.semesterPillTextActive,
                  ]}
                >
                  {sem} ({count})
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {filteredResources.length > 0 ? (
          <Pressable
            style={styles.archiveActionBtn}
            onPress={() => {
              setArchiveTargetSemester(
                selectedSemester !== '全部学期'
                  ? selectedSemester
                  : currentSemesterLabel
              );
              setArchiveModalOpen(true);
            }}
          >
            <Ionicons name="archive-outline" size={14} color={THEME.primary} />
            <Text style={styles.archiveActionText}>归档学期</Text>
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.pillScroll}
        contentContainerStyle={styles.pillRow}
      >
        {subjectPills.map((subj) => {
          const active = selectedSubject === subj;
          return (
            <Pressable
              key={subj}
              style={[styles.subjectPill, active && styles.subjectPillActive]}
              onPress={() => setSelectedSubject(subj)}
            >
              <Text
                style={[
                  styles.subjectPillText,
                  active && styles.subjectPillTextActive,
                ]}
              >
                {subj}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Resource Cards List */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
      >
        {filteredResources.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons
              name="library-outline"
              size={34}
              color={THEME.primary}
              style={{ marginBottom: 8 }}
            />
            <Text style={styles.emptyTitle}>还没有归档的复习资料</Text>
            <Text style={styles.emptyDesc}>
              点上方「导入微信/本地文件」可以直接选中手机里从微信下载的各科 PDF/PPT（通常在
              Download/WeiXin 目录），系统会根据你的课表自动按学科分类！
            </Text>
          </View>
        ) : (
          filteredResources.map((item) => {
            const vis = getFileVisual(item);
            return (
              <Pressable
                key={item.id}
                style={styles.resourceCard}
                onPress={() => handleOpenResource(item)}
              >
                <View style={[styles.fileIconBox, { backgroundColor: vis.bg }]}>
                  <Ionicons name={vis.icon} size={20} color={vis.color} />
                </View>

                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={styles.resTitle} numberOfLines={2}>
                    {item.title}
                  </Text>
                  <View style={styles.resTagsRow}>
                    <View style={styles.semTag}>
                      <Text style={styles.semTagText}>
                        🎓 {getResourceSemesterLabel(item, semester?.firstMondayDate)}
                      </Text>
                    </View>
                    <View style={styles.subjTag}>
                      <Text style={styles.subjTagText}>{item.subject}</Text>
                    </View>
                    <View style={styles.previewBadge}>
                      <Text style={styles.previewBadgeText}>{vis.badge}</Text>
                    </View>
                    {item.tags.map((t) => (
                      <View key={t} style={styles.miniTag}>
                        <Text style={styles.miniTagText}>{t}</Text>
                      </View>
                    ))}
                  </View>
                  {item.notes ? (
                    <Text style={styles.resNotes} numberOfLines={1}>
                      {item.notes}
                    </Text>
                  ) : null}
                </View>

                <View style={styles.cardActionsCol}>
                  <Pressable
                    onPress={() => openEditModal(item)}
                    hitSlop={8}
                    style={{ padding: 4 }}
                  >
                    <Ionicons
                      name="create-outline"
                      size={17}
                      color={THEME.primary}
                    />
                  </Pressable>
                  <Pressable
                    onPress={() => handleConfirmDelete(item)}
                    hitSlop={8}
                    style={{ padding: 4 }}
                  >
                    <Ionicons
                      name="trash-outline"
                      size={17}
                      color={THEME.textMuted}
                    />
                  </Pressable>
                </View>
              </Pressable>
            );
          })
        )}
      </ScrollView>

      {/* Mount Google Drive Link Modal */}
      <Modal
        visible={driveModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setDriveModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>☁️ 挂载 Google Drive 资料</Text>
              <Pressable onPress={() => setDriveModalOpen(false)}>
                <Ionicons name="close" size={22} color={THEME.textSecondary} />
              </Pressable>
            </View>

            <Text style={styles.label}>资料名称</Text>
            <TextInput
              style={styles.input}
              value={linkTitle}
              onChangeText={setLinkTitle}
              placeholder="如：高等数学期末历年真题合集"
              placeholderTextColor={THEME.textMuted}
            />

            <Text style={styles.label}>Google Drive 分享链接 / 网页地址</Text>
            <TextInput
              style={styles.input}
              value={linkUrl}
              onChangeText={setLinkUrl}
              placeholder="https://drive.google.com/drive/folders/..."
              placeholderTextColor={THEME.textMuted}
              autoCapitalize="none"
            />

            <Text style={styles.label}>所属学科（留空将自动按标题归类）</Text>
            <TextInput
              style={styles.input}
              value={linkSubject}
              onChangeText={setLinkSubject}
              placeholder={knownCourseNames[0] || '如：高等数学A'}
              placeholderTextColor={THEME.textMuted}
            />

            {knownCourseNames.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6, paddingVertical: 4 }}
              >
                {knownCourseNames.map((name) => (
                  <Pressable
                    key={name}
                    style={styles.quickPickChip}
                    onPress={() => setLinkSubject(name)}
                  >
                    <Text style={styles.quickPickText}>{name}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}

            <Text style={styles.label}>所属学期（默认当前学期 {currentSemesterLabel}）</Text>
            <TextInput
              style={styles.input}
              value={linkSemester}
              onChangeText={setLinkSemester}
              placeholder={currentSemesterLabel}
              placeholderTextColor={THEME.textMuted}
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6, paddingVertical: 4 }}
            >
              {semesterPresets.slice(0, 6).map((sem) => (
                <Pressable
                  key={`link_sem_${sem}`}
                  style={styles.quickPickChip}
                  onPress={() => setLinkSemester(sem)}
                >
                  <Text style={styles.quickPickText}>{sem}</Text>
                </Pressable>
              ))}
            </ScrollView>

            <Pressable style={styles.saveLinkBtn} onPress={handleSaveDriveLink}>
              <Text style={styles.saveLinkBtnText}>保存并归档至资料库</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Edit Resource Metadata Modal */}
      <Modal
        visible={Boolean(editingResource)}
        animationType="slide"
        transparent
        onRequestClose={() => setEditingResource(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>编辑资料分类与备注</Text>
              <Pressable onPress={() => setEditingResource(null)}>
                <Ionicons name="close" size={22} color={THEME.textSecondary} />
              </Pressable>
            </View>

            <Text style={styles.label}>资料名称</Text>
            <TextInput
              style={styles.input}
              value={editTitle}
              onChangeText={setEditTitle}
              placeholder="输入更容易辨认的资料标题"
              placeholderTextColor={THEME.textMuted}
            />

            <Text style={styles.label}>所属学科</Text>
            <TextInput
              style={styles.input}
              value={editSubject}
              onChangeText={setEditSubject}
              placeholder={knownCourseNames[0] || '如：高等数学A'}
              placeholderTextColor={THEME.textMuted}
            />

            {knownCourseNames.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6, paddingVertical: 4 }}
              >
                {knownCourseNames.map((name) => (
                  <Pressable
                    key={name}
                    style={styles.quickPickChip}
                    onPress={() => setEditSubject(name)}
                  >
                    <Text style={styles.quickPickText}>{name}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}

            <Text style={styles.label}>所属学期</Text>
            <TextInput
              style={styles.input}
              value={editSemester}
              onChangeText={setEditSemester}
              placeholder={currentSemesterLabel}
              placeholderTextColor={THEME.textMuted}
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6, paddingVertical: 4 }}
            >
              {semesterPresets.map((sem) => (
                <Pressable
                  key={`edit_sem_${sem}`}
                  style={styles.quickPickChip}
                  onPress={() => setEditSemester(sem)}
                >
                  <Text style={styles.quickPickText}>{sem}</Text>
                </Pressable>
              ))}
            </ScrollView>

            <Text style={styles.label}>标签（用逗号或空格分隔）</Text>
            <TextInput
              style={styles.input}
              value={editTagsText}
              onChangeText={setEditTagsText}
              placeholder="如：考试真题, 复习重点"
              placeholderTextColor={THEME.textMuted}
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6, paddingVertical: 4 }}
            >
              {PRESET_TAGS.map((tag) => (
                <Pressable
                  key={tag}
                  style={styles.quickPickChip}
                  onPress={() => {
                    const current = parseTagsInput(editTagsText);
                    if (!current.includes(tag)) {
                      setEditTagsText([...current, tag].join(', '));
                    }
                  }}
                >
                  <Text style={styles.quickPickText}>+ {tag}</Text>
                </Pressable>
              ))}
            </ScrollView>

            <Text style={styles.label}>备注 / 复习要点</Text>
            <TextInput
              style={[styles.input, { minHeight: 68, textAlignVertical: 'top' }]}
              value={editNotes}
              onChangeText={setEditNotes}
              placeholder="例如：第 3 章积分题老师划了重点..."
              placeholderTextColor={THEME.textMuted}
              multiline
            />

            <Pressable style={styles.saveLinkBtn} onPress={handleSaveEdit}>
              <Text style={styles.saveLinkBtnText}>保存修改</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Batch Archive Current Filtered Resources into a Semester */}
      <Modal
        visible={archiveModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setArchiveModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>📦 按学期一键归档资料</Text>
              <Pressable onPress={() => setArchiveModalOpen(false)}>
                <Ionicons name="close" size={22} color={THEME.textSecondary} />
              </Pressable>
            </View>
            <Text style={styles.archiveHintText}>
              将当前筛选出的 {filteredResources.length} 份资料统一归档到指定学期，结课后切换新学期时资料依然井井有条。
            </Text>
            <Text style={styles.label}>目标学期名称</Text>
            <TextInput
              style={styles.input}
              value={archiveTargetSemester}
              onChangeText={setArchiveTargetSemester}
              placeholder="例如：2026秋、2027春、大二上"
              placeholderTextColor={THEME.textMuted}
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6, paddingVertical: 6 }}
            >
              {semesterPresets.map((sem) => {
                const active = archiveTargetSemester.trim() === sem;
                return (
                  <Pressable
                    key={`arch_sem_${sem}`}
                    style={[
                      styles.quickPickChip,
                      active && { backgroundColor: THEME.primary },
                    ]}
                    onPress={() => setArchiveTargetSemester(sem)}
                  >
                    <Text
                      style={[
                        styles.quickPickText,
                        active && { color: '#FFFFFF' },
                      ]}
                    >
                      {sem}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <Pressable
              style={styles.saveLinkBtn}
              onPress={handleBatchArchiveToSemester}
            >
              <Text style={styles.saveLinkBtnText}>
                确认将 {filteredResources.length} 份资料归档至「
                {archiveTargetSemester.trim() || '...'}」
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* In-App Fullscreen Resource Viewer (Images / Text / PDF / Web / External) */}
      <ResourceViewerModal
        visible={Boolean(viewingResource)}
        resource={viewingResource}
        siblingImages={siblingImages}
        onClose={() => setViewingResourceId(null)}
        onEdit={(res) => openEditModal(res)}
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
  semesterBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 8,
    gap: 8,
  },
  semesterPillRow: {
    gap: 7,
    alignItems: 'center',
    paddingRight: 4,
  },
  semesterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: THEME.surface,
    borderWidth: 1,
    borderColor: THEME.border,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 12,
  },
  semesterPillActive: {
    backgroundColor: THEME.primary,
    borderColor: THEME.primary,
  },
  semesterPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textSecondary,
  },
  semesterPillTextActive: {
    color: '#FFFFFF',
  },
  archiveActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: THEME.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 11,
  },
  archiveActionText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.primary,
  },
  semTag: {
    backgroundColor: THEME.tealSoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  semTagText: {
    fontSize: 10,
    fontWeight: '700',
    color: THEME.teal,
  },
  archiveHintText: {
    fontSize: 12,
    lineHeight: 18,
    color: THEME.textSecondary,
  },
  heroCard: {
    marginHorizontal: 14,
    marginTop: 10,
    backgroundColor: THEME.heroFallbackBg,
    borderRadius: 20,
    padding: 16,
    gap: 8,
    elevation: 4,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  heroEyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: THEME.heroEyebrowColor,
  },
  heroTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#FFFFFF',
    marginTop: 2,
  },
  heroCountBadge: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  heroCountText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  heroSub: {
    fontSize: 12,
    lineHeight: 17,
    color: THEME.heroSubColor,
  },
  heroBtnRow: {
    flexDirection: 'row',
    gap: 9,
    marginTop: 4,
  },
  heroBtnPrimary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    paddingVertical: 10,
    borderRadius: 12,
  },
  heroBtnPrimaryText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.primary,
  },
  heroBtnGhost: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingVertical: 10,
    borderRadius: 12,
  },
  heroBtnGhostText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  searchWrap: {
    marginHorizontal: 14,
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: THEME.surface,
    borderRadius: 13,
    paddingHorizontal: 12,
    height: 40,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: THEME.textPrimary,
  },
  pillScroll: {
    flexGrow: 0,
    marginTop: 10,
  },
  pillRow: {
    paddingHorizontal: 14,
    gap: 7,
  },
  subjectPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: THEME.surface,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  subjectPillActive: {
    backgroundColor: THEME.primary,
    borderColor: THEME.primary,
  },
  subjectPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  subjectPillTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  listContent: {
    padding: 14,
    gap: 10,
    paddingBottom: 24,
  },
  emptyCard: {
    backgroundColor: THEME.surface,
    borderRadius: 18,
    padding: 22,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: THEME.border,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: THEME.textPrimary,
    marginBottom: 6,
  },
  emptyDesc: {
    fontSize: 12,
    lineHeight: 18,
    color: THEME.textSecondary,
    textAlign: 'center',
  },
  resourceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: THEME.surface,
    borderRadius: 16,
    padding: 13,
    borderWidth: 1,
    borderColor: THEME.border,
    elevation: 1,
  },
  fileIconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  resTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: THEME.textPrimary,
    lineHeight: 19,
  },
  resTagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  subjTag: {
    backgroundColor: THEME.primarySoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  subjTagText: {
    fontSize: 10,
    fontWeight: '700',
    color: THEME.primary,
  },
  miniTag: {
    backgroundColor: THEME.bg,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  miniTagText: {
    fontSize: 10,
    color: THEME.textSecondary,
  },
  previewBadge: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  previewBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#047857',
  },
  resNotes: {
    fontSize: 11,
    color: THEME.textMuted,
    marginTop: 1,
  },
  cardActionsCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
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
    paddingTop: 18,
    paddingBottom: 28,
    gap: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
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
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    color: THEME.textPrimary,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  quickPickChip: {
    backgroundColor: THEME.surfaceAccent,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  quickPickText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.primary,
  },
  saveLinkBtn: {
    marginTop: 10,
    backgroundColor: THEME.primary,
    paddingVertical: 13,
    borderRadius: 13,
    alignItems: 'center',
  },
  saveLinkBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
}
