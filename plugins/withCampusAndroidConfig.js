const {
  withAndroidManifest,
  withMainActivity,
  withAppBuildGradle,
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

module.exports = function withCampusAndroidConfig(config) {
  config = withCampusAndroidPermissionsAndShareFilter(config);
  config = withCampusShareMainActivityBridge(config);
  config = withCampusReleaseSigning(config);
  return config;
};
