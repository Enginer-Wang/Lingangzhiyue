# 临港慧批 · AI 智慧批改系统

面向中小学的一体化智慧批改系统：**拍照识别答题卡 → AI 自动批改 → 逐题详解 → 班级学情分析 → 家校互通**。
把老师从重复性批改中解放出来，把时间还给教学本身。

> 本地零依赖全栈实现：只用 Node.js 内置模块（`node:http` + `node:sqlite`），**无需 npm install**，克隆即跑。

---

## 目录

- [功能总览](#功能总览)
- [技术栈](#技术栈)
- [快速开始](#快速开始)
- [演示账号](#演示账号)
- [目录结构](#目录结构)
- [功能路由表](#功能路由表)
- [数据模型](#数据模型)
- [核心机制](#核心机制)
- [UI 设计系统](#ui-设计系统)
- [测试](#测试)
- [常见问题](#常见问题)

---

## 功能总览

### 教师端
| 模块 | 说明 |
|---|---|
| 工作台 | 问候语 + 4 项 KPI + 快捷入口 + 批改进度 / 最近提交 / 学情概览 + 日历 / 今日日程 |
| 拍照识别批改 | 批量上传答题卡，自动识别学科与作业，逐份批改并生成原卷 |
| 班级学情分析 | 每题错误率、需讲解题目汇总（错误率 ≥ 50% 自动标记）、班级平均分 |
| 学生批改详情 | 原卷图片 + 每题识别答案 / 正确答案 / 解题步骤 |
| 布置作业 | 选题、设分值、指定班级与截止时间 |
| 任务中心 | 批改任务进度、完成 / 删除、跳转扫描 |
| 作文智批 | AI 作文评分与个性化评语 |
| 共享题库 / 单题组卷 | 题库浏览、筛选、试卷预览 |
| 视频课程 / AI 晨读 | 视频播放、语音跟读（Web Speech API） |
| 答题卡模板 | 模板管理、编辑、下载 |
| 协作群 / 题目组合 / 抽选器 / 教学乐园 | 教师协作与课堂互动工具 |

### 学生端
作业作答与提交 · 成绩列表 · 错题本 · 学习报告（可打印）· 视频课程
> 学生端**只显示对错与解题步骤，不显示正确答案**。

### 家长端
绑定子女 · 孩子学习概览 · 历史成绩 · **批改分析报告（原卷图 + 逐题详解 + 正确答案）** · 学情报告 · 个人中心（绑定/改密）

### 学校管理端
数据概览 · 学生管理 · 班级管理 · 教师管理 · 学科管理 · 学校管理 · 数据导入 · Banner 图设置 · 费用管理 · 消息通知 · 系统设置 · 个人中心

### 通用
登录 / 登出 / 注册 · 滑块验证码 · 短信登录 · 扫码登录 · 个人中心（主题、侧栏、改密）· 全局个人中心与登出入口（顶栏头像菜单）

---

## 技术栈

| 层 | 选型 |
|---|---|
| 运行时 | Node.js ≥ 22.5（使用内置 `node:sqlite`） |
| 服务 | 原生 `node:http`，零外部依赖 |
| 数据库 | SQLite（`node:sqlite` 的 `DatabaseSync`），自动建表与种子数据 |
| 模板 | 服务端字符串模板（`src/views/*`） |
| 前端 | jQuery 3.6 + Bootstrap 5 + Font Awesome + 原生 SVG/CSS |
| 样式 | 深蓝科技风设计系统（毛玻璃 / 3D 阴影 / 平滑动效） |

---

## 快速开始

```bash
# 1. 进入项目目录
cd smartviso

# 2. 启动（自动建库 + 种子数据）
node server.js
# 或
npm start
```

浏览器打开 <http://127.0.0.1:8787/>

**端口**可通过环境变量覆盖：

```bash
PORT=9000 node server.js
```

**重置数据库**（清空后重启会自动重建）：

```bash
# 停止服务后删除 data 目录内容
rm -rf data/*
node server.js
```

---

## 演示账号

密码统一为 `123456`。

| 角色 | 用户名 | 说明 |
|---|---|---|
| 教师 | `teacher` | 李建国 · 数学 |
| 教师 | `wangfang` | 王芳 · 语文 |
| 教师 | `zhangwei` | 张伟 · 英语 |
| 教师 | `liuyang` | 刘洋 · 物理 |
| 学生 | `student` | 张伟杰 |
| 学生 | `s1` … `s19` | 其他学生 |
| 家长 | `parent` | 张建国（绑定张伟杰） |
| 管理员 | `admin` | 系统管理员 |

角色入口：
- 教师 / 管理员：<http://127.0.0.1:8787/login>
- 学生：<http://127.0.0.1:8787/student/login>
- 家长：<http://127.0.0.1:8787/parent/index>

---

## 目录结构

```
smartviso/
├── server.js                  # HTTP 服务 + 静态资源 + 请求分发入口
├── package.json
├── data/                      # SQLite 数据库（运行时生成）
├── public/                    # 静态资源
│   ├── index.html             # 首页（深蓝科技风落地页）
│   ├── assets/
│   │   ├── css/
│   │   │   ├── app.css        # 兼容层：卡片/按钮/表格/顶栏用户菜单
│   │   │   ├── theme.css      # 深蓝设计系统覆盖层（毛玻璃/3D/动效）
│   │   │   ├── login.css      # 登录页样式
│   │   │   └── teacher/       # 真实站点设计系统（styles-1~4 / night / appearance）
│   │   ├── js/
│   │   │   ├── app.js         # 顶栏菜单、主题切换、全屏、toast、modal
│   │   │   ├── login.js       # 登录页交互（滑块/短信/扫码）
│   │   │   └── appearance.js  # 外观设置
│   │   ├── libs/              # jQuery / Bootstrap
│   │   └── icons/             # Font Awesome
│   └── images/                # 图片资源（含扫描原卷示意图）
└── src/
    ├── router.js              # 路由 + API 分发
    ├── db.js                  # 建表 + 种子数据
    ├── session.js             # 会话管理
    ├── util.js                # 工具函数（hash/uid/escapeHtml/JSON 响应）
    ├── render.js              # 页面外壳、侧栏、顶栏、图标、图表组件
    ├── api.js                 # 登录 / 短信 / 扫码 / 提交 / 建作业 / 仪表盘数据
    ├── crud.js                # 任务、学生、教师、班级、家长、学科、学校、设置、改密
    ├── scan.js                # 扫描批改流水线 + 班级分析
    ├── ocr.js                 # 答题卡识别引擎（可插拔）
    ├── ai.js                  # 客观题 / 简答题 / 作文评分
    └── views/
        ├── login.js           # 登录页
        ├── teacher.js         # 教师工作台
        ├── teacher_pages.js   # 学情分析、题库、组卷、协作群、视频、AI 助手
        ├── teacher_extra.js   # 任务、作业、答题卡、作文、晨读、抽选器
        ├── scan_views.js      # 扫描上传 / 班级分析 / 学生详情
        ├── student.js         # 学生端
        ├── parent.js          # 家长端
        ├── admin.js           # 学校管理端
        └── profile.js         # 个人中心
```

---

## 功能路由表

### 页面

| 角色 | 路由 |
|---|---|
| 公共 | `/` `/login` `/student/login` `/parent/index` `/register` `/forgot_password` `/logout` `/profile` |
| 教师 | `/teacher/dashboard` `/teacher/workbench` `/teacher/tasks` `/teacher/homework` `/teacher/homework/detail?id=` `/teacher/scan` `/teacher/scan/class?id=` `/teacher/scan/student?id=` `/teacher/cards` `/teacher/essay` `/teacher/reading` `/teacher/picker` `/teacher/learning_analytics` `/teacher/risk_students` `/teacher/grading_records` `/teacher/question_bank` `/teacher/question_bank/paper_center` `/teacher/groups` `/teacher/combo_list` `/teacher/video_courses` `/teacher/classes` `/game/random_picker` `/teacher/dashboard?page=game` `/teacher/dashboard?page=shixiaozhi` |
| 学生 | `/student/dashboard` `/student/homework` `/student/homework/detail?id=` `/student/scan/detail?id=` `/student/grades` `/student/wrong` `/student/report` `/student/video` |
| 家长 | `/parent/home` `/parent` `/parent/report` `/parent/profile` `/parent/paper` `/parent/scan/detail?id=` |
| 管理员 | `/school_admin/dashboard` `/school_admin/students` `/school_admin/classes` `/school_admin/teachers` `/school_admin/subjects` `/school_admin/school` `/school_admin/import` `/school_admin/workbench_banners` `/school_admin/finance` `/school_admin/notifications` `/school_admin/settings` `/school_admin/profile` |

### API

| 方法 | 路由 | 说明 |
|---|---|---|
| POST | `/login` | 账号密码登录（含滑块验证） |
| POST | `/api/send_sms.php` | 发送短信验证码 |
| POST | `/api/slider_captcha.php` | 滑块验证码校验 |
| POST | `/api/homework/submit` | 学生提交作业 |
| POST | `/api/homework/create` | 教师创建作业 |
| POST | `/api/essay/create` | 布置作文 |
| POST | `/api/task/create` | 创建批改任务 |
| POST | `/api/task/complete` `/api/task/delete` | 完成任务 / 删除任务 |
| POST | `/api/scan/batch` | 批量扫描上传并批改 |
| POST | `/api/scan/class_analysis` | 班级分析数据 |
| POST | `/api/student/add` `/api/teacher/add` `/api/class/add` | 管理员新增 |
| POST | `/api/subject/add` `/api/subject/delete` | 学科管理 |
| POST | `/api/school/update` `/api/settings/save` | 学校与系统设置 |
| POST | `/api/parent/bind` `/api/parent/password` | 家长绑定子女 / 改密 |
| POST | `/api/password` | 任意角色修改密码 |
| POST | `/api/invite/create` `/api/invite/disable` | 邀请码 |
| POST | `/api/qrcode/generate` `/api/qrcode/status` `/api/qrcode/do_login` `/api/qrcode/confirm` | 扫码登录 |

---

## 数据模型

| 表 | 用途 |
|---|---|
| `schools` | 学校 |
| `classes` | 班级 |
| `subjects` | 学科 |
| `users` | 用户（教师/学生/家长/管理员，含 `uid`、`password_hash`） |
| `parent_children` | 家长-子女绑定关系 |
| `homework` | 作业（含 `teacher_id`、`total_score`） |
| `questions` | 题目（含 `solution` 解题步骤） |
| `submissions` | 提交记录（含 `source`、`image_path`） |
| `submission_answers` | 每题作答（含 `recognized_answer`） |
| `wrong_questions` | 错题本 |
| `scan_tasks` | 扫描批改任务（含 `homework_id` 关联） |
| `tasks` | 批改任务 |
| `exam_records` | 考试成绩 |
| `essays` / `essay_submissions` | 作文与提交 |
| `video_courses` / `reading_records` | 视频课程 / 晨读记录 |
| `invites` | 邀请码 |
| `settings` | 系统设置（学期、注册开关、公告） |
| `sessions` | 会话 |

---

## 核心机制

### 扫描批改流水线

```
上传答题卡
  → detectSubject()      自动识别学科
  → 匹配同科目+班级最新作业
  → 创建 scan_task（记录 homework_id）
  → 逐学生 recognizeSheet()  笔迹识别（可插拔引擎）
  → gradeObjective() / gradeShort()  智能判分
  → 写入 submission + submission_answers + wrong_questions
  → classAnalysis()      每题错误率 + 需讲解题目
```

### 识别引擎（`src/ocr.js`）

对外暴露统一接口：

```js
recognizeSheet(questions, studentId, ability)
// => [{ question_id, answer, confidence }]
```

当前实现为**确定性模拟引擎**（无需外部依赖，可复现）。若需接入真实 OCR（如 PaddleOCR / 百度 OCR / 腾讯云），只需替换该函数实现，上层链路无需改动。

### 评分引擎（`src/ai.js`）

- `gradeObjective()`：客观题精确匹配
- `gradeShort()`：先精确匹配，再按关键词覆盖率评分
- `gradeEssay()`：结构 + 关键词 + 字数多维评分

---

## UI 设计系统

深蓝科技风，统一在 `public/assets/css/theme.css`：

| 令牌 | 值 |
|---|---|
| 主色 | `#2563eb` / 亮蓝 `#3b82f6` / 深蓝 `#1e3a8a` / 青色 `#22d3ee` |
| 缓动 | `cubic-bezier(0.22, 1, 0.36, 1)` |
| 阴影 | `--shadow-1` ~ `--shadow-4`（3D 多层） |

- **侧栏**：浅色毛玻璃 `rgba(255,255,255,0.88)` + `blur(28px)`
- **顶栏**：白色毛玻璃 + 主题切换 / 全屏 / 通知 / 用户菜单
- **卡片**：白色 + 3D 阴影 + hover 上浮
- **首页**：深蓝科技风（网格 + 光晕 + 3D 倾斜 + 滚动 reveal + 滚轮视差）
- **暗色模式**：`html[data-sxz-theme="dark"]`，保持深蓝色调不落回纯黑

样式加载顺序（后者覆盖前者）：

```
styles.css → appearance.css → night.css → app.css → theme.css
```

> 排查「样式不生效」时，注意真实站点 `styles-4.css` 中存在高优先级的 `.sidebar.sidebar:not(.sidebar-light)` 暗色规则，需要更高特异性才能覆盖。

---

## 测试

项目自带端到端测试脚本（全部基于 Node 原生 `fetch`，无需测试框架）：

```bash
node smoke_test.js          # 全角色 43 条路由冒烟
node test_scan.js           # 扫描批改链路
node test_teacher_routes.js # 教师端路由
node test_admin_routes.js   # 管理员路由
node test_ai_grading.js     # 评分引擎
node test_hw_create.js      # 建作业
node test_create.js         # 创建类接口
node test_crud.js           # CRUD 接口
```

测试前请确保服务已启动（默认 8787）。

---

## 常见问题

**Q：端口被占用？**
`PORT=9000 node server.js`

**Q：数据库损坏 / 想重置？**
停止服务后清空 `data/`，重启会自动重建并写入种子数据。

**Q：改了代码不生效？**
Node 不会热重载，重启 `node server.js` 即可。静态资源（CSS/JS）命中缓存时，可在 URL 后加 `?v=N` 强制刷新。

**Q：为什么不用 npm 依赖？**
为保证**零安装、可离线、易部署**，全部使用 Node 内置模块实现；前端依赖（jQuery/Bootstrap/FontAwesome）已内置于 `public/assets/`。

**Q：如何接入真实 OCR？**
替换 `src/ocr.js` 中的 `recognizeSheet()` 实现（返回 `{ question_id, answer, confidence }[]`），其余批改与展示逻辑无需改动。

---

## License

本项目为教学演示与本地还原实现，仅供学习与技术交流使用。
