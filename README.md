# 不鸽 (Buge) — 大学生智能日程、课表与资料库 App

专为大学生打造的 **Android 本地优先（Local-First）** 智能日程、课表与语音闹钟小助手。零服务器成本，所有数据与课表保存在手机本地 SQLite，API Key 加密存储在手机硬件安全区。

## 核心功能

1. **多模态随手记 → 智能排时间线**
   - 支持**传聊天截图**、**一键读取刚复制的群消息**，以及从微信/QQ直接点击**系统“分享”投喂到本应用**。
   - 自动识别事项名称、所属课程、截止时间、提交地点与阶梯提醒。
2. **安全可控的“变更对比卡片 (Before → After)”迭代与一键回滚**
   - 遇到“高数作业顺延到周日”“实验改教室”等新截图时，AI 自动匹配本地未完成事项，弹出**变更对比卡片**确认后再覆盖。
   - 每次迭代自动记录历史快照，详情页支持**一键撤回任意旧版本**。
3. **照片转大学生专属课表 + 课前提醒**
   - 拍一张教务课表截图，自动提取课程、教室、教师、节次与周次（完美支持 `1-16周`、`1-15单周`、`2-16双周`、`1-5,8-12周`）。
   - 支持**校准当前教学周**与**学校 12 节课作息时间表**（亦可拍学校作息表自动识别时间），自动在课前弹窗提醒上课教室。
4. **一句话定手机“系统真闹钟” & 防杀后台双保险**
   - 按住底部语音键（或输入一句话，如*“明天早上七点二十定个闹钟抢体育课”*），直接调用 Android 原生 `SET_ALARM` 接口写入手机出厂自带「时钟」App，彻底无惧后台被杀。
   - DDL 支持**本地多级精确通知 + 自动双向同步至手机系统日历**双保险。

---

## 快速上手与真机运行指南（Windows 环境）

### 方式一：立刻在手机上扫码体验与热更新调试（最快，1分钟启动）

1. 在安卓手机上安装 **Expo Go**（或使用下方打包出的独立 APK）。
2. 确保手机和当前 Windows 电脑连在**同一个 Wi-Fi（或手机开热点给电脑）**。
3. 在当前目录运行：
   ```powershell
   npm.cmd start
   ```
4. 用手机扫码即可实时预览；进 App 后无需填 Key 也可直接在首页或「设置 → 免 API Key 交互演示沙盒」实测全部流程！
   > 注：在 Powershell 若遇到 `.ps1` 脚本策略拦截，请使用 `npm.cmd` 和 `npx.cmd` 代替 `npm` / `npx`。

### 方式二：免费云端打包独立 `.apk` 安装到手机（解锁 0 点击静默定系统真闹钟 + 微信系统分享直达）

无需在电脑上安装十几 GB 的 Android Studio，任选以下一种免费云构建即可产出独立 `.apk`：

#### 路线 A：使用 Expo 官方 EAS 云打包（推荐）
```powershell
npx.cmd eas-cli login
npx.cmd eas-cli build -p android --profile apk
```
等待云端编译完成后，命令行会直接给出 `.apk` 下载链接与二维码，用安卓手机扫码下载安装即可长期独立使用。后续我们迭代新功能重新打包安装时，相同包名 `com.campus.ddlassistant` 会自动无损保留手机里的所有课表与 DDL 数据。

#### 路线 B：使用内置 GitHub Actions 无限次免费编译 APK
本项目已配好 `.github/workflows/build-android-apk.yml`。只需将代码推送到你的 GitHub 仓库（私有仓库亦可），在仓库的 **Actions → Build Standalone Android APK** 页面点击 **Run workflow**，约 5 分钟即可直接下载编译好的 `app-release.apk`。

---

## 推荐大模型 API Key 获取（国内直连、极低成本）

- **识图 + 课表解析 + 文本推理**：推荐 [阿里云百炼 (通义千问)](https://bailian.console.aliyun.com/)（新用户赠送免费额度，在 App 设置页默认已预置 `qwen-vl-max-latest` 与 `qwen-plus`）或 [硅基流动 SiliconFlow](https://cloud.siliconflow.cn/)。
- **按住说话语音秒转文字**：推荐在 [硅基流动 SiliconFlow](https://cloud.siliconflow.cn/) 免费注册获取 API Key，填入 App 设置页的「语音转写 Key」，即可免费调用 `FunAudioLLM/SenseVoiceSmall` 中文极速语音识别。
