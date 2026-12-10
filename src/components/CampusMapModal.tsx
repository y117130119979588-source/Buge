import React, { useEffect, useMemo, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { type ThemePalette } from '../theme/palette.ts';
import { useTheme } from '../theme/ThemeContext.tsx';
import {
  buildNavigationQuery,
  matchClassroomToBuilding,
  NBU_DEFAULT_LANDMARKS,
  normalizeClassroomQuery,
  type CampusLandmark,
} from '../domain/campusMapData.ts';
import {
  clearSavedCampusMapImage,
  loadCustomCampusLandmarks,
  loadSavedCampusMapUri,
  openCampusWalkingNavigation,
  pickAndSaveCampusMapImage,
  saveCustomCampusLandmarks,
} from '../services/campusMapService.ts';

interface Props {
  visible: boolean;
  initialClassroom?: string;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export function CampusMapModal({
  visible,
  initialClassroom = '',
  onClose,
  onToast,
}: Props) {
  const { theme: THEME } = useTheme();
  const styles = useMemo(() => createStyles(THEME), [THEME]);

  const [mapImageUri, setMapImageUri] = useState<string | null>(null);
  const [fullMapOpen, setFullMapOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedZone, setSelectedZone] = useState<string>('全部');
  const [customLandmarks, setCustomLandmarks] = useState<CampusLandmark[]>([]);

  // Add custom landmark form
  const [addFormOpen, setAddFormOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newAlias, setNewAlias] = useState('');
  const [newHint, setNewHint] = useState('');

  useEffect(() => {
    if (!visible) return;
    setSearchQuery(normalizeClassroomQuery(initialClassroom));
    loadSavedCampusMapUri().then(setMapImageUri).catch(() => {});
    loadCustomCampusLandmarks().then(setCustomLandmarks).catch(() => {});
  }, [initialClassroom, visible]);

  const allLandmarks = useMemo(
    () => [...customLandmarks, ...NBU_DEFAULT_LANDMARKS],
    [customLandmarks]
  );

  const matchedBuilding = useMemo(
    () =>
      searchQuery.trim()
        ? matchClassroomToBuilding(searchQuery, customLandmarks)
        : null,
    [customLandmarks, searchQuery]
  );

  const filteredLandmarks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allLandmarks.filter((item) => {
      if (selectedZone === '🏫 教学楼') {
        if (item.category !== 'teaching') return false;
      } else if (selectedZone === '🍜 食堂美食') {
        if (item.category !== 'dining') return false;
      } else if (selectedZone === '🛏️ 宿舍公寓') {
        if (item.category !== 'dorm') return false;
      } else if (selectedZone === '🏥 生活交通') {
        if (item.category !== 'life') return false;
      } else if (selectedZone !== '全部' && item.zone !== selectedZone) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.locationHint.toLowerCase().includes(q) ||
        item.aliases.some((a) => a.toLowerCase().includes(q)) ||
        matchedBuilding?.id === item.id
      );
    });
  }, [allLandmarks, matchedBuilding?.id, searchQuery, selectedZone]);

  const handleImportMap = async () => {
    try {
      const uri = await pickAndSaveCampusMapImage();
      if (uri) {
        setMapImageUri(uri);
        onToast('🗺️ 已导入宁波大学校园地图，离线随时可查！');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : '导入地图失败');
    }
  };

  const handleAddCustomLandmark = async () => {
    const name = newName.trim();
    if (!name) {
      onToast('请填写教学楼/实验室名称');
      return;
    }
    const aliases = newAlias
      .split(/[,，、\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const created: CampusLandmark = {
      id: `nbu_custom_${Date.now()}`,
      name,
      zone: '自定义',
      aliases: aliases.length > 0 ? aliases : [name],
      locationHint: newHint.trim() || '自定义添加的宁大教室/地标位置',
      mapQuery: name.includes('宁波大学') ? name : `宁波大学${name}`,
      isCustom: true,
    };
    const next = [created, ...customLandmarks];
    setCustomLandmarks(next);
    await saveCustomCampusLandmarks(next);
    setNewName('');
    setNewAlias('');
    setNewHint('');
    setAddFormOpen(false);
    onToast(`📍 已添加「${name}」到宁大地图目录`);
  };

  const handleDeleteCustom = async (id: string) => {
    const next = customLandmarks.filter((c) => c.id !== id);
    setCustomLandmarks(next);
    await saveCustomCampusLandmarks(next);
    onToast('已删除自定义地标');
  };

  if (!visible) return null;

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safeRoot}>
        {/* Top Header */}
        <View style={styles.headerBar}>
          <Pressable onPress={onClose} hitSlop={10} style={styles.iconBtn}>
            <Ionicons name="arrow-back" size={22} color={THEME.textPrimary} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>🗺️ 宁波大学校园地图与教室寻路</Text>
            <Text style={styles.headerSub}>
              导入学校平面图离线查楼 · 支持教室号秒配高德/百度步行导航
            </Text>
          </View>
          <Pressable
            style={styles.importHeaderBtn}
            onPress={() => void handleImportMap()}
          >
            <Ionicons name="image-outline" size={14} color="#FFFFFF" />
            <Text style={styles.importHeaderBtnText}>
              {mapImageUri ? '换地图' : '导入地图'}
            </Text>
          </Pressable>
        </View>

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          {/* 1. Imported Campus Map Card */}
          {mapImageUri ? (
            <View style={styles.mapCard}>
              <Pressable onPress={() => setFullMapOpen(true)}>
                <Image
                  source={{ uri: mapImageUri }}
                  style={styles.mapPreviewImg}
                  resizeMode="cover"
                />
                <View style={styles.mapZoomHint}>
                  <Ionicons name="expand-outline" size={13} color="#FFFFFF" />
                  <Text style={styles.mapZoomHintText}>点击全屏查看高清宁大地图</Text>
                </View>
              </Pressable>
              <View style={styles.mapCardFooter}>
                <Text style={styles.mapCardCaption}>
                  已保存至手机本地，没网也能随时看平面图
                </Text>
                <Pressable
                  onPress={async () => {
                    await clearSavedCampusMapImage();
                    setMapImageUri(null);
                    onToast('已移除自定义地图图片');
                  }}
                >
                  <Text style={styles.removeMapText}>移除图片</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <Pressable
              style={styles.emptyMapCard}
              onPress={() => void handleImportMap()}
            >
              <View style={styles.emptyMapIcon}>
                <Ionicons name="map-outline" size={24} color={THEME.primary} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.emptyMapTitle}>
                  导入宁波大学高清校园平面图（离线随时翻看）
                </Text>
                <Text style={styles.emptyMapSub}>
                  从相册选一张宁大东区/北区校园导览图导入，以后上课找楼点开即看；没导入也能直接用下方导航。
                </Text>
              </View>
            </Pressable>
          )}

          {/* 2. Classroom / Building Smart Search */}
          <View style={styles.searchWrap}>
            <Ionicons name="search" size={16} color={THEME.textMuted} />
            <TextInput
              style={styles.searchInput}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="输入教室号或楼名，如：北区2号110、东区4-509..."
              placeholderTextColor={THEME.textMuted}
            />
            {searchQuery ? (
              <Pressable onPress={() => setSearchQuery('')}>
                <Ionicons name="close-circle" size={16} color={THEME.textMuted} />
              </Pressable>
            ) : null}
          </View>

          {/* Smart Match Banner when searching a specific classroom */}
          {searchQuery.trim() ? (
            <View style={styles.matchResultCard}>
              <View style={styles.matchTopRow}>
                <Ionicons name="navigate" size={17} color={THEME.primary} />
                <Text style={styles.matchTitle}>
                  {matchedBuilding
                    ? `已定位：${matchedBuilding.name}（${matchedBuilding.zone}）`
                    : `直达导航：${buildNavigationQuery(searchQuery, null)}`}
                </Text>
              </View>
              <Text style={styles.matchDesc}>
                {matchedBuilding
                  ? matchedBuilding.locationHint
                  : '未在内置楼栋列表中精确命中，可直接点击下方按钮用高德/百度地图搜索该教室位置。'}
              </Text>
              <Pressable
                style={styles.navPrimaryBtn}
                onPress={() =>
                  void openCampusWalkingNavigation(
                    buildNavigationQuery(searchQuery, matchedBuilding)
                  )
                }
              >
                <Ionicons name="walk-outline" size={16} color="#FFFFFF" />
                <Text style={styles.navPrimaryBtnText}>
                  🧭 一键步行导航（高德 / 百度地图）
                </Text>
              </Pressable>
            </View>
          ) : null}

          {/* 3. Zone Filter Pills + Add Custom Landmark */}
          <View style={styles.zoneBar}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6 }}
            >
              {[
                '全部',
                '🏫 教学楼',
                '🍜 食堂美食',
                '🛏️ 宿舍公寓',
                '🏥 生活交通',
                '北区',
                '东区(本部)',
                '西区',
                '梅山/植物园',
                '自定义',
              ].map((z) => {
                const active = selectedZone === z;
                return (
                  <Pressable
                    key={z}
                    style={[styles.zonePill, active && styles.zonePillActive]}
                    onPress={() => setSelectedZone(z)}
                  >
                    <Text
                      style={[
                        styles.zonePillText,
                        active && styles.zonePillTextActive,
                      ]}
                    >
                      {z}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <Pressable
              style={styles.addPinBtn}
              onPress={() => setAddFormOpen((v) => !v)}
            >
              <Ionicons name="add" size={14} color={THEME.primary} />
              <Text style={styles.addPinBtnText}>加地标</Text>
            </Pressable>
          </View>

          {addFormOpen ? (
            <View style={styles.addFormCard}>
              <Text style={styles.addFormTitle}>添加自定义宁大教室/地标</Text>
              <TextInput
                style={styles.input}
                value={newName}
                onChangeText={setNewName}
                placeholder="楼栋名称，如：李达三外语楼 / 机械实验楼"
                placeholderTextColor={THEME.textMuted}
              />
              <TextInput
                style={styles.input}
                value={newAlias}
                onChangeText={setNewAlias}
                placeholder="课表匹配关键词（逗号分隔），如：外语楼, 东区外语"
                placeholderTextColor={THEME.textMuted}
              />
              <TextInput
                style={styles.input}
                value={newHint}
                onChangeText={setNewHint}
                placeholder="位置说明，如：东区南门进去右转步行 4 分钟"
                placeholderTextColor={THEME.textMuted}
              />
              <Pressable
                style={styles.navPrimaryBtn}
                onPress={() => void handleAddCustomLandmark()}
              >
                <Text style={styles.navPrimaryBtnText}>保存到宁大地图目录</Text>
              </Pressable>
            </View>
          ) : null}

          {/* 4. Building Directory List */}
          <View style={{ gap: 9 }}>
            {filteredLandmarks.map((item) => (
              <View key={item.id} style={styles.buildingCard}>
                <View style={styles.buildingHeader}>
                  <View style={styles.zoneBadge}>
                    <Text style={styles.zoneBadgeText}>{item.zone}</Text>
                  </View>
                  <Text style={styles.buildingName} numberOfLines={1}>
                    {item.name}
                  </Text>
                  {item.isCustom ? (
                    <Pressable
                      onPress={() => void handleDeleteCustom(item.id)}
                      hitSlop={8}
                    >
                      <Ionicons
                        name="trash-outline"
                        size={16}
                        color={THEME.textMuted}
                      />
                    </Pressable>
                  ) : null}
                </View>
                <Text style={styles.buildingDesc}>{item.locationHint}</Text>
                <View style={styles.buildingFooter}>
                  <Text style={styles.aliasText} numberOfLines={1}>
                    关键词：{item.aliases.slice(0, 3).join(' / ')}
                  </Text>
                  <Pressable
                    style={styles.miniNavBtn}
                    onPress={() => void openCampusWalkingNavigation(item.mapQuery)}
                  >
                    <Ionicons
                      name="navigate-outline"
                      size={13}
                      color={THEME.primary}
                    />
                    <Text style={styles.miniNavText}>去这里</Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </View>
        </ScrollView>

        {/* Fullscreen Map Preview Modal */}
        <Modal
          visible={fullMapOpen && Boolean(mapImageUri)}
          animationType="fade"
          onRequestClose={() => setFullMapOpen(false)}
        >
          <SafeAreaView style={styles.fullMapRoot}>
            <View style={styles.fullMapBar}>
              <Text style={styles.fullMapTitle}>宁波大学高清校园地图</Text>
              <Pressable
                onPress={() => setFullMapOpen(false)}
                hitSlop={10}
                style={styles.fullMapCloseBtn}
              >
                <Ionicons name="close" size={22} color="#FFFFFF" />
              </Pressable>
            </View>
            <ScrollView
              maximumZoomScale={4}
              minimumZoomScale={1}
              contentContainerStyle={styles.fullMapBody}
            >
              {mapImageUri ? (
                <Image
                  source={{ uri: mapImageUri }}
                  style={styles.fullMapImage}
                  resizeMode="contain"
                />
              ) : null}
            </ScrollView>
          </SafeAreaView>
        </Modal>
      </SafeAreaView>
    </Modal>
  );
}

function createStyles(THEME: ThemePalette) {
  return StyleSheet.create({
    safeRoot: {
      flex: 1,
      backgroundColor: THEME.bg,
    },
    headerBar: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 12,
      paddingVertical: 10,
      backgroundColor: THEME.surface,
      borderBottomWidth: 1,
      borderBottomColor: THEME.border,
      gap: 8,
    },
    iconBtn: {
      width: 36,
      height: 36,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerTitle: {
      fontSize: 15,
      fontWeight: '800',
      color: THEME.textPrimary,
    },
    headerSub: {
      fontSize: 11,
      color: THEME.textSecondary,
      marginTop: 1,
    },
    importHeaderBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: THEME.primary,
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: 10,
    },
    importHeaderBtnText: {
      color: '#FFFFFF',
      fontSize: 12,
      fontWeight: '700',
    },
    content: {
      padding: 14,
      gap: 12,
      paddingBottom: 32,
    },
    mapCard: {
      backgroundColor: THEME.surface,
      borderRadius: 16,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: THEME.border,
    },
    mapPreviewImg: {
      width: '100%',
      height: 170,
      backgroundColor: THEME.surfaceSubtle,
    },
    mapZoomHint: {
      position: 'absolute',
      right: 10,
      bottom: 10,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: 'rgba(15, 23, 42, 0.72)',
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 99,
    },
    mapZoomHintText: {
      color: '#FFFFFF',
      fontSize: 11,
      fontWeight: '700',
    },
    mapCardFooter: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    mapCardCaption: {
      fontSize: 11,
      color: THEME.textSecondary,
    },
    removeMapText: {
      fontSize: 11,
      fontWeight: '700',
      color: THEME.danger,
    },
    emptyMapCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: THEME.surface,
      borderRadius: 16,
      padding: 14,
      borderWidth: 1,
      borderColor: THEME.border,
    },
    emptyMapIcon: {
      width: 44,
      height: 44,
      borderRadius: 12,
      backgroundColor: THEME.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyMapTitle: {
      fontSize: 13,
      fontWeight: '800',
      color: THEME.textPrimary,
    },
    emptyMapSub: {
      fontSize: 11,
      color: THEME.textSecondary,
      lineHeight: 17,
    },
    searchWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: THEME.surface,
      borderRadius: 13,
      paddingHorizontal: 12,
      height: 42,
      borderWidth: 1,
      borderColor: THEME.border,
    },
    searchInput: {
      flex: 1,
      fontSize: 13,
      color: THEME.textPrimary,
    },
    matchResultCard: {
      backgroundColor: THEME.surfaceAccent,
      borderRadius: 15,
      padding: 13,
      gap: 8,
      borderWidth: 1,
      borderColor: THEME.primary,
    },
    matchTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    matchTitle: {
      fontSize: 14,
      fontWeight: '800',
      color: THEME.textPrimary,
      flex: 1,
    },
    matchDesc: {
      fontSize: 12,
      lineHeight: 18,
      color: THEME.textSecondary,
    },
    navPrimaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: THEME.primary,
      paddingVertical: 11,
      borderRadius: 11,
    },
    navPrimaryBtnText: {
      color: '#FFFFFF',
      fontSize: 13,
      fontWeight: '800',
    },
    zoneBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    zonePill: {
      paddingHorizontal: 11,
      paddingVertical: 6,
      borderRadius: 9,
      backgroundColor: THEME.surface,
      borderWidth: 1,
      borderColor: THEME.border,
    },
    zonePillActive: {
      backgroundColor: THEME.primary,
      borderColor: THEME.primary,
    },
    zonePillText: {
      fontSize: 12,
      fontWeight: '600',
      color: THEME.textSecondary,
    },
    zonePillTextActive: {
      color: '#FFFFFF',
      fontWeight: '700',
    },
    addPinBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      backgroundColor: THEME.primarySoft,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 9,
    },
    addPinBtnText: {
      fontSize: 12,
      fontWeight: '700',
      color: THEME.primary,
    },
    addFormCard: {
      backgroundColor: THEME.surface,
      borderRadius: 15,
      padding: 13,
      gap: 8,
      borderWidth: 1,
      borderColor: THEME.border,
    },
    addFormTitle: {
      fontSize: 13,
      fontWeight: '800',
      color: THEME.textPrimary,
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
    buildingCard: {
      backgroundColor: THEME.surface,
      borderRadius: 14,
      padding: 12,
      gap: 6,
      borderWidth: 1,
      borderColor: THEME.border,
    },
    buildingHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
    },
    zoneBadge: {
      backgroundColor: THEME.primarySoft,
      paddingHorizontal: 7,
      paddingVertical: 2,
      borderRadius: 6,
    },
    zoneBadgeText: {
      fontSize: 10,
      fontWeight: '800',
      color: THEME.primary,
    },
    buildingName: {
      fontSize: 14,
      fontWeight: '700',
      color: THEME.textPrimary,
      flex: 1,
    },
    buildingDesc: {
      fontSize: 12,
      lineHeight: 18,
      color: THEME.textSecondary,
    },
    buildingFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 2,
    },
    aliasText: {
      fontSize: 11,
      color: THEME.textMuted,
      flex: 1,
      marginRight: 8,
    },
    miniNavBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: THEME.primarySoft,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 8,
    },
    miniNavText: {
      fontSize: 11,
      fontWeight: '800',
      color: THEME.primary,
    },
    fullMapRoot: {
      flex: 1,
      backgroundColor: '#020617',
    },
    fullMapBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    fullMapTitle: {
      color: '#FFFFFF',
      fontSize: 15,
      fontWeight: '800',
    },
    fullMapCloseBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: 'rgba(255,255,255,0.16)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    fullMapBody: {
      flexGrow: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    fullMapImage: {
      width: '100%',
      height: '100%',
      minHeight: 500,
    },
  });
}
