import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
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
import * as Clipboard from 'expo-clipboard';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import { type ThemePalette } from '../theme/palette.ts';
import { useTheme } from '../theme/ThemeContext.tsx';
import { useAppStore } from '../store/AppContext.tsx';
import { transcribeVoiceAudio, type ParseIntentHint } from '../services/aiService.ts';
import { prepareImagesForAI } from '../services/imagePrepareService.ts';

export function UniversalInputBar() {
  const { theme: THEME } = useTheme();
  const styles = useMemo(() => createStyles(THEME), [THEME]);
  const {
    aiConfig,
    aiLoading,
    sharedIncoming,
    clearSharedIncoming,
    submitToAI,
    cancelAIRequest,
    runOfflineDemo,
    createManualTask,
    setActiveTab,
    showToast,
  } = useAppStore();

  const [sheetOpen, setSheetOpen] = useState(false);
  const [modeTab, setModeTab] = useState<'ai' | 'manual'>('ai');
  const [inputText, setInputText] = useState('');
  const [pickedImageUri, setPickedImageUri] = useState('');
  const [pickedImagesBase64, setPickedImagesBase64] = useState<string[]>([]);
  const [sliceNote, setSliceNote] = useState('');
  const [intentHint, setIntentHint] = useState<ParseIntentHint>('auto');
  const [errorText, setErrorText] = useState('');

  // Voice recording state
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [isRecording, setIsRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const isPressingRef = useRef(false);
  const isPreparingRef = useRef(false);
  const recordingActiveRef = useRef(false);
  const recordStartMsRef = useRef(0);

  // Manual quick form state
  const [manualTitle, setManualTitle] = useState('');
  const [manualCourse, setManualCourse] = useState('');
  const [manualLocation, setManualLocation] = useState('');
  const [manualHoursFromNow, setManualHoursFromNow] = useState(24);
  const [manualPriority, setManualPriority] = useState<'high' | 'medium' | 'low'>(
    'medium'
  );

  // Auto-open when Android System Share Sheet sends text or screenshot into app
  useEffect(() => {
    if (sharedIncoming) {
      setModeTab('ai');
      setIntentHint('auto');
      setInputText(sharedIncoming.text ?? '');
      setPickedImageUri(sharedIncoming.imageUri ?? '');
      setPickedImagesBase64(
        sharedIncoming.imageBase64 ? [sharedIncoming.imageBase64] : []
      );
      setSliceNote('');
      setErrorText('');
      setSheetOpen(true);
      clearSharedIncoming();
    }
  }, [clearSharedIncoming, sharedIncoming]);

  const handlePickImage = async (fromCamera: boolean, hint: ParseIntentHint = 'auto') => {
    setErrorText('');
    const perm = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!perm.granted) {
      showToast('需要相册或相机权限才能上传截图/课表照片');
      return;
    }

    const isTimetable = hint === 'timetable' || intentHint === 'timetable';
    const res = fromCamera
      ? await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          quality: isTimetable ? 0.92 : 0.8,
          base64: false,
        })
      : await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsMultipleSelection: true,
          selectionLimit: 5,
          quality: isTimetable ? 0.92 : 0.8,
          base64: false,
        });

    if (!res.canceled && res.assets && res.assets.length > 0) {
      const prepared = await prepareImagesForAI(res.assets, {
        disableSlicing: isTimetable,
        maxWidth: isTimetable ? 1800 : 1280,
        quality: isTimetable ? 0.92 : 0.78,
      });
      setPickedImageUri(prepared.previewUri);
      setPickedImagesBase64(prepared.imagesBase64);
      setSliceNote(
        prepared.hadLongScreenshot
          ? `✂️ 已将长截屏自动切分为 ${prepared.imagesBase64.length} 段高清图`
          : prepared.imagesBase64.length > 1
          ? `🖼️ 已选 ${prepared.imagesBase64.length} 张图片`
          : ''
      );
      setIntentHint(hint);
      setModeTab('ai');
      setSheetOpen(true);
    }
  };

  const handlePasteClipboard = async () => {
    const clip = await Clipboard.getStringAsync();
    if (!clip || !clip.trim()) {
      showToast('剪贴板目前是空的');
      return;
    }
    setInputText((prev) => (prev ? `${prev}\n${clip.trim()}` : clip.trim()));
    setErrorText('');
  };

  const safeStopRecorder = async () => {
    try {
      await recorder.stop();
    } catch {
      // Ignore if recorder wasn't active/prepared
    }
  };

  const handleStartVoice = async () => {
    isPressingRef.current = true;
    if (isPreparingRef.current || recordingActiveRef.current) return;
    isPreparingRef.current = true;
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        showToast('请允许麦克风权限以使用一句话语音定闹钟/记DDL');
        return;
      }
      if (!isPressingRef.current) return;

      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });

      // Clean up any stale prepared/active session before preparing again
      if (recorder.isRecording) {
        await safeStopRecorder();
      }
      try {
        await recorder.prepareToRecordAsync();
      } catch (prepErr) {
        const msg = prepErr instanceof Error ? prepErr.message : '';
        if (/already been prepared/i.test(msg)) {
          await safeStopRecorder();
          await recorder.prepareToRecordAsync();
        } else {
          throw prepErr;
        }
      }

      // If user already released finger while preparing, stop immediately so session doesn't get stuck
      if (!isPressingRef.current) {
        await safeStopRecorder();
        showToast('按住时间太短，请长按「按住说」说话超过 1 秒');
        return;
      }

      recorder.record();
      recordingActiveRef.current = true;
      recordStartMsRef.current = Date.now();
      setIsRecording(true);
    } catch (err) {
      recordingActiveRef.current = false;
      setIsRecording(false);
      await safeStopRecorder();
      showToast(`无法启动录音：${err instanceof Error ? err.message : '未知错误'}`);
    } finally {
      isPreparingRef.current = false;
    }
  };

  const handleStopVoice = async () => {
    isPressingRef.current = false;
    if (!recordingActiveRef.current) return;
    recordingActiveRef.current = false;
    setIsRecording(false);
    const durationMs = Date.now() - recordStartMsRef.current;

    try {
      await recorder.stop();
      const uri = recorder.uri;
      if (!uri || durationMs < 450) {
        showToast('录音时间太短，请按住说话超过 1 秒');
        return;
      }

      setTranscribing(true);
      const text = await transcribeVoiceAudio(aiConfig, uri);
      setTranscribing(false);

      showToast(`🎙️ 识别到：“${text}”`);
      await submitToAI({
        text,
        sourceType: 'voice',
        hint: 'auto',
      });
    } catch (err) {
      setTranscribing(false);
      const msg = err instanceof Error ? err.message : '语音解析失败';
      setErrorText(msg);
      setModeTab('ai');
      setSheetOpen(true);
    }
  };

  const handleRunAI = async () => {
    if (!inputText.trim() && pickedImagesBase64.length === 0) {
      setErrorText('请先输入/粘贴通知文字，或选择一张聊天截图/课表照片');
      return;
    }
    setErrorText('');
    try {
      await submitToAI({
        text: inputText.trim() || undefined,
        imageUri: pickedImageUri || undefined,
        imagesBase64:
          pickedImagesBase64.length > 0 ? pickedImagesBase64 : undefined,
        sourceType: pickedImagesBase64.length > 0 ? 'image' : 'text',
        hint: intentHint,
      });
      setInputText('');
      setPickedImageUri('');
      setPickedImagesBase64([]);
      setSliceNote('');
      setSheetOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '解析失败';
      if (msg === 'MISSING_API_KEY') {
        setErrorText(
          '尚未填写大模型 API Key。你可以点下方「去设置填 Key」，或直接点「免 Key 体验演示」先试用全部功能！'
        );
      } else {
        setErrorText(msg);
      }
    }
  };

  const handleSaveManual = async () => {
    if (!manualTitle.trim()) {
      setErrorText('请输入事项名称');
      return;
    }
    const due = new Date(Date.now() + manualHoursFromNow * 3600 * 1000);
    if (manualHoursFromNow >= 24) {
      due.setHours(23, 59, 0, 0);
    }
    await createManualTask({
      title: manualTitle,
      courseName: manualCourse,
      dueAt: due.toISOString(),
      location: manualLocation,
      priority: manualPriority,
      notes: '',
    });
    setManualTitle('');
    setManualCourse('');
    setManualLocation('');
    setSheetOpen(false);
  };

  return (
    <>
      {/* Persistent Floating Bar above Bottom Navigation */}
      <View style={styles.barWrap}>
        <Pressable
          style={styles.iconActionBtn}
          onPress={() => handlePickImage(false, 'auto')}
        >
          <Ionicons name="image-outline" size={20} color={THEME.primary} />
        </Pressable>

        <Pressable
          style={styles.centerPromptBtn}
          onPress={() => {
            setErrorText('');
            setSheetOpen(true);
          }}
        >
          {aiLoading || transcribing ? (
            <View style={styles.loadingInline}>
              <ActivityIndicator size="small" color={THEME.primary} />
              <Text style={styles.loadingInlineText} numberOfLines={1}>
                {transcribing ? '识别语音中...' : 'AI 思考中...'}
              </Text>
              {aiLoading ? (
                <Pressable
                  onPress={cancelAIRequest}
                  hitSlop={8}
                  style={{
                    backgroundColor: THEME.dangerSoft,
                    paddingHorizontal: 7,
                    paddingVertical: 3,
                    borderRadius: 6,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '700',
                      color: THEME.danger,
                    }}
                  >
                    取消
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <>
              <Ionicons name="sparkles" size={15} color={THEME.primary} />
              <Text style={styles.centerPromptText} numberOfLines={1}>
                传截图 / 粘通知 / 说句话定闹钟...
              </Text>
            </>
          )}
        </Pressable>

        <Pressable
          style={[
            styles.voiceBtn,
            isRecording && styles.voiceBtnRecording,
          ]}
          onPressIn={handleStartVoice}
          onPressOut={handleStopVoice}
        >
          <Ionicons
            name={isRecording ? 'radio-button-on' : 'mic'}
            size={19}
            color="#FFFFFF"
          />
          <Text style={styles.voiceBtnText}>
            {isRecording ? '松开发送' : '按住说'}
          </Text>
        </Pressable>
      </View>

      {/* Expanded Multimodal Input Modal */}
      <Modal
        visible={sheetOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setSheetOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.sheetTopBar}>
              <View style={styles.modeSwitchRow}>
                <Pressable
                  style={[
                    styles.modeTabBtn,
                    modeTab === 'ai' && styles.modeTabBtnActive,
                  ]}
                  onPress={() => setModeTab('ai')}
                >
                  <Text
                    style={[
                      styles.modeTabText,
                      modeTab === 'ai' && styles.modeTabTextActive,
                    ]}
                  >
                    ✨ AI 智能投喂
                  </Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.modeTabBtn,
                    modeTab === 'manual' && styles.modeTabBtnActive,
                  ]}
                  onPress={() => setModeTab('manual')}
                >
                  <Text
                    style={[
                      styles.modeTabText,
                      modeTab === 'manual' && styles.modeTabTextActive,
                    ]}
                  >
                    ✏️ 手动速记
                  </Text>
                </Pressable>
              </View>
              <Pressable onPress={() => setSheetOpen(false)} hitSlop={12}>
                <Ionicons name="close" size={22} color={THEME.textSecondary} />
              </Pressable>
            </View>

            {modeTab === 'ai' ? (
              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                <View style={styles.hintChipsRow}>
                  {(
                    [
                      { id: 'auto', label: '自动识别(DDL/延期/闹钟)' },
                      { id: 'timetable', label: '解析大学课表图' },
                      { id: 'alarm', label: '一句话定闹钟' },
                    ] as const
                  ).map((chip) => (
                    <Pressable
                      key={chip.id}
                      style={[
                        styles.hintChip,
                        intentHint === chip.id && styles.hintChipActive,
                      ]}
                      onPress={() => setIntentHint(chip.id)}
                    >
                      <Text
                        style={[
                          styles.hintChipText,
                          intentHint === chip.id && styles.hintChipTextActive,
                        ]}
                      >
                        {chip.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                <TextInput
                  style={styles.bigInput}
                  multiline
                  value={inputText}
                  onChangeText={setInputText}
                  placeholder={
                    intentHint === 'alarm'
                      ? '输入或用键盘语音说，例如：“明天早上七点半定个闹钟叫我抢选修课”'
                      : '粘贴微信/QQ群通知、作业延期消息，或直接说一句什么时候提醒你...'
                  }
                  placeholderTextColor={THEME.textMuted}
                />

                <View style={styles.mediaToolbar}>
                  <Pressable
                    style={styles.toolChip}
                    onPress={handlePasteClipboard}
                  >
                    <Ionicons
                      name="clipboard-outline"
                      size={16}
                      color={THEME.primary}
                    />
                    <Text style={styles.toolChipText}>粘贴剪贴板</Text>
                  </Pressable>
                  <Pressable
                    style={styles.toolChip}
                    onPress={() => handlePickImage(false, intentHint)}
                  >
                    <Ionicons
                      name="images-outline"
                      size={16}
                      color={THEME.primary}
                    />
                    <Text style={styles.toolChipText}>选聊天截图/课表</Text>
                  </Pressable>
                  <Pressable
                    style={styles.toolChip}
                    onPress={() => handlePickImage(true, intentHint)}
                  >
                    <Ionicons
                      name="camera-outline"
                      size={16}
                      color={THEME.primary}
                    />
                    <Text style={styles.toolChipText}>拍照</Text>
                  </Pressable>
                </View>

                {pickedImageUri ? (
                  <View style={styles.previewBox}>
                    <Image
                      source={{ uri: pickedImageUri }}
                      style={styles.previewImg}
                    />
                    <Pressable
                      style={styles.removeImgBtn}
                      onPress={() => {
                        setPickedImageUri('');
                        setPickedImagesBase64([]);
                        setSliceNote('');
                      }}
                    >
                      <Ionicons name="close-circle" size={22} color={THEME.danger} />
                    </Pressable>
                    {sliceNote ? (
                      <Text style={{ fontSize: 11, color: THEME.primary, marginTop: 4, fontWeight: '600' }}>
                        {sliceNote}
                      </Text>
                    ) : null}
                  </View>
                ) : null}

                {errorText ? (
                  <View style={styles.errorBox}>
                    <Text style={styles.errorBoxText}>{errorText}</Text>
                    <View style={styles.errorActionsRow}>
                      <Pressable
                        style={styles.errLinkBtn}
                        onPress={() => {
                          setSheetOpen(false);
                          setActiveTab('settings');
                        }}
                      >
                        <Text style={styles.errLinkText}>⚙️ 去设置填 API Key</Text>
                      </Pressable>
                      <Pressable
                        style={styles.errDemoBtn}
                        onPress={async () => {
                          setSheetOpen(false);
                          await runOfflineDemo(
                            intentHint === 'timetable'
                              ? 'timetable'
                              : intentHint === 'alarm'
                              ? 'alarm'
                              : 'ddl_and_diff'
                          );
                        }}
                      >
                        <Text style={styles.errDemoText}>🚀 免 Key 体验演示</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : null}

                <Pressable
                  style={[
                    styles.submitAiBtn,
                    aiLoading && { opacity: 0.65 },
                  ]}
                  disabled={aiLoading}
                  onPress={handleRunAI}
                >
                  {aiLoading ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Ionicons name="sparkles" size={18} color="#FFFFFF" />
                  )}
                  <Text style={styles.submitAiBtnText}>
                    {aiLoading
                      ? '正在调用大模型解析...'
                      : intentHint === 'alarm'
                      ? '立即写入手机系统闹钟'
                      : 'AI 自动规划时间线 / 识别变更'}
                  </Text>
                </Pressable>
              </ScrollView>
            ) : (
              <View style={{ gap: 10 }}>
                <TextInput
                  style={styles.manualField}
                  value={manualTitle}
                  onChangeText={setManualTitle}
                  placeholder="事项名称（必填，如：高数第四章作业）"
                  placeholderTextColor={THEME.textMuted}
                />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput
                    style={[styles.manualField, { flex: 1 }]}
                    value={manualCourse}
                    onChangeText={setManualCourse}
                    placeholder="课程 / 来源"
                    placeholderTextColor={THEME.textMuted}
                  />
                  <TextInput
                    style={[styles.manualField, { flex: 1 }]}
                    value={manualLocation}
                    onChangeText={setManualLocation}
                    placeholder="地点 / 提交方式"
                    placeholderTextColor={THEME.textMuted}
                  />
                </View>

                <Text style={styles.subSectionLabel}>截止时间快捷选择</Text>
                <View style={styles.quickHoursRow}>
                  {[
                    { label: '3小时后', h: 3 },
                    { label: '今晚23:59', h: 24 },
                    { label: '3天后', h: 72 },
                    { label: '1周后', h: 168 },
                  ].map((opt) => (
                    <Pressable
                      key={opt.h}
                      style={[
                        styles.hintChip,
                        manualHoursFromNow === opt.h && styles.hintChipActive,
                      ]}
                      onPress={() => setManualHoursFromNow(opt.h)}
                    >
                      <Text
                        style={[
                          styles.hintChipText,
                          manualHoursFromNow === opt.h &&
                            styles.hintChipTextActive,
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                <Text style={styles.subSectionLabel}>优先级</Text>
                <View style={styles.quickHoursRow}>
                  {(
                    [
                      { id: 'high', label: '🔥 紧急重要' },
                      { id: 'medium', label: '📌 普通' },
                      { id: 'low', label: '🌱 低优先' },
                    ] as const
                  ).map((p) => (
                    <Pressable
                      key={p.id}
                      style={[
                        styles.hintChip,
                        manualPriority === p.id && styles.hintChipActive,
                      ]}
                      onPress={() => setManualPriority(p.id)}
                    >
                      <Text
                        style={[
                          styles.hintChipText,
                          manualPriority === p.id && styles.hintChipTextActive,
                        ]}
                      >
                        {p.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                <Pressable
                  style={styles.submitAiBtn}
                  onPress={handleSaveManual}
                >
                  <Ionicons name="add-circle" size={18} color="#FFFFFF" />
                  <Text style={styles.submitAiBtnText}>加入时间线并设提醒</Text>
                </Pressable>
              </View>
            )}
          </View>
        </View>
      </Modal>
    </>
  );
}

function createStyles(THEME: ThemePalette) {
  return StyleSheet.create({
  barWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    backgroundColor: THEME.surface,
    borderTopWidth: 1,
    borderTopColor: THEME.border,
  },
  iconActionBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: THEME.surfaceAccent,
    borderWidth: 1,
    borderColor: THEME.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  centerPromptBtn: {
    flex: 1,
    height: 42,
    borderRadius: 21,
    backgroundColor: THEME.bg,
    borderWidth: 1,
    borderColor: THEME.borderStrong,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  centerPromptText: {
    fontSize: 13,
    color: THEME.textSecondary,
    flex: 1,
  },
  loadingInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  loadingInlineText: {
    fontSize: 13,
    fontWeight: '600',
    color: THEME.primary,
  },
  voiceBtn: {
    height: 42,
    paddingHorizontal: 14,
    borderRadius: 21,
    backgroundColor: THEME.primary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    elevation: 2,
    shadowColor: THEME.primary,
    shadowOpacity: 0.28,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  voiceBtnRecording: {
    backgroundColor: THEME.danger,
  },
  voiceBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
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
    paddingBottom: 28,
    maxHeight: '86%',
  },
  sheetTopBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  modeSwitchRow: {
    flexDirection: 'row',
    backgroundColor: THEME.bg,
    borderRadius: 12,
    padding: 3,
  },
  modeTabBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  modeTabBtnActive: {
    backgroundColor: THEME.surface,
  },
  modeTabText: {
    fontSize: 13,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  modeTabTextActive: {
    color: THEME.primary,
    fontWeight: '700',
  },
  hintChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  hintChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: THEME.bg,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  hintChipActive: {
    backgroundColor: THEME.primarySoft,
    borderColor: THEME.primary,
  },
  hintChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  hintChipTextActive: {
    color: THEME.primary,
  },
  bigInput: {
    minHeight: 96,
    maxHeight: 160,
    backgroundColor: THEME.bg,
    borderRadius: 14,
    padding: 12,
    fontSize: 14,
    lineHeight: 20,
    color: THEME.textPrimary,
    textAlignVertical: 'top',
    borderWidth: 1,
    borderColor: THEME.border,
  },
  mediaToolbar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  toolChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: THEME.surfaceAccent,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
  },
  toolChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.primary,
  },
  previewBox: {
    marginTop: 10,
    alignSelf: 'flex-start',
    position: 'relative',
  },
  previewImg: {
    width: 110,
    height: 110,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  removeImgBtn: {
    position: 'absolute',
    top: -8,
    right: -8,
    backgroundColor: THEME.surface,
    borderRadius: 12,
  },
  errorBox: {
    marginTop: 10,
    backgroundColor: THEME.warningSoft,
    borderRadius: 12,
    padding: 11,
    gap: 8,
  },
  errorBoxText: {
    fontSize: 12,
    lineHeight: 18,
    color: '#92400E',
  },
  errorActionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  errLinkBtn: {
    backgroundColor: THEME.surface,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  errLinkText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  errDemoBtn: {
    backgroundColor: THEME.primary,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  errDemoText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  submitAiBtn: {
    marginTop: 14,
    backgroundColor: THEME.primary,
    borderRadius: 14,
    paddingVertical: 13,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  submitAiBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  manualField: {
    backgroundColor: THEME.bg,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: THEME.textPrimary,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  subSectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.textSecondary,
    marginTop: 2,
  },
  quickHoursRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
});
}
