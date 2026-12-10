import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  FlatList,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { File } from 'expo-file-system';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { type ThemePalette } from '../theme/palette.ts';
import { useTheme } from '../theme/ThemeContext.tsx';
import type { StudyResource } from '../domain/types.ts';
import {
  classifyResourcePreview,
  isCodeLikeFilename,
} from '../domain/resourceClassifier.ts';
import { loadPdfJsBundle } from '../services/pdfJsCacheService.ts';
import { extractStudyResourceKeyPoints } from '../services/aiService.ts';
import { useAppStore } from '../store/AppContext.tsx';

interface Props {
  visible: boolean;
  resource: StudyResource | null;
  siblingImages: StudyResource[];
  onClose: () => void;
  onEdit: (resource: StudyResource) => void;
  onToast: (msg: string) => void;
}

const SCREEN_WIDTH = Dimensions.get('window').width;
const BASE64_CHUNK_SIZE = 200_000;

function escapeScriptClose(code: string): string {
  return code.replace(/<\/script/gi, '<\\/script');
}

function buildPdfViewerHtml(libCode: string, workerCode: string): string {
  const safeLib = escapeScriptClose(libCode);
  const safeWorker = escapeScriptClose(workerCode);

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=4.0, user-scalable=yes" />
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: #0F172A;
    color: #E2E8F0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    min-height: 100%;
  }
  #status {
    position: fixed;
    top: 44%;
    left: 50%;
    transform: translate(-50%, -50%);
    text-align: center;
    padding: 16px 22px;
    border-radius: 14px;
    background: rgba(30, 41, 59, 0.94);
    border: 1px solid rgba(148, 163, 184, 0.25);
    font-size: 14px;
    line-height: 1.6;
    z-index: 20;
    max-width: 84vw;
  }
  #pages {
    padding: 12px 8px 86px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
  }
  .page-wrap {
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    position: relative;
  }
  .page-box {
    background: #1E293B;
    border-radius: 6px;
    overflow: hidden;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.4);
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 220px;
  }
  .page-box canvas {
    display: block;
    background: #FFFFFF;
  }
  .page-label {
    margin-top: 4px;
    font-size: 11px;
    color: #94A3B8;
  }
  #toolbar {
    position: fixed;
    left: 12px;
    right: 12px;
    bottom: 14px;
    background: rgba(15, 23, 42, 0.92);
    border: 1px solid rgba(148, 163, 184, 0.28);
    backdrop-filter: blur(10px);
    border-radius: 14px;
    padding: 8px 10px;
    display: none;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    z-index: 30;
  }
  .tb-group {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .tb-btn {
    border: none;
    background: #1E293B;
    color: #F8FAFC;
    font-size: 13px;
    font-weight: 700;
    padding: 6px 10px;
    border-radius: 9px;
    cursor: pointer;
  }
  .tb-btn:active { background: #334155; }
  .tb-info {
    font-size: 12px;
    font-weight: 700;
    color: #E2E8F0;
    min-width: 64px;
    text-align: center;
  }
</style>
</head>
<body>
  <div id="status">正在准备 PDF 阅读器...</div>
  <div id="pages"></div>
  <div id="toolbar">
    <div class="tb-group">
      <button class="tb-btn" id="prevBtn">上一页</button>
      <span class="tb-info" id="pageInfo">1 / 1</span>
      <button class="tb-btn" id="nextBtn">下一页</button>
    </div>
    <div class="tb-group">
      <button class="tb-btn" id="zoomOutBtn">-</button>
      <span class="tb-info" id="zoomInfo" style="min-width:44px">100%</span>
      <button class="tb-btn" id="zoomInBtn">+</button>
    </div>
  </div>
  <script>${safeLib}</script>
  <script>${safeWorker}</script>
  <script>
    (function() {
      var chunks = [];
      var pdfDoc = null;
      var currentZoom = 1.0;
      var currentPage = 1;
      var pageContainers = [];
      var renderedZoomByPage = {};
      var renderingPages = {};
      var observer = null;

      function postRN(payload) {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify(payload));
        }
      }

      function setStatus(text, show) {
        var el = document.getElementById('status');
        el.textContent = text;
        el.style.display = show ? 'block' : 'none';
      }

      function updateToolbar() {
        var total = pdfDoc ? pdfDoc.numPages : 0;
        document.getElementById('pageInfo').textContent = currentPage + ' / ' + total;
        document.getElementById('zoomInfo').textContent = Math.round(currentZoom * 100) + '%';
      }

      async function renderPage(pageNum) {
        if (!pdfDoc) return;
        if (renderedZoomByPage[pageNum] === currentZoom || renderingPages[pageNum]) return;
        renderingPages[pageNum] = true;
        try {
          var page = await pdfDoc.getPage(pageNum);
          var baseViewport = page.getViewport({ scale: 1 });
          var targetCssWidth = Math.max(240, (window.innerWidth - 16) * currentZoom);
          var cssScale = targetCssWidth / baseViewport.width;
          var dpr = Math.min(window.devicePixelRatio || 2, 2.5);
          var viewport = page.getViewport({ scale: cssScale * dpr });

          var wrap = pageContainers[pageNum - 1];
          if (!wrap) return;
          var box = wrap.querySelector('.page-box');
          var canvas = box.querySelector('canvas');
          if (!canvas) {
            canvas = document.createElement('canvas');
            box.innerHTML = '';
            box.appendChild(canvas);
          }

          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          canvas.style.width = Math.floor(targetCssWidth) + 'px';
          canvas.style.height = Math.floor((viewport.height / viewport.width) * targetCssWidth) + 'px';
          box.style.minHeight = 'auto';

          var ctx = canvas.getContext('2d');
          await page.render({ canvasContext: ctx, viewport: viewport }).promise;
          renderedZoomByPage[pageNum] = currentZoom;
        } catch (err) {
          postRN({ type: 'error', message: String(err && err.message ? err.message : err) });
        } finally {
          renderingPages[pageNum] = false;
        }
      }

      function setupObserver() {
        if (observer) observer.disconnect();
        observer = new IntersectionObserver(function(entries) {
          entries.forEach(function(entry) {
            if (entry.isIntersecting) {
              var num = Number(entry.target.getAttribute('data-page'));
              if (num) {
                currentPage = num;
                updateToolbar();
                renderPage(num);
                if (num + 1 <= pdfDoc.numPages) renderPage(num + 1);
                if (num - 1 >= 1) renderPage(num - 1);
              }
            }
          });
        }, { rootMargin: '300px 0px 300px 0px', threshold: 0.05 });

        pageContainers.forEach(function(el) { observer.observe(el); });
      }

      function jumpToPage(num) {
        if (!pdfDoc) return;
        var clamped = Math.max(1, Math.min(pdfDoc.numPages, num));
        currentPage = clamped;
        updateToolbar();
        var el = pageContainers[clamped - 1];
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          renderPage(clamped);
        }
      }

      function changeZoom(delta) {
        var next = Math.max(0.75, Math.min(2.5, Math.round((currentZoom + delta) * 100) / 100));
        if (next === currentZoom) return;
        currentZoom = next;
        renderedZoomByPage = {};
        updateToolbar();
        renderPage(currentPage);
        if (currentPage + 1 <= pdfDoc.numPages) renderPage(currentPage + 1);
      }

      document.getElementById('prevBtn').addEventListener('click', function() { jumpToPage(currentPage - 1); });
      document.getElementById('nextBtn').addEventListener('click', function() { jumpToPage(currentPage + 1); });
      document.getElementById('zoomOutBtn').addEventListener('click', function() { changeZoom(-0.25); });
      document.getElementById('zoomInBtn').addEventListener('click', function() { changeZoom(0.25); });

      window.__pushPdfChunk = function(chunk) {
        chunks.push(chunk);
      };

      window.__finishPdfLoad = async function() {
        try {
          setStatus('正在解析 PDF 页面...', true);
          var b64 = chunks.join('');
          chunks = [];
          var binary = atob(b64);
          var len = binary.length;
          var bytes = new Uint8Array(len);
          for (var i = 0; i < len; i++) {
            bytes[i] = binary.charCodeAt(i);
          }

          if (!window.pdfjsLib) {
            throw new Error('PDF 引擎未加载');
          }

          pdfDoc = await window.pdfjsLib.getDocument({ data: bytes }).promise;
          var pagesRoot = document.getElementById('pages');
          pagesRoot.innerHTML = '';
          pageContainers = [];

          for (var p = 1; p <= pdfDoc.numPages; p++) {
            var wrap = document.createElement('div');
            wrap.className = 'page-wrap';
            wrap.setAttribute('data-page', String(p));

            var box = document.createElement('div');
            box.className = 'page-box';
            box.style.width = Math.max(240, window.innerWidth - 16) + 'px';
            box.textContent = '第 ' + p + ' 页加载中...';

            var label = document.createElement('div');
            label.className = 'page-label';
            label.textContent = '第 ' + p + ' / ' + pdfDoc.numPages + ' 页';

            wrap.appendChild(box);
            wrap.appendChild(label);
            pagesRoot.appendChild(wrap);
            pageContainers.push(wrap);
          }

          setStatus('', false);
          document.getElementById('toolbar').style.display = 'flex';
          currentPage = 1;
          updateToolbar();
          setupObserver();
          await renderPage(1);
          if (pdfDoc.numPages >= 2) renderPage(2);
          postRN({ type: 'loaded', numPages: pdfDoc.numPages });
        } catch (err) {
          var msg = String(err && err.message ? err.message : err);
          setStatus('PDF 渲染失败：' + msg, true);
          postRN({ type: 'error', message: msg });
        }
      };

      postRN({ type: 'ready' });
    })();
  </script>
</body>
</html>`;
}

function formatBytes(bytes: number | null): string {
  if (bytes == null || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ResourceViewerModal({
  visible,
  resource,
  siblingImages,
  onClose,
  onEdit,
  onToast,
}: Props) {
  const { theme: THEME } = useTheme();
  const { aiConfig, updateStudyResource } = useAppStore();
  const styles = useMemo(() => createStyles(THEME), [THEME]);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [extractingAI, setExtractingAI] = useState(false);
  const imageListRef = useRef<FlatList<StudyResource>>(null);

  // Text viewer state
  const [textContent, setTextContent] = useState<string>('');
  const [textLoading, setTextLoading] = useState(false);
  const [textError, setTextError] = useState<string | null>(null);
  const [fontSize, setFontSize] = useState(15);
  const [monoMode, setMonoMode] = useState(false);

  // PDF viewer state
  const webViewRef = useRef<WebView<{}>>(null);
  const [pdfHtml, setPdfHtml] = useState<string | null>(null);
  const [pdfBase64, setPdfBase64] = useState<string | null>(null);
  const [pdfStatus, setPdfStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [pdfStageText, setPdfStageText] = useState('正在准备内置 PDF 阅读器...');

  // External / general file info
  const [fileSizeBytes, setFileSizeBytes] = useState<number | null>(null);

  const previewKind = useMemo(
    () => (resource ? classifyResourcePreview(resource) : 'external'),
    [resource]
  );

  const imageSlides = useMemo(() => {
    if (!resource || previewKind !== 'image') return [];
    if (siblingImages.some((s) => s.id === resource.id)) {
      return siblingImages;
    }
    return [resource];
  }, [previewKind, resource, siblingImages]);

  const currentDisplayedResource = useMemo(() => {
    if (previewKind === 'image' && imageSlides[activeImageIndex]) {
      return imageSlides[activeImageIndex];
    }
    return resource;
  }, [activeImageIndex, imageSlides, previewKind, resource]);

  // Reset and load content when modal opens or resource changes
  useEffect(() => {
    if (!visible || !resource) return;

    let cancelled = false;
    setTextError(null);
    setPdfError(null);
    setFileSizeBytes(null);

    if (previewKind === 'image') {
      const idx = Math.max(
        0,
        imageSlides.findIndex((s) => s.id === resource.id)
      );
      setActiveImageIndex(idx);
      setTimeout(() => {
        imageListRef.current?.scrollToIndex({ index: idx, animated: false });
      }, 40);
      return;
    }

    if (previewKind === 'text') {
      setMonoMode(isCodeLikeFilename(resource.title));
      setTextLoading(true);
      setTextContent('');
      (async () => {
        try {
          const f = new File(resource.uriOrUrl);
          if (!f.exists) {
            throw new Error('本地文件不存在，可能已被系统清理');
          }
          const raw = await f.text();
          if (!cancelled) {
            setTextContent(raw);
          }
        } catch (err) {
          if (!cancelled) {
            setTextError(
              err instanceof Error ? err.message : '读取文本文件内容失败'
            );
          }
        } finally {
          if (!cancelled) setTextLoading(false);
        }
      })();
      return () => {
        cancelled = true;
      };
    }

    if (previewKind === 'pdf') {
      setPdfStatus('loading');
      setPdfHtml(null);
      setPdfBase64(null);
      setPdfStageText('正在加载内置 PDF 阅读引擎（首次使用会自动缓存供离线阅读）...');

      (async () => {
        try {
          const f = new File(resource.uriOrUrl);
          if (!f.exists) {
            throw new Error('本地 PDF 文件不存在，可能已被系统清理');
          }
          const [bundle, b64] = await Promise.all([
            loadPdfJsBundle(),
            f.base64(),
          ]);
          if (cancelled) return;
          setPdfStageText('正在打开 PDF 页面...');
          setPdfBase64(b64);
          setPdfHtml(buildPdfViewerHtml(bundle.libCode, bundle.workerCode));
        } catch (err) {
          if (!cancelled) {
            setPdfStatus('error');
            setPdfError(
              err instanceof Error ? err.message : '无法加载内置 PDF 阅读器'
            );
          }
        }
      })();

      return () => {
        cancelled = true;
      };
    }

    if (previewKind === 'external') {
      try {
        const f = new File(resource.uriOrUrl);
        if (f.exists && typeof f.size === 'number') {
          setFileSizeBytes(f.size);
        }
      } catch {
        // Ignore file size lookup failure
      }
    }
  }, [visible, resource, previewKind, imageSlides]);

  const handleWebViewMessage = useCallback(
    (event: WebViewMessageEvent) => {
      try {
        const msg = JSON.parse(event.nativeEvent.data) as {
          type?: string;
          message?: string;
        };
        if (msg.type === 'ready' && pdfBase64 && webViewRef.current) {
          for (let i = 0; i < pdfBase64.length; i += BASE64_CHUNK_SIZE) {
            const chunk = pdfBase64.slice(i, i + BASE64_CHUNK_SIZE);
            webViewRef.current.injectJavaScript(
              `window.__pushPdfChunk(${JSON.stringify(chunk)}); true;`
            );
          }
          webViewRef.current.injectJavaScript('window.__finishPdfLoad(); true;');
        } else if (msg.type === 'loaded') {
          setPdfStatus('ready');
        } else if (msg.type === 'error') {
          setPdfStatus('error');
          setPdfError(msg.message || 'PDF 页面解析失败');
        }
      } catch {
        // Ignore malformed messages
      }
    },
    [pdfBase64]
  );

  const handleOpenExternal = useCallback(async () => {
    const target = currentDisplayedResource;
    if (!target) return;
    try {
      if (target.sourceType === 'wechat_local') {
        const canShare = await Sharing.isAvailableAsync();
        if (canShare) {
          await Sharing.shareAsync(target.uriOrUrl, {
            mimeType: target.mimeType || undefined,
            dialogTitle: `使用其他应用打开：${target.title}`,
          });
          return;
        }
      }
      await Linking.openURL(target.uriOrUrl);
    } catch {
      onToast('无法调用外部应用打开该资料，请确认文件完整或手机已安装对应阅读器');
    }
  }, [currentDisplayedResource, onToast]);

  const handleCopyText = useCallback(async () => {
    if (!textContent) return;
    await Clipboard.setStringAsync(textContent);
    onToast('已复制全文到剪贴板');
  }, [textContent, onToast]);

  const handleExtractKeyPoints = useCallback(async () => {
    const target = currentDisplayedResource;
    if (!target || extractingAI) return;
    const kind = classifyResourcePreview(target);
    if (kind !== 'image' && kind !== 'text') return;

    setExtractingAI(true);
    try {
      let summary = '';
      if (kind === 'image') {
        const f = new File(target.uriOrUrl);
        if (!f.exists) throw new Error('本地图片不存在');
        const b64 = await f.base64();
        summary = await extractStudyResourceKeyPoints({
          title: target.title,
          subject: target.subject,
          kind: 'image',
          imageBase64: b64,
          config: aiConfig,
        });
      } else {
        summary = await extractStudyResourceKeyPoints({
          title: target.title,
          subject: target.subject,
          kind: 'text',
          textContent,
          config: aiConfig,
        });
      }

      const mergedNotes = target.notes
        ? `${target.notes}\n\n【AI 重点提炼】\n${summary}`
        : `【AI 重点提炼】\n${summary}`;
      await updateStudyResource({
        ...target,
        notes: mergedNotes,
      });
      onToast('✨ 已提炼重点并存入资料备注，支持搜索检索！');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '提炼失败';
      onToast(
        msg === 'MISSING_API_KEY'
          ? '请先在「设置与AI」填写大模型 API Key'
          : msg
      );
    } finally {
      setExtractingAI(false);
    }
  }, [
    aiConfig,
    currentDisplayedResource,
    extractingAI,
    onToast,
    textContent,
    updateStudyResource,
  ]);

  const handleImageScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const idx = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);
      if (idx >= 0 && idx < imageSlides.length) {
        setActiveImageIndex(idx);
      }
    },
    [imageSlides.length]
  );

  const goImageOffset = useCallback(
    (delta: number) => {
      const next = Math.max(0, Math.min(imageSlides.length - 1, activeImageIndex + delta));
      if (next === activeImageIndex) return;
      setActiveImageIndex(next);
      imageListRef.current?.scrollToIndex({ index: next, animated: true });
    },
    [activeImageIndex, imageSlides.length]
  );

  if (!visible || !resource) return null;

  const isDarkTheme = previewKind === 'image' || previewKind === 'pdf';
  const headerBg = isDarkTheme ? '#0F172A' : THEME.surface;
  const headerTextColor = isDarkTheme ? '#F8FAFC' : THEME.textPrimary;
  const headerSubColor = isDarkTheme ? '#94A3B8' : THEME.textSecondary;
  const headerBorder = isDarkTheme ? '#1E293B' : THEME.border;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent={false}
    >
      <SafeAreaView
        style={[
          styles.safeRoot,
          { backgroundColor: isDarkTheme ? '#0F172A' : THEME.bg },
        ]}
      >
        {/* Top Viewer Bar */}
        <View
          style={[
            styles.headerBar,
            { backgroundColor: headerBg, borderBottomColor: headerBorder },
          ]}
        >
          <Pressable onPress={onClose} hitSlop={10} style={styles.iconBtn}>
            <Ionicons name="arrow-back" size={22} color={headerTextColor} />
          </Pressable>

          <View style={styles.headerCenter}>
            <Text
              style={[styles.headerTitle, { color: headerTextColor }]}
              numberOfLines={1}
            >
              {currentDisplayedResource?.title ?? resource.title}
            </Text>
            <Text
              style={[styles.headerSub, { color: headerSubColor }]}
              numberOfLines={1}
            >
              {currentDisplayedResource?.subject ?? resource.subject}
              {previewKind === 'image' && imageSlides.length > 1
                ? ` · 第 ${activeImageIndex + 1} / ${imageSlides.length} 张`
                : ''}
            </Text>
          </View>

          {previewKind === 'image' || previewKind === 'text' ? (
            <Pressable
              onPress={() => void handleExtractKeyPoints()}
              disabled={extractingAI}
              hitSlop={6}
              style={styles.aiPillBtn}
            >
              {extractingAI ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="sparkles" size={14} color="#FFFFFF" />
              )}
              <Text style={styles.aiPillBtnText}>
                {extractingAI ? '提炼中' : 'AI提炼'}
              </Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={() => {
              if (currentDisplayedResource) onEdit(currentDisplayedResource);
            }}
            hitSlop={8}
            style={styles.iconBtn}
          >
            <Ionicons name="create-outline" size={20} color={headerTextColor} />
          </Pressable>

          <Pressable
            onPress={handleOpenExternal}
            hitSlop={8}
            style={styles.iconBtn}
          >
            <Ionicons name="open-outline" size={20} color={headerTextColor} />
          </Pressable>
        </View>

        {/* 1. In-App Image Gallery Viewer */}
        {previewKind === 'image' ? (
          <View style={styles.imageViewerBody}>
            <FlatList
              ref={imageListRef}
              data={imageSlides}
              keyExtractor={(item) => item.id}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={handleImageScrollEnd}
              getItemLayout={(_, index) => ({
                length: SCREEN_WIDTH,
                offset: SCREEN_WIDTH * index,
                index,
              })}
              renderItem={({ item }) => (
                <View style={styles.imageSlide}>
                  <Image
                    source={{ uri: item.uriOrUrl }}
                    style={styles.fullImage}
                    resizeMode="contain"
                  />
                </View>
              )}
            />

            {imageSlides.length > 1 ? (
              <View style={styles.imageNavRow} pointerEvents="box-none">
                <Pressable
                  style={[
                    styles.navCircleBtn,
                    activeImageIndex === 0 && styles.navCircleBtnDisabled,
                  ]}
                  disabled={activeImageIndex === 0}
                  onPress={() => goImageOffset(-1)}
                >
                  <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
                </Pressable>
                <Pressable
                  style={[
                    styles.navCircleBtn,
                    activeImageIndex >= imageSlides.length - 1 &&
                      styles.navCircleBtnDisabled,
                  ]}
                  disabled={activeImageIndex >= imageSlides.length - 1}
                  onPress={() => goImageOffset(1)}
                >
                  <Ionicons name="chevron-forward" size={22} color="#FFFFFF" />
                </Pressable>
              </View>
            ) : null}

            {currentDisplayedResource?.notes ? (
              <View style={styles.imageCaptionBar}>
                <Text style={styles.imageCaptionText} numberOfLines={3}>
                  {currentDisplayedResource.notes}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* 2. In-App Text / Markdown / Code Viewer */}
        {previewKind === 'text' ? (
          <View style={styles.flexBody}>
            <View style={styles.textToolBar}>
              <View style={styles.textToolGroup}>
                <Pressable
                  style={styles.toolChip}
                  onPress={() => setFontSize((s) => Math.max(12, s - 2))}
                >
                  <Text style={styles.toolChipText}>A-</Text>
                </Pressable>
                <Text style={styles.fontSizeLabel}>{fontSize}px</Text>
                <Pressable
                  style={styles.toolChip}
                  onPress={() => setFontSize((s) => Math.min(26, s + 2))}
                >
                  <Text style={styles.toolChipText}>A+</Text>
                </Pressable>
                <Pressable
                  style={[styles.toolChip, monoMode && styles.toolChipActive]}
                  onPress={() => setMonoMode((v) => !v)}
                >
                  <Text
                    style={[
                      styles.toolChipText,
                      monoMode && styles.toolChipTextActive,
                    ]}
                  >
                    等宽
                  </Text>
                </Pressable>
              </View>

              <Pressable style={styles.toolChip} onPress={handleCopyText}>
                <Ionicons name="copy-outline" size={14} color={THEME.primary} />
                <Text style={[styles.toolChipText, { color: THEME.primary }]}>
                  复制全文
                </Text>
              </Pressable>
            </View>

            {textLoading ? (
              <View style={styles.centerBox}>
                <ActivityIndicator size="large" color={THEME.primary} />
                <Text style={styles.centerHint}>正在读取文件内容...</Text>
              </View>
            ) : textError ? (
              <View style={styles.centerBox}>
                <Ionicons
                  name="alert-circle-outline"
                  size={40}
                  color={THEME.danger}
                />
                <Text style={styles.errorText}>{textError}</Text>
                <Pressable
                  style={styles.primaryFallbackBtn}
                  onPress={handleOpenExternal}
                >
                  <Text style={styles.primaryFallbackBtnText}>
                    尝试用其他应用打开
                  </Text>
                </Pressable>
              </View>
            ) : (
              <ScrollView
                style={styles.textScroll}
                contentContainerStyle={styles.textScrollContent}
              >
                {resource.notes ? (
                  <View style={styles.noteBanner}>
                    <Text style={styles.noteBannerLabel}>我的备注</Text>
                    <Text style={styles.noteBannerBody}>{resource.notes}</Text>
                  </View>
                ) : null}
                <Text
                  selectable
                  style={[
                    styles.textBody,
                    {
                      fontSize,
                      lineHeight: Math.round(fontSize * 1.65),
                      fontFamily: monoMode ? 'monospace' : undefined,
                    },
                  ]}
                >
                  {textContent || '（文件内容为空）'}
                </Text>
              </ScrollView>
            )}
          </View>
        ) : null}

        {/* 3. In-App PDF Reader (WebView + Cached PDF.js) */}
        {previewKind === 'pdf' ? (
          <View style={styles.flexBody}>
            {pdfStatus === 'error' ? (
              <View style={styles.centerBoxDark}>
                <Ionicons
                  name="document-text-outline"
                  size={44}
                  color="#94A3B8"
                />
                <Text style={styles.darkErrorTitle}>内置 PDF 阅读器暂未就绪</Text>
                <Text style={styles.darkErrorSub}>
                  {pdfError || '首次加载内置 PDF 引擎需要联网缓存一次，之后即可完全离线阅读。'}
                </Text>
                <Pressable
                  style={styles.primaryFallbackBtn}
                  onPress={handleOpenExternal}
                >
                  <Ionicons name="open-outline" size={16} color="#FFFFFF" />
                  <Text style={styles.primaryFallbackBtnText}>
                    用本机 WPS / PDF 阅读器打开
                  </Text>
                </Pressable>
              </View>
            ) : pdfHtml ? (
              <WebView<{}>
                ref={webViewRef}
                originWhitelist={['*']}
                source={{ html: pdfHtml }}
                javaScriptEnabled
                domStorageEnabled
                allowFileAccess
                onMessage={handleWebViewMessage}
                style={styles.webView}
              />
            ) : (
              <View style={styles.centerBoxDark}>
                <ActivityIndicator size="large" color="#818CF8" />
                <Text style={styles.darkLoadingText}>{pdfStageText}</Text>
              </View>
            )}
          </View>
        ) : null}

        {/* 4. In-App Web / Google Drive Viewer (Hardened HTTPS-only sandbox) */}
        {previewKind === 'web' ? (
          <View style={styles.flexBody}>
            <WebView<{}>
              source={{ uri: resource.uriOrUrl }}
              originWhitelist={['https://*']}
              javaScriptEnabled
              domStorageEnabled
              allowFileAccess={false}
              allowUniversalAccessFromFileURLs={false}
              onShouldStartLoadWithRequest={(req) =>
                /^https:\/\//i.test(req.url)
              }
              startInLoadingState
              renderLoading={() => (
                <View style={styles.centerBox}>
                  <ActivityIndicator size="large" color={THEME.primary} />
                  <Text style={styles.centerHint}>正在加载在线资料...</Text>
                </View>
              )}
              style={styles.webView}
            />
          </View>
        ) : null}

        {/* 5. Office / Other Binary File Card + External Open */}
        {previewKind === 'external' ? (
          <ScrollView contentContainerStyle={styles.externalWrap}>
            <View style={styles.externalCard}>
              <View style={styles.externalIconWrap}>
                <Ionicons
                  name={
                    /\.(ppt|pptx)$/i.test(resource.title)
                      ? 'easel'
                      : /\.(doc|docx)$/i.test(resource.title)
                        ? 'document'
                        : 'folder-open'
                  }
                  size={38}
                  color={THEME.primary}
                />
              </View>

              <Text style={styles.externalTitle}>{resource.title}</Text>
              <Text style={styles.externalMeta}>
                所属学科：{resource.subject}
                {fileSizeBytes ? ` · ${formatBytes(fileSizeBytes)}` : ''}
              </Text>

              {resource.tags.length > 0 ? (
                <View style={styles.externalTagsRow}>
                  {resource.tags.map((t) => (
                    <View key={t} style={styles.externalTag}>
                      <Text style={styles.externalTagText}>{t}</Text>
                    </View>
                  ))}
                </View>
              ) : null}

              {resource.notes ? (
                <View style={styles.externalNotesBox}>
                  <Text style={styles.externalNotesLabel}>资料备注</Text>
                  <Text style={styles.externalNotesText}>{resource.notes}</Text>
                </View>
              ) : null}

              <Text style={styles.externalHint}>
                PPT / Word / 压缩包等复杂格式建议使用手机上的 WPS 或系统自带文档查看器打开，排版最完整。
              </Text>

              <Pressable
                style={styles.primaryFallbackBtn}
                onPress={handleOpenExternal}
              >
                <Ionicons name="open-outline" size={18} color="#FFFFFF" />
                <Text style={styles.primaryFallbackBtnText}>
                  用本机应用打开（如 WPS）
                </Text>
              </Pressable>

              <Pressable
                style={styles.secondaryEditBtn}
                onPress={() => onEdit(resource)}
              >
                <Ionicons name="create-outline" size={16} color={THEME.primary} />
                <Text style={styles.secondaryEditBtnText}>修改学科分类与备注</Text>
              </Pressable>
            </View>
          </ScrollView>
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

function createStyles(THEME: ThemePalette) {
  return StyleSheet.create({
  safeRoot: {
    flex: 1,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 6,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  headerSub: {
    fontSize: 11,
    marginTop: 1,
  },
  flexBody: {
    flex: 1,
  },
  webView: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  imageViewerBody: {
    flex: 1,
    backgroundColor: '#020617',
    justifyContent: 'center',
  },
  imageSlide: {
    width: SCREEN_WIDTH,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
  },
  fullImage: {
    width: '100%',
    height: '100%',
  },
  imageNavRow: {
    position: 'absolute',
    left: 12,
    right: 12,
    top: '46%',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  navCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navCircleBtnDisabled: {
    opacity: 0.25,
  },
  imageCaptionBar: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: 16,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
  },
  imageCaptionText: {
    color: '#E2E8F0',
    fontSize: 12,
    lineHeight: 18,
  },
  textToolBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: THEME.surface,
    borderBottomWidth: 1,
    borderBottomColor: THEME.border,
  },
  textToolGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  toolChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: THEME.bg,
    borderWidth: 1,
    borderColor: THEME.border,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  toolChipActive: {
    backgroundColor: THEME.primarySoft,
    borderColor: THEME.primary,
  },
  toolChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.textPrimary,
  },
  toolChipTextActive: {
    color: THEME.primary,
  },
  fontSizeLabel: {
    fontSize: 12,
    color: THEME.textSecondary,
    minWidth: 34,
    textAlign: 'center',
  },
  textScroll: {
    flex: 1,
    backgroundColor: THEME.surface,
  },
  textScrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  noteBanner: {
    backgroundColor: THEME.primarySoft,
    borderRadius: 10,
    padding: 10,
    marginBottom: 14,
  },
  noteBannerLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.primary,
    marginBottom: 2,
  },
  noteBannerBody: {
    fontSize: 13,
    color: THEME.textPrimary,
    lineHeight: 19,
  },
  textBody: {
    color: THEME.textPrimary,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  centerBoxDark: {
    flex: 1,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 26,
    gap: 12,
  },
  centerHint: {
    fontSize: 13,
    color: THEME.textSecondary,
  },
  darkLoadingText: {
    fontSize: 13,
    color: '#CBD5E1',
    textAlign: 'center',
    lineHeight: 20,
  },
  darkErrorTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#F8FAFC',
    marginTop: 4,
  },
  darkErrorSub: {
    fontSize: 13,
    color: '#94A3B8',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 6,
  },
  errorText: {
    fontSize: 13,
    color: THEME.danger,
    textAlign: 'center',
    lineHeight: 20,
  },
  primaryFallbackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: THEME.primary,
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 12,
    width: '100%',
    maxWidth: 280,
  },
  primaryFallbackBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  externalWrap: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
  },
  externalCard: {
    backgroundColor: THEME.surface,
    borderRadius: 20,
    padding: 22,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: THEME.border,
    gap: 10,
  },
  externalIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 20,
    backgroundColor: THEME.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  externalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: THEME.textPrimary,
    textAlign: 'center',
  },
  externalMeta: {
    fontSize: 13,
    color: THEME.textSecondary,
  },
  externalTagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
  },
  externalTag: {
    backgroundColor: THEME.bg,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  externalTagText: {
    fontSize: 11,
    fontWeight: '600',
    color: THEME.textSecondary,
  },
  externalNotesBox: {
    width: '100%',
    backgroundColor: THEME.bg,
    borderRadius: 12,
    padding: 12,
    marginTop: 4,
  },
  externalNotesLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.textSecondary,
    marginBottom: 4,
  },
  externalNotesText: {
    fontSize: 13,
    color: THEME.textPrimary,
    lineHeight: 19,
  },
  externalHint: {
    fontSize: 12,
    color: THEME.textMuted,
    textAlign: 'center',
    lineHeight: 18,
    marginVertical: 4,
  },
  secondaryEditBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: THEME.primarySoft,
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 11,
    width: '100%',
    maxWidth: 280,
  },
  secondaryEditBtnText: {
    color: THEME.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  aiPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: THEME.primary,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 9,
  },
  aiPillBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
});
}
