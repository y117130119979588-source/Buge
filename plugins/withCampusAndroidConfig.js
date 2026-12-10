const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withMainActivity,
  withAppBuildGradle,
  withDangerousMod,
} = require('expo/config-plugins');

/**
 * Official Expo Config Plugin for Campus DDL Assistant:
 * 1. Declares Android SET_ALARM, SCHEDULE_EXACT_ALARM, CALENDAR, RECORD_AUDIO, and POST_NOTIFICATIONS permissions.
 * 2. Registers Android System Share Sheet (ACTION_SEND for text/plain & image/*) on MainActivity.
 * 3. Bridges incoming ACTION_SEND intents in MainActivity.kt directly into a deep link
 *    (campusddl://share?text=... or campusddl://share?imageUri=...) so expo-linking receives
 *    WeChat/QQ shared screenshots & text natively without fragile 3rd-party C++/Gradle libraries.
 */
function withCampusAndroidPermissionsAndShareFilter(config) {
  return withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults.manifest;
    if (!manifest['uses-permission']) {
      manifest['uses-permission'] = [];
    }

    const requiredPermissions = [
      'com.android.alarm.permission.SET_ALARM',
      'android.permission.SCHEDULE_EXACT_ALARM',
      'android.permission.POST_NOTIFICATIONS',
      'android.permission.READ_CALENDAR',
      'android.permission.WRITE_CALENDAR',
      'android.permission.RECORD_AUDIO',
      'android.permission.VIBRATE',
      'android.permission.REQUEST_INSTALL_PACKAGES',
    ];

    for (const perm of requiredPermissions) {
      const exists = manifest['uses-permission'].some(
        (p) => p.$ && p.$['android:name'] === perm
      );
      if (!exists) {
        manifest['uses-permission'].push({
          $: { 'android:name': perm },
        });
      }
    }

    const app = manifest.application?.[0];
    if (app && app.$) {
      // Security hardening: disable ADB backup extraction & cleartext HTTP traffic
      app.$['android:allowBackup'] = 'false';
      app.$['android:usesCleartextTraffic'] = 'false';
    }
    const mainActivity = app?.activity?.find(
      (a) => a.$?.['android:name'] === '.MainActivity'
    );

    if (mainActivity) {
      mainActivity.$['android:launchMode'] = 'singleTask';
      if (!mainActivity['intent-filter']) {
        mainActivity['intent-filter'] = [];
      }

      const hasShareText = mainActivity['intent-filter'].some((f) =>
        f.data?.some((d) => d.$?.['android:mimeType'] === 'text/plain')
      );

      if (!hasShareText) {
        mainActivity['intent-filter'].push({
          action: [{ $: { 'android:name': 'android.intent.action.SEND' } }],
          category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
          data: [{ $: { 'android:mimeType': 'text/plain' } }],
        });
        mainActivity['intent-filter'].push({
          action: [{ $: { 'android:name': 'android.intent.action.SEND' } }],
          category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
          data: [{ $: { 'android:mimeType': 'image/*' } }],
        });
        // Accept documents shared or "Open with..." from WeChat (PDF/PPT/Word/etc.)
        const docMimes = [
          'application/pdf',
          'application/msword',
          'application/vnd.ms-powerpoint',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        ];
        mainActivity['intent-filter'].push({
          action: [
            { $: { 'android:name': 'android.intent.action.SEND' } },
            { $: { 'android:name': 'android.intent.action.VIEW' } },
          ],
          category: [
            { $: { 'android:name': 'android.intent.category.DEFAULT' } },
            { $: { 'android:name': 'android.intent.category.BROWSABLE' } },
          ],
          data: docMimes.map((m) => ({ $: { 'android:mimeType': m } })),
        });
      }
    }

    if (app) {
      if (!app.receiver) {
        app.receiver = [];
      }
      const hasWidget = app.receiver.some(
        (r) => r.$ && r.$['android:name'] === '.CampusWidgetProvider'
      );
      if (!hasWidget) {
        app.receiver.push({
          $: {
            'android:name': '.CampusWidgetProvider',
            'android:exported': 'true',
            'android:label': '不鸽 · 下一节与DDL',
          },
          'intent-filter': [
            {
              action: [
                { $: { 'android:name': 'android.appwidget.action.APPWIDGET_UPDATE' } },
              ],
            },
          ],
          'meta-data': [
            {
              $: {
                'android:name': 'android.appwidget.provider',
                'android:resource': '@xml/buge_widget_info',
              },
            },
          ],
        });
      }
    }

    return modConfig;
  });
}

function withCampusShareMainActivityBridge(config) {
  return withMainActivity(config, (modConfig) => {
    let contents = modConfig.modResults.contents;
    if (contents.includes('handleCampusShareIntent')) {
      return modConfig;
    }

    // Add Kotlin imports after package declaration
    contents = contents.replace(
      /^(package\s+[^\n]+\n)/m,
      `$1import android.content.Intent\nimport android.net.Uri\nimport android.provider.OpenableColumns\nimport java.io.File\nimport java.io.FileOutputStream\n`
    );

    const helperCode = `
  private fun resolveDisplayName(uri: Uri, fallback: String): String {
    try {
      contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
        if (cursor.moveToFirst()) {
          val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
          if (idx >= 0) {
            val name = cursor.getString(idx)
            if (!name.isNullOrBlank()) return name
          }
        }
      }
    } catch (_: Exception) {}
    return fallback
  }

  private fun handleCampusShareIntent(intent: Intent?) {
    if (intent == null) return
    val action = intent.action ?: return
    val type = intent.type ?: ""
    try {
      if (action == Intent.ACTION_SEND && type == "text/plain") {
        val sharedText = intent.getStringExtra(Intent.EXTRA_TEXT)
        if (!sharedText.isNullOrBlank()) {
          intent.action = Intent.ACTION_VIEW
          intent.data = Uri.parse("campusddl://share?text=" + Uri.encode(sharedText))
        }
      } else if (action == Intent.ACTION_SEND && type.startsWith("image/")) {
        @Suppress("DEPRECATION")
        val streamUri = intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
        if (streamUri != null) {
          val outFile = File(cacheDir, "shared_img_" + System.currentTimeMillis() + ".jpg")
          contentResolver.openInputStream(streamUri)?.use { input ->
            FileOutputStream(outFile).use { output -> input.copyTo(output) }
          }
          intent.action = Intent.ACTION_VIEW
          intent.data = Uri.parse("campusddl://share?imageUri=" + Uri.encode(Uri.fromFile(outFile).toString()))
        }
      } else if ((action == Intent.ACTION_SEND || action == Intent.ACTION_VIEW) && type.startsWith("application/")) {
        @Suppress("DEPRECATION")
        val docUri = if (action == Intent.ACTION_SEND) intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM) else intent.data
        if (docUri != null) {
          val displayName = resolveDisplayName(docUri, "微信归档文件_" + System.currentTimeMillis() + ".pdf")
          val cleanBase = displayName.map { ch -> if (ch.isLetterOrDigit() || ch == '.' || ch == '_' || ch == '-') ch else '_' }.joinToString("")
          val safeFileName = "doc_" + System.currentTimeMillis() + "_" + cleanBase
          val outFile = File(cacheDir, safeFileName)
          contentResolver.openInputStream(docUri)?.use { input ->
            FileOutputStream(outFile).use { output -> input.copyTo(output) }
          }
          intent.action = Intent.ACTION_VIEW
          intent.data = Uri.parse(
            "campusddl://archive?fileUri=" + Uri.encode(Uri.fromFile(outFile).toString()) +
            "&fileName=" + Uri.encode(displayName) +
            "&mimeType=" + Uri.encode(type)
          )
        }
      }
    } catch (_: Exception) {}
  }

  override fun onNewIntent(intent: Intent) {
    handleCampusShareIntent(intent)
    super.onNewIntent(intent)
    setIntent(intent)
  }
`;

    // Hook into onCreate before super.onCreate
    if (contents.includes('super.onCreate(')) {
      contents = contents.replace(
        'super.onCreate(',
        'handleCampusShareIntent(intent)\n    super.onCreate('
      );
    }

    // Insert helper method right before final closing brace of MainActivity class
    const lastBraceIdx = contents.lastIndexOf('}');
    if (lastBraceIdx !== -1) {
      contents =
        contents.slice(0, lastBraceIdx) + helperCode + '\n' + contents.slice(lastBraceIdx);
    }

    modConfig.modResults.contents = contents;
    return modConfig;
  });
}

function withCampusReleaseSigning(config) {
  return withAppBuildGradle(config, (modConfig) => {
    let contents = modConfig.modResults.contents;
    if (contents.includes('BUGE_RELEASE_KEYSTORE_PATH')) {
      return modConfig;
    }

    const releaseSigningBlock = `    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
            enableV1Signing = true
            enableV2Signing = true
        }
        release {
            def ksPath = System.getenv("BUGE_RELEASE_KEYSTORE_PATH")
            if (ksPath != null && new File(ksPath).exists()) {
                storeFile file(ksPath)
                storePassword System.getenv("RELEASE_STORE_PASSWORD")
                keyAlias System.getenv("RELEASE_KEY_ALIAS")
                keyPassword System.getenv("RELEASE_KEY_PASSWORD")
            } else {
                storeFile file('debug.keystore')
                storePassword 'android'
                keyAlias 'androiddebugkey'
                keyPassword 'android'
            }
            enableV1Signing = true
            enableV2Signing = true
        }
    }`;

    contents = contents.replace(
      /\s*signingConfigs\s*\{[\s\S]*?\n\s*\}\s*(?=\n\s*buildTypes)/m,
      `\n${releaseSigningBlock}\n`
    );

    contents = contents.replace(
      /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/m,
      '$1signingConfig signingConfigs.release'
    );

    modConfig.modResults.contents = contents;
    return modConfig;
  });
}

function withCampusHomeWidget(config) {
  return withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const projectRoot = modConfig.modRequest.platformProjectRoot;
      const resDir = path.join(projectRoot, 'app', 'src', 'main', 'res');
      const drawableDir = path.join(resDir, 'drawable');
      const layoutDir = path.join(resDir, 'layout');
      const xmlDir = path.join(resDir, 'xml');
      const pkgDir = path.join(
        projectRoot,
        'app',
        'src',
        'main',
        'java',
        'com',
        'campus',
        'ddlassistant'
      );

      for (const d of [drawableDir, layoutDir, xmlDir, pkgDir]) {
        fs.mkdirSync(d, { recursive: true });
      }

      fs.writeFileSync(
        path.join(drawableDir, 'buge_widget_bg.xml'),
        `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#EE111827" />
    <corners android:radius="18dp" />
    <stroke android:width="1dp" android:color="#4F46E5" />
</shape>
`,
        'utf8'
      );

      fs.writeFileSync(
        path.join(xmlDir, 'buge_widget_info.xml'),
        `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:minWidth="250dp"
    android:minHeight="110dp"
    android:targetCellWidth="4"
    android:targetCellHeight="2"
    android:updatePeriodMillis="1800000"
    android:initialLayout="@layout/buge_widget_layout"
    android:resizeMode="horizontal|vertical"
    android:widgetCategory="home_screen" />
`,
        'utf8'
      );

      fs.writeFileSync(
        path.join(layoutDir, 'buge_widget_layout.xml'),
        `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/widget_root"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:orientation="vertical"
    android:background="@drawable/buge_widget_bg"
    android:padding="12dp">

    <TextView
        android:id="@+id/widget_header"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:text="不鸽 · 今日速览"
        android:textColor="#A5B4FC"
        android:textSize="11sp"
        android:textStyle="bold" />

    <TextView
        android:id="@+id/widget_next_class"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_marginTop="4dp"
        android:text="打开不鸽同步今日课表"
        android:textColor="#FFFFFF"
        android:textSize="14sp"
        android:textStyle="bold"
        android:maxLines="1"
        android:ellipsize="end" />

    <TextView
        android:id="@+id/widget_next_meta"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:text="点击进入查看完整时间线"
        android:textColor="#CBD5E1"
        android:textSize="11sp"
        android:maxLines="1"
        android:ellipsize="end" />

    <TextView
        android:id="@+id/widget_ddl_list"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_marginTop="6dp"
        android:text="暂无待办 DDL"
        android:textColor="#E2E8F0"
        android:textSize="12sp"
        android:lineSpacingExtra="2dp"
        android:maxLines="3"
        android:ellipsize="end" />
</LinearLayout>
`,
        'utf8'
      );

      fs.writeFileSync(
        path.join(pkgDir, 'CampusWidgetProvider.kt'),
        `package com.campus.ddlassistant

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import org.json.JSONObject
import java.io.File

class CampusWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetIds: IntArray
  ) {
    for (appWidgetId in appWidgetIds) {
      updateSingleWidget(context, appWidgetManager, appWidgetId)
    }
  }

  private fun updateSingleWidget(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetId: Int
  ) {
    val views = RemoteViews(context.packageName, R.layout.buge_widget_layout)

    var nextClassTitle = "打开不鸽同步今日课表"
    var nextClassMeta = "点击查看完整课表与日程"
    var ddlText = "✨ 暂无待办 DDL"

    try {
      val file = File(context.filesDir, "widget_snapshot.json")
      if (file.exists()) {
        val obj = JSONObject(file.readText())
        nextClassTitle = obj.optString("nextClassTitle", nextClassTitle)
        nextClassMeta = obj.optString("nextClassMeta", nextClassMeta)
        val arr = obj.optJSONArray("tasks")
        if (arr != null && arr.length() > 0) {
          val lines = mutableListOf<String>()
          for (i in 0 until minOf(3, arr.length())) {
            val t = arr.optJSONObject(i) ?: continue
            val title = t.optString("title", "")
            val badge = t.optString("badge", "")
            if (title.isNotBlank()) {
              lines.add("• [$badge] $title")
            }
          }
          if (lines.isNotEmpty()) {
            ddlText = lines.joinToString("\\n")
          }
        }
      }
    } catch (_: Exception) {}

    views.setTextViewText(R.id.widget_next_class, nextClassTitle)
    views.setTextViewText(R.id.widget_next_meta, nextClassMeta)
    views.setTextViewText(R.id.widget_ddl_list, ddlText)

    val launchIntent = Intent(context, MainActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
    }
    val pending = PendingIntent.getActivity(
      context,
      0,
      launchIntent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    views.setOnClickPendingIntent(R.id.widget_root, pending)
    appWidgetManager.updateAppWidget(appWidgetId, views)
  }
}
`,
        'utf8'
      );

      return modConfig;
    },
  ]);
}

module.exports = function withCampusAndroidConfig(config) {
  config = withCampusAndroidPermissionsAndShareFilter(config);
  config = withCampusShareMainActivityBridge(config);
  config = withCampusReleaseSigning(config);
  config = withCampusHomeWidget(config);
  return config;
};
