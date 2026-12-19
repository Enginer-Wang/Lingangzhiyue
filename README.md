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
| **AI 作业分析** | **上传学生作业照片，真实调用 DeepSeek 视觉模型识别手写作答、逐题批改、生成 AI 解析与班级学情** |
| 班级学情分析 | 每题错误率、需讲解题目汇总（错误率 ≥ 50% 自动标记）、班级平均分 |
| 学生批改详情 | 原卷图片 + 每题识别答案 / 正确答案 / 解题步骤 |
| 布置作业 | 上传试卷/练习题照片 → AI 解析作业类型与题目、自动填表 → 老师检查后发布（**截止时间 / 学科 / 班级 / 作业类型 / 满分** 均必填）；支持「在线作答」与「图片作业（家长拍照上传）」；可**上传标准答案照片 → AI 识别回填每题参考答案/解析**（批改家长上传作业时的参考）；默认展示当天作业，可切换日期 / 全部历史 |
| 任务中心 | 批改任务进度、完成 / 删除、跳转扫描 |
| 作文智批 | AI 作文评分与个性化评语 |
| 共享题库 / 单题组卷 | 题库浏览、筛选、试卷预览 |
| 视频课程 / AI 晨读 | 视频播放、语音跟读（Web Speech API） |
| 答题卡模板 | 模板管理、编辑、下载 |
| 协作群 / 题目组合 / 抽选器 / 教学乐园 | 教师协作与课堂互动工具 |

### 家长端（学生端已合并）
> 学生端已下线，原学生端功能全部并入家长端，家长以绑定孩子的数据查看与操作。
| 模块 | 对应路由 |
|---|---|
| 孩子学习情况 | `/parent/home` · 孩子学习概览、KPI、成绩列表、各科表现 |
| 我的作业 | `/parent/homework` · 替孩子在线作答并提交（自动批改）；默认展示**今天**的作业，支持日期选择 / 「全部历史」查看历史日期 |
| **AI 家长助手** | `/parent/ai` · 家长视角 AI 对话（DeepSeek）：推荐问题（作业完成情况 / 劣势学科 / 身心健康 / 错题分析 / 复习计划 / 亲子沟通）+ 关键词；回答基于孩子真实学情 |
| **作业分析（自主上传）** | `/parent/analysis` · 不管老师有没有布置，家长都可上传作业照片 → AI 识别作答并判对错 → 记录；`/parent/analysis/detail?id=` 看原图 + 逐题作答 / 正确答案 / AI 解析 |
| 成绩查询 | `/parent/grades` · 成绩列表与趋势 |
| **错题本** | `/parent/wrong` · 按科目筛选、随机练习、显示答案与解析 |
| 学习报告 | `/parent/report` · 成绩趋势、综合得分、各科表现、学习建议（可打印） |
| 查看原卷 | `/parent/paper` · 已批改原卷列表 + 逐题详情；**默认只看今天**，支持按 日期 / 学科 / 类型(在线·扫描·拍照) 筛选，可切「今天 / 全部历史」（`?date=all&subject=&source=`） |
| 视频课程 | `/parent/video` · 课程播放 |
| 批改分析报告 | `/parent/scan/detail?id=` · 原卷图 + 逐题详解 + 正确答案 |
| 个人中心 | `/parent/profile` · 绑定子女 / 改密 |

旧的学生端链接（`/student/*`）会 302 跳转到家长端对应页面；学生账号登录会被拒绝并提示使用家长账号。

### 学校管理端
数据概览（折线图 / 饼图 / 三维 3D 柱状图）· 学生管理（增删改查）· 班级管理（增删改查）· 教师管理（增删改查）· 学科管理 · 学校管理 · 数据导入 · Banner 图设置 · 费用管理（真实用量计费）· 消息通知 · 系统设置 · 个人中心

- **数据概览动态图表**：作业批改趋势（近 12 个月折线图：作业提交 + 考试次数）、用户活跃度（近 7 天折线图：登录去重活跃用户 + 当日提交）、批改状态分布饼图、用户角色分布饼图、各班级学生数三维 3D 柱状图、费用使用情况（套餐总额 / 累计消耗 / 本月消耗 / 余额）；每 30 秒自动刷新 KPI，支持「刷新数据」。数据来自 `src/admin_stats.js` 的实时聚合，接口 `POST /api/admin/dashboard-stats`。
- **学生 / 教师 / 班级 CRUD**：新增、编辑（弹窗回填）、删除（含关联数据清理 / 约束提示：班级有学生、教师有作业时不允许删除）
  - 学生：`/api/student/add` `/api/student/update` `/api/student/delete`
  - 教师：`/api/teacher/add` `/api/teacher/update` `/api/teacher/delete`
  - 班级：`/api/class/add` `/api/class/update` `/api/class/delete`

## 系统管理员端（system / 123456）

系统管理员角色 `sysadmin`，账号 **system / 123456**，入口 `/sys_admin/dashboard`。

| 模块 | 路由 | 说明 |
|---|---|---|
| 系统总览 | `/sys_admin/dashboard` | 学校数 / 用户总数 / 学校管理员数 / 余额合计；角色分布饼图、各校学生数 3D 图、学校列表 |
| 学校管理 | `/sys_admin/schools` | 学校增删改查：名称、代码、联系人、余额、状态（正常 / 停用）；有用户的学校禁止删除 |
| 学校管理员 | `/sys_admin/school_admins` | 学校管理员账号增删改查、重置密码为 123456 |
| 费用与余额 | `/sys_admin/finance` | 各学校余额一览；充值 / 扣减（`/api/sys/school/balance`）；估算消耗 |
| AI API 设置 | `/sys_admin/ai_settings` | 由学校管理员端迁移至此，仅系统管理员可访问 |
| 个人中心 | `/sys_admin/profile` | 账号信息 / 退出登录 |

系统管理员同时拥有**学校端全部页面与接口权限**（`requireRole` 对 sysadmin 放行 `/school_admin/*`、`isAdminRole` 放行管理接口）。

API：`/api/sys/school/save|delete|balance`、`/api/sys/school_admin/save|delete`、`/api/sys/reset-password`、`/api/admin/ai-settings*`（仅 sysadmin）。

### AI API 设置（`/sys_admin/ai_settings`）
系统管理员可在此页面：
- 查看当前 AI 配置（API 状态 / 模型 / 脱敏 Key）
- 填入 DeepSeek **API Token** 保存（写入 `data/ai-config.json`，即时生效，无需重启）
- 选择模型（`deepseek-flash` / `deepseek-v4-pro`）与 Base URL
- **测试连通性**（真实调用一次极小 chat 请求，返回耗时）
- **实时展示 API 可用余额**（`GET /user/balance`，页面每 30 秒自动刷新，也可手动刷新）
- Key 只保存在本地文件，页面只显示脱敏形式；不会提交到仓库

API：`/api/admin/ai-settings`（状态）、`/save`（保存并测试）、`/test`（连通性）、`/balance`（余额）——仅系统管理员可访问（学校管理员访问返回 401）。


### 通用
登录 / 登出 / 注册 · 滑块验证码 · 短信登录 · 扫码登录 · 个人中心（侧栏、改密）· 全局个人中心与登出入口（顶栏头像菜单）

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

### 配置 DeepSeek（真实 AI 作业分析）

真实上传分析依赖 DeepSeek 视觉模型，API Key 不入库：

```bash
# 方式一：环境变量
DEEPSEEK_API_KEY=sk-xxxx DEEPSEEK_MODEL=deepseek-flash node server.js

# 方式二：本地配置（data/ 已 gitignore，不会提交）
cat > data/ai-config.json <<'EOF'
{ "api_key": "sk-xxxx", "model": "deepseek-flash", "base_url": "https://api.deepseek.com" }
EOF
```

> 模型：`deepseek-flash`（DeepSeek V4.1 Flash 的 API 名称）。
> 也可用 `DEEPSEEK_BASE_URL` 指向代理或兼容网关。
> 未配置 Key 时上传页会给出红色提示，其他功能不受影响。

---

## 真实 AI 作业分析

**入口**：教师端侧栏 →「AI 作业分析」（`/teacher/ai-check`）

流程：

```
选择学科 + 填写分析任务名称 + 选择多张作业照片 → 创建 ai_scan（total_files=N，status=running）
  → 逐张 base64 上传（按钮禁用，上一次任务没分析完不可再次点击；重复创建返回 busy）
  → 保存到 public/images/ai-uploads/<日期>/
  → DeepSeek 视觉模型按「学科 + 分析任务名称 + 班级」批改（全学科：语文/数学/英语/物理/化学/生物/历史/地理/道法/科学…）
     题型 / 题干 / 学生作答 / 正确答案 / 对错 / 解析 → ai_scan_questions（question_type）
  → 每处理完一张 processed_count+1 → /api/ai/scan/progress 返回 processed/total/percent/status
  → 全部处理完 status=done；页面刷新后未完成的「分析中」任务标记为 interrupted（可重新开始）
  → 班级分析：每题错误率、需讲解题目（错误率 ≥ 50%）
```

**任意题型 / 难度 / 公式 / 图形**（教师端原卷详情 & 家长端详情通用）：

- 每道题除 `analysis` 外，还输出 `steps`（解题步骤，有序列表）与 `diagram_svg`（几何图形 / 函数图象 / 物理装置图 / 辅助线，SVG）
- 数学 / 物理 / 化学公式以 LaTeX 输出（`$...$`），本地 `public/assets/libs/katex/`（KaTeX + mhchem + auto-render）在页面渲染为真正的公式（分数、根号、上下标、化学式等）
- `sanitizeSvg()` 清洗 AI 生成的 SVG（去 script / 事件 / 外链）后嵌入 `图形 / 辅助线示意` 区域展示
- 题型：选择 / 填空 / 判断 / 计算 / 解答 / 证明 / 阅读理解 / 作文 / 实验 / 材料分析 / 识图题…；难度：基础 / 提高 / 压轴题；都会逐题分析
- AI 输出字段、DB 列：`steps`（JSON）、`diagram`、`question_type`（ai_scan_questions 与 parent_analysis_questions 均已迁移）
- **max_tokens = 1,000,000**（长试卷 / 压轴大题也尽量一次输出完）；DeepSeek 当前上限 393216，`chatCompletion` 会解析 400 错误里的 `valid range of max_tokens is [1, N]`，自动降级为 N 后重试成功（无需手工改配置）
- **自适应布局**：原卷详情 / 家长分析详情按解析内容权重 `aiAnalysisWeight()`（题干+解析+步骤+图形）自动选择：≤1600 用左右视图（原卷｜解析）；>1600 自动切换为上下视图（`is-stacked`）。页面头部有「切换为左右 / 上下布局」按钮可手动切换；≤900px 手机端强制单列
- **教师端进度条**：上传页有「分析进度 x/N 张 %」；**报告页**新增「分析进度」卡片（进度条 + x/N 张 + 状态徽章），分析中每 2 秒自动刷新并在完成时刷新页面
- **家长端上传照片 UI**：与布置作业的上传卡片统一 —— 虚线圆角卡片、图标、点击 / 拖拽选图、选图后显示文件名 + 大小 + 缩略预览（`pa-upload` / `pa-upload.has-file`）

### 稳定性 / 输入健壮性修复

- **AI 输出 hook（`src/ai_hooks.js`）**：所有模型输出先经 `applyHooks(kind, obj)` 强制规范化（`grade` / `free` / `photoGrade` / `parse` / `answers`）→ 保证 problems 一定是数组、is_correct 一定是布尔、steps 一定是数组、diagram 经 sanitizeSvg → 永不为「系统无法分析的格式」。`normalizeResult / normalizeFreeProblems / normalizeParsed / normalizeAnswers` 均委托 hooks。
- **图片自压缩（`public/assets/js/ai-upload.js` → `AIUpload.compressToDataUrl(file, opts)`）**：canvas 等比缩放（最长边 2200px）+ JPEG 质量循环下降，直到 ≤ 950KB。已接入：教师 AI 作业分析、家长作业分析、家长图片作业提交（`student.js`）、教师 AI 解析试卷 / 上传标准答案（3 处）。文件行会显示「已压缩 4.5MB → 520KB」。
- **批量图片列表：每行右侧「删除」按钮**（`ai-del`）→ 可单独删除某张图片（分析中禁止删除）。
- **单张失败自动重试 1 次**：教师 / 家长 AI 分析循环里 catch 后等 1s 再发一次同一张；仍失败显示友好原因。`/api/ai/analyze` 改为「成功才计 processed_count」，失败不推进进度（服务端任务 `sweepStale` 超时从 8s→15s，兼容重试/压缩耗时）；一轮结束后客户端调用 `POST /api/ai/scan/finish` 把任务收尾为 done。
- **失败原因提示**：服务端 `describeAiError()` 区分 超时 / 401·403 鉴权 / 402 余额 / 429 限流 / 400 参数 / 网关 HTML / 5xx / 网络 / JSON 格式异常，返回 `code+message`；前端 `AIUpload.describeError()` 进一步翻译 HTTP 状态与网络错误；`AIUpload.readJsonResponse()` 安全解析响应，HTML 错误页不再抛出 `Unexpected token '<'`。
- **超大请求 → JSON 413**：`readBody` 超 30MB 不再 `req.destroy()`（会导致 ECONNRESET），而是读完 body 后抛 `PAYLOAD_TOO_LARGE`；`server.js` 对 `/api/*` 的任何异常统一返回 JSON（`{success:false,code,error}`）。
- **字迹潦草 / 无法辨认 → 一律判错**：prompt 明确要求 `student_answer="无法辨认（字迹不清）"`、`is_correct=false`、analysis 写明原因；hook 再兜底（student_answer 为空 / 含「无法辨认/看不清/字迹潦草…」→ 强制 `is_correct=false` 并补 analysis 说明）。
- **登录持久化 + 过期机制**：`sessions` 新增 `remember` / `last_used_at` 列；每次请求 `getUser()` 滑动续期并回写 `Set-Cookie` 的 Max-Age —— 默认 **24 小时无任何操作** 才过期；勾选「30天内自动登录」→ **30 天无操作** 才过期；`/logout` 立即删除会话并清 Cookie。
- **登录页「30天内自动登录」真实可用**：勾选后 `remember=1` → 会话 TTL 30 天 + Cookie Max-Age=2592000 + 每次请求续期；默认登录 Cookie Max-Age=86400。

新接口：`POST /api/ai/scan/finish`（教师收尾批量分析任务）。

### 教师端 AI 分析后台队列（切换页面不中断）

- 新表 `ai_scan_queue` + 新接口 `POST /api/ai/scan/add-image`（上传压缩后的图片入队）、`POST /api/ai/scan/start`（启动服务端后台任务）
- 教师端上传流程改为：`scan/create` → 逐张 `add-image`（只入队，立即返回）→ `start` → 前端每 2s 轮询 `/api/ai/scan/progress`
- **服务端后台串行分析**：`runScan()` 逐张处理队列（一次只分析一张），**切换页面 / 刷新都不会中断**；`progress` 额外返回 `queue[]`（filename/status/error/student_name/score…）用于回填每行状态
- **不并行**：同一老师同时只允许一个进行中的任务，运行中再 `scan/create` 返回 `busy`；队列本身串行处理，避免并发产生大量 AI 费用
- 失败自动重试 1 次（服务端）；失败的队列行标记 failed 并显示原因
- 页面文案简化：不再显示「已压缩 xxMB → xxKB」，只显示「AI 识别中…」；教师端 AI 分析页不显示「当前模型 / 模型」列（模型仅由系统管理员在 AI API 设置中配置）
- 应用中心 `/teacher/workbench` 图标 UI 统一为系统蓝白风格（`.app-card` / `.app-icon`，hover 上浮 + 图标反色）

> 以前 AI 批改 prompt 写死为「小学数学口算」，英语/语文图片会被模型拒绝（返回 0 题）。现在按学科 + 任务名称生成通用批改 prompt（`buildGradePrompt`），任何学科都能逐题批改。

页面：

| 路由 | 说明 |
|---|---|
| `/teacher/ai-check` | 上传页（拖拽/多选）+ AI 分析记录列表 |
| `/teacher/ai-check/report?id=` | 班级分析：平均分/正确率/每题错误率/需讲解题目/学生结果 |
| `/teacher/ai-check/item?id=` | 单份原卷：原始照片 + 逐题作答 + 正确答案 + AI 解析 |

测试数据：`D:\Code\smart guide\data\二年级口算小测\二年级口算小测`（10 张学生口算作业）。
已用真实 DeepSeek 分析并固化为种子：`src/ai-seed-data.json` + `public/images/ai-uploads/2nj-kousuan/`。
首次启动（或 DB 无 ai_scans 时）会自动写入「二年级口算小测（AI 批改）」这份 10 人分析结果，可离线查看。

---

## 图片作业闭环：老师拍照布置 → 家长拍照提交 → 双端查看

**入口**：教师端 `/teacher/homework` → 点「发布在线作业」→ 面板顶部「AI 识别试卷 / 练习题（可选）」

```
① 老师上传试卷 / 练习题照片
   → POST /api/homework/ai-parse { dataUrl }
   → DeepSeek 识别：作业标题、学科、年级、作业类型、总分、每题（题型/题干/选项/答案/分值/解析）
   → 自动填入表单（标题 / 科目 / 满分 / 作业类型 / 题目列表），并把「提交方式」设为「图片作业」
   → 试卷原图保存到 public/images/ai-uploads/<日期>/，记为 homework.paper_image

② 老师检查、修改字段后点「发布作业」
   → POST /api/homework/create（mode=photo, paper_image, questions[]）
   → homework.type = 'photo'，题目 questions 入库

②-bis 老师上传「标准答案」（教师用书答案 / 手写标准答案照片）
   → POST /api/homework/ai-answers { dataUrl, questions? | homework_id? }
   → DeepSeek 视觉模型识别：每题的 answer（标准答案）+ analysis（解析）
   → 自动回填题目列表的「正确答案 / 解析」→ 发布时随 questions 入库
   → 若在作业详情页补传：POST /api/homework/save-answers { homework_id, answers[], image_path }
   → homework.answer_image 记录标准答案原图；家长拍照作业时 DeepSeek 按这些参考答案逐题批改（gradePhotoSubmission）

③ 家长端「我的作业」→ 该作业显示「拍照上传」按钮
   → 家长选择孩子作业照片 → POST /api/homework/photo-submit { homework_id, dataUrl }
   → 保存照片 → 带「题目列表 + 正确答案」让 DeepSeek 逐题批改
   → 写 submissions(source='photo', image_path) + submission_answers + wrong_questions
   → 立刻得分为「已批改」

④ 双端查看 / 实时同步
   → 教师：/teacher/homework/detail?id=  轮询 /api/homework/progress（每 5 秒），提交数变化自动刷新
          显示：已提交/未提交名单、作业原卷、学生提交表、每题列表；点「查看原卷」→ /teacher/scan/student?id=
   → 家长：/parent/homework/detail?id=  上传照片 + 逐题作答/正确答案/解析
   → 两端的「查看原卷」都展示上传照片 + 每题对错 + 正确答案 + AI 解析
```

相关 API：

| 方法 | 路由 | 说明 |
|---|---|---|
| POST | `/api/homework/ai-parse` | 试卷/练习题照片 → AI 解析为作业草稿（不落库） |
| POST | `/api/homework/create` | 发布作业（含 `mode:'photo'`、`paper_image`、`questions[].analysis/options`） |
| POST | `/api/homework/photo-submit` | 家长拍照提交图片作业 → AI 逐题批改 |
| POST | `/api/homework/progress` | 作业完成进度（教师详情页轮询） |

数据库：`homework.paper_image` 保存教师上传的作业原卷（旧库自动 ALTER TABLE 补列）。

---

## 家长端「作业分析」（自主上传，无需老师布置）

**入口**：家长端侧栏 / 首页快捷卡 →「作业分析」(`/parent/analysis`)

```
家长选择作业照片（口算 / 练习册 / 试卷…任意作业）
  → POST /api/parent/analysis { dataUrl, title?, subject?, hint? }
  → 保存原图到 public/images/ai-uploads/<日期>/
  → DeepSeek 通用作业批改 prompt（analyzeFreeformHomework，任何学科；可带 subject/title/hint 上下文）
       返回：student_name / title / subject / problems[{no,question_type,content,student_answer,correct_answer,is_correct,analysis}]
             / summary / knowledge_points
  → 写入 parent_analyses + parent_analysis_questions（按家长隔离，仅本人可见）
  → 列表页展示历史记录：标题 / 学科 / 得分 / 对错数 / 时间 / 缩略图
  → 详情页 /parent/analysis/detail?id=：**左右视图** — 左「原始作业照片」+ 分析结果，右「逐题 AI 批改」；
     每题：题型 / 孩子的作答 / 正确答案 / AI 解析（KaTeX 公式）/ 解题步骤 / 图形·辅助线 SVG
     ≤900px（手机端）自动变为上下堆叠（CSS `@media(max-width:900px)`）
  → 页面有进度条 + 已用秒数提示；分析中按钮禁用，防止重复点击
```

| 方法 | 路由 | 说明 |
|---|---|---|
| POST | `/api/parent/analysis` | 家长自主上传作业照片 → AI 分析作答 → 记录 |
| POST | `/api/parent/analysis/delete` | 删除自己的分析记录 |

数据表：`parent_analyses`（每次上传一条记录）、`parent_analysis_questions`（逐题结果）。
家长端页面统计：分析记录数 / 平均正确率 / 累计错题数。
---

## 工作台（Dashboard）真实交互

**教师工作台 `/teacher/dashboard`**

| 交互 | 实现 |
|---|---|
| 日历点击日期 | 弹出「添加日程」→ POST `/api/schedule/create`（schedules 表）→ 日期出现蓝色标记（has-sched），今日日程列出当天安排，可删除 |
| 「点击日期添加日程」 | 打开今天的日程弹窗 |
| AI 助手（hero 输入框 / 快捷 chips） | 真实调用 `POST /api/teacher/ai-chat` → DeepSeek → 弹窗展示回复 + 「去完整对话」 |
| 学情概览卡片 | 真实统计：平均正确率 / 已批改份数 / 待关注学生数（来自 submissions / exam_records） |
| 消息通知 | 真实数据：待批改任务数 + 最近 3 条学生提交（可点击查看） |
| 智能提醒 | 由数据生成：待批改任务 / 平均分<60 学生数 / 今日无日程提示 |
| 批改进度 / 最近提交 | 链接到班级分析 / 学生详情 |
| 全部链接 | 已修正为绝对路径，crawl 校验 0 个 404 |

**AI 助手完整页 `/teacher/dashboard?page=shixiaozhi`**

- 会话持久化：`ai_conversations` + `ai_messages`（按老师隔离）
- 左侧会话列表来自数据库，点击切换（`?page=shixiaozhi&c=<id>`）
- 「新对话」→ `?page=shixiaozhi&new=1`
- 发送消息 → `POST /api/teacher/ai-chat` → DeepSeek（系统提示带真实班级/学情数据）→ 回复入库并渲染
- 支持 Enter 发送、Shift+Enter 换行

**其他修复的真实按钮**

- 教师「答题卡模板」：新建 / 编辑 / 删除 → card_templates 表（`/api/template/save|delete`）；下载为真实 txt 文件
- 教师「协作群」加入 → group_members 表（`/api/group/join`），刷新后仍显示已加入
- 教师「视频课程」卡片点击 → 弹出课程播放信息
- 教师「单题组卷」筛选修复（学科/题型真实过滤）
- 管理员「班级管理 → 查看」→ 弹出该班学生名单弹窗
- 管理员「Banner 图设置」新增 / 编辑 / 删除 → banners 表（`/api/admin/banner/save|delete`）
- 管理员「数据导入」→ 真实 CSV 解析并入库（`/api/admin/import-students`），自动建班级、跳过已存在学号


---

## 演示账号

密码统一为 `123456`。

| 角色 | 用户名 | 说明 |
|---|---|---|
| 教师 | `teacher` | 李建国 · 数学 |
| 教师 | `wangfang` | 王芳 · 语文 |
| 教师 | `zhangwei` | 张伟 · 英语 |
| 教师 | `liuyang` | 刘洋 · 物理 |
| 家长 | `parent` | 张建国（绑定张伟杰） |
| 学校管理员 | `admin` | 学校管理员（学校端） |
| 系统管理员 | `system` | 系统管理员（全局，管理所有学校 / 余额 / 学校管理员 / AI API 设置） |

> 学生账号（`student`、`s1`…`s19`）仍保留在数据库中，但学生端已合并至家长端，学生账号登录会被拒绝。

角色入口：
- 教师 / 管理员：<http://127.0.0.1:8787/login>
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
│   │   │   ├── app.js         # 顶栏菜单、全屏、toast、modal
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
    ├── deepseek.js            # DeepSeek 视觉大模型客户端（真实 AI 识别）
    ├── ai_scan.js             # 真实 AI 作业分析：上传 / 批改 / 入库 / 分析
    ├── homework_ai.js         # 试卷解析 / 家长拍照提交批改 / 作业完成进度
    ├── ai_admin.js            # 管理员 AI 配置 / 连通性测试 / 余额查询
    ├── parent_analysis.js     # 家长自主作业分析：上传 / AI 分析 / 记录
    ├── parent_ai.js           # 家长端 AI 助手（家长视角 prompt）
    ├── sys_admin.js           # 系统管理员：学校 / 学校管理员 / 余额 API
    ├── admin_stats.js         # 管理员数据概览聚合（折线/饼图/3D/费用）
    ├── schedule.js            # 教师日程（日历）
    ├── ai_chat.js             # AI 助手真实对话 + 会话持久化
    ├── ai-seed-data.json      # 二年级口算小测 · 真实 AI 分析结果（种子 fixture）
    └── views/
        ├── login.js           # 登录页
        ├── teacher.js         # 教师工作台
        ├── teacher_pages.js   # 学情分析、题库、组卷、协作群、视频、AI 助手
        ├── teacher_extra.js   # 任务、作业、答题卡、作文、晨读、抽选器
        ├── scan_views.js      # 扫描上传 / 班级分析 / 学生详情
        ├── ai_views.js        # AI 作业分析：上传 / 报告 / 原卷详情
        ├── student.js         # 学生端视图（已并入家长端复用）
        ├── parent.js          # 家长端
        ├── parent_analysis.js # 家长端作业分析视图（列表/上传/详情）
        ├── parent_ai.js       # 家长端 AI 助手视图（推荐问题 + 关键词 + 对话）
        ├── sys_admin.js       # 系统管理员端视图（总览/学校/学校管理员/费用/个人）
        ├── admin_charts.js    # 管理端图表（多序列折线 / 多色饼图 / 等距 3D 柱状图）
        ├── admin.js           # 学校管理端（含 AI API 设置）
        └── profile.js         # 个人中心
```

---

## 功能路由表

### 页面

> 系统管理员：`/sys_admin/dashboard` `/sys_admin/schools` `/sys_admin/school_admins` `/sys_admin/finance` `/sys_admin/ai_settings` `/sys_admin/profile`（并可访问全部 `/school_admin/*`）

| 角色 | 路由 |
|---|---|
| 公共 | `/` `/login` `/parent/index` `/register` `/forgot_password` `/logout` `/profile` |
| 教师 | `/teacher/dashboard` `/teacher/workbench` `/teacher/tasks` `/teacher/homework` `/teacher/homework/detail?id=` `/teacher/ai-check` `/teacher/ai-check/report?id=` `/teacher/ai-check/item?id=` `/teacher/scan`（→ ai-check） `/teacher/scan/class?id=` `/teacher/scan/student?id=` `/teacher/cards` `/teacher/essay` `/teacher/reading` `/teacher/picker` `/teacher/learning_analytics` `/teacher/risk_students` `/teacher/grading_records` `/teacher/question_bank` `/teacher/question_bank/paper_center` `/teacher/groups` `/teacher/combo_list` `/teacher/video_courses` `/teacher/classes` `/game/random_picker` `/teacher/dashboard?page=game` `/teacher/dashboard?page=shixiaozhi` |
| 家长 | `/parent/home` `/parent` `/parent/homework` `/parent/homework/detail?id=` `/parent/analysis` `/parent/analysis/detail?id=` `/parent/grades` `/parent/wrong` `/parent/report` `/parent/video` `/parent/paper` `/parent/profile` `/parent/scan/detail?id=` |
| 家长（原学生端） | 旧链接 `/student/*` 302 → `/parent/*`；`/student/login` → `/parent/index` |
| 管理员 | `/school_admin/dashboard` `/school_admin/students` `/school_admin/classes` `/school_admin/teachers` `/school_admin/subjects` `/school_admin/school` `/school_admin/import` `/school_admin/workbench_banners` `/school_admin/finance` `/school_admin/notifications` `/school_admin/settings` `/school_admin/profile` |

### API

| 方法 | 路由 | 说明 |
|---|---|---|
| POST | `/login` | 账号密码登录（含滑块验证） |
| POST | `/api/send_sms.php` | 发送短信验证码 |
| POST | `/api/slider_captcha.php` | 滑块验证码校验 |
| POST | `/api/homework/submit` | 家长为孩子提交作业（自动批改） |
| POST | `/api/homework/ai-parse` | 试卷/练习题照片 → AI 解析作业草稿 |
| POST | `/api/homework/ai-answers` | 标准答案照片 → AI 识别 → 回填每题参考答案 |
| POST | `/api/homework/photo-submit` | 家长拍照提交「图片作业」→ AI 逐题批改 |
| POST | `/api/homework/progress` | 作业完成进度（教师详情页轮询） |
| POST | `/api/homework/create` | 教师创建作业 |
| POST | `/api/essay/create` | 布置作文 |
| POST | `/api/task/create` | 创建批改任务 |
| POST | `/api/task/complete` `/api/task/delete` | 完成任务 / 删除任务 |
| POST | `/api/ai/scan/create` | 新建 AI 作业分析任务 |
| POST | `/api/ai/analyze` | **上传作业照片（dataUrl）→ DeepSeek 视觉识别批改（按学科 + 任务名称，全学科）** |
| POST | `/api/ai/scan/progress` | AI 分析进度：status / processed / total / percent |
| POST | `/api/ai/scan/summary` | AI 分析汇总（每题错误率/需讲解） |
| POST | `/api/ai/scan/delete` | 删除 AI 分析任务 |
| POST | `/api/scan/batch` | 批量扫描上传并批改（本地模拟引擎） |
| POST | `/api/scan/class_analysis` | 班级分析数据 |
| POST | `/api/student/add` `/api/teacher/add` `/api/class/add` | 管理员新增 |
| POST | `/api/subject/add` `/api/subject/delete` | 学科管理 |
| POST | `/api/school/update` `/api/settings/save` | 学校与系统设置 |
| POST | `/api/parent/bind` `/api/parent/password` | 家长绑定子女 / 改密 |
| POST | `/api/parent/analysis` `/api/parent/analysis/delete` | 家长自主上传作业照片分析 / 删除记录 |
| POST | `/api/password` | 任意角色修改密码 |
| POST | `/api/student/update` `/api/student/delete` `/api/teacher/update` `/api/teacher/delete` `/api/class/update` `/api/class/delete` | 管理员：学生/教师/班级 改、删 |
| POST | `/api/admin/dashboard-stats` | 管理员数据概览聚合（折线/饼图/3D/费用） |
| POST | `/api/parent/ai-chat` `/api/parent/ai-conversation/delete` | 家长端 AI 助手对话 / 删除会话 |
| POST | `/api/admin/ai-settings` `/api/admin/ai-settings/save` `/api/admin/ai-settings/test` `/api/admin/ai-settings/balance` | 管理员：AI API 设置 / 保存并测试 / 连通性 / 余额 |
| POST | `/api/schedule/create` `/api/schedule/delete` | 教师日程（日历）新增 / 删除 |
| POST | `/api/teacher/ai-chat` `/api/teacher/ai-conversation/delete` | AI 助手真实对话（DeepSeek）/ 删除会话 |
| POST | `/api/template/save` `/api/template/delete` | 答题卡模板保存 / 删除 |
| POST | `/api/group/join` `/api/group/leave` | 协作群加入 / 退出 |
| POST | `/api/admin/banner/save` `/api/admin/banner/delete` | Banner 保存 / 删除 |
| POST | `/api/admin/import-students` | CSV 批量导入学生 |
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
| `ai_scans` | AI 作业分析任务（一次批量上传） |
| `ai_scan_items` | 每张照片的分析结果（学生姓名/得分/评语/原图） |
| `ai_scan_questions` | 每题 AI 识别结果（算式/学生作答/正确答案/对错/解析） |
| `parent_analyses` | 家长自主作业分析记录（学生姓名/得分/评语/原图） |
| `parent_analysis_questions` | 自主分析逐题结果（题干/作答/正确答案/对错/解析） |
| `parent_ai_conversations` / `parent_ai_messages` | 家长端 AI 助手会话与消息 |
| `schedules` | 教师日程（日历） |
| `ai_conversations` / `ai_messages` | AI 助手会话与消息 |
| `banners` | 管理端 Banner 图 |
| `card_templates` | 答题卡模板 |
| `group_members` | 教师协作群成员 |
| `sessions` | 会话 |

---

## 核心机制

### 真实 AI 作业分析（`src/deepseek.js` + `src/ai_scan.js`）

```
POST /api/ai/analyze { scan_id, dataUrl }
  → parseDataUrl()            解析 data:image/...;base64
  → saveImage()               写入 public/images/ai-uploads/<日期>/
  → analyzeHomeworkPhoto()    DeepSeek 视觉模型（deepseek-flash）
        prompt: 按学科 + 任务名称逐题识别「题型 / 题干 / 学生作答 / 正确答案 / 对错 / 解析 / 解题步骤 / 图形SVG」
        response_format: json_object，max_tokens 1000000（API 上限 393216 时自动降级重试）
  → normalizeResult()         字段归一 + 类型兜底
  → 写入 ai_scan_items + ai_scan_questions
  → analyzeScan()             按 expression 归并 → 每题错误率 / 需讲解（≥50%）
```

- 模型输出非法 JSON 时做一次修复重试（`extractJson` 先尝试截取 `{...}`）
- 单张失败不影响整批：返回 `{success:false, error, image_path}`，UI 逐张展示状态
- 支持 `DEEPSEEK_BASE_URL` 指向兼容网关；Key 只从环境变量或 `data/ai-config.json` 读取，**不入库**

### 扫描批改流水线（本地模拟，保留）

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

当前实现为**确定性模拟引擎**（无需外部依赖，可复现）。真实识别走 `src/deepseek.js` 的 `analyzeHomeworkPhoto()`。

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
- **顶栏**：白色毛玻璃 + 全屏 / 通知 / 用户菜单
- **卡片**：白色 + 3D 阴影 + hover 上浮
- **首页**：深蓝科技风（网格 + 光晕 + 3D 倾斜 + 滚动 reveal + 滚轮视差）
- **主题**：固定浅色（已移除明暗主题切换）

样式加载顺序（后者覆盖前者）：

```
styles.css → appearance.css → app.css → theme.css
```

> 排查「样式不生效」时，注意真实站点 `styles-4.css` 中存在高优先级的 `.sidebar.sidebar:not(.sidebar-light)` 暗色规则，需要更高特异性才能覆盖。

---

## 测试

项目自带端到端测试脚本（全部基于 Node 原生 `fetch`，无需测试框架）：

```bash
node smoke_test.js          # 全角色页面冒烟 + 学生端下线跳转校验
node test_ai_and_parent.js  # AI 作业分析页面 + 上传 API 真实调用 + 家长端合并后的页面
node test_homework_ai_flow.js # 上传试卷→AI解析→发布图片作业→家长拍照提交→双端查看（真实调用 API）
node test_parent_analysis.js  # 家长自主上传作业照片 → AI 分析 → 记录 / 详情（真实调用 API）
node test_dashboard_features.js # 工作台日程 / AI 助手真实对话 / 模板 / 协作群 / 管理端 Banner
node test_admin_crud_charts.js  # 管理员 CRUD / dashboard 图表 / 作业日期筛选 / 家长 AI 助手
node test_sysadmin.js          # 系统管理员 system：学校/学校管理员/余额 CRUD + 权限边界
node test_homework_publish.js  # 布置作业字段 / 发布 / 标准答案照片 AI 识别回填
node test_inline_scripts.js    # 所有页面内联 <script> 语法检查（防止按钮脚本文本被转义破坏）
node test_ai_any_subject.js    # AI 分析全学科（语文古诗/英语单词）+ 进度 + 防重复点击 + 家长端
node test_ai_rich_analysis.js  # 公式/解题步骤/图形辅助线 SVG + KaTeX + 家长端左右视图与手机自适应
node test_ai_layout_progress.js # max_tokens 1M 降级 / 教师报告进度条 / 长解析自适应上下布局 / 家长上传 UI
node test_ai_robust.js         # AI hooks / 字迹不清判错 / 24h 滑动会话 + 30天自动登录 / 413 JSON
node test_ai_background.js     # 教师端后台队列（切换页面不中断）/ 串行 / 无模型字段 / 应用中心 UI
node test_ai_progress.js       # 多图分析进度 x/N、busy 锁、中断恢复
node test_scan.js           # 扫描批改链路
node test_teacher_routes.js # 教师端路由
node test_admin_routes.js   # 管理员路由
node test_ai_grading.js     # 评分引擎
node test_hw_create.js      # 建作业
node test_create.js         # 创建类接口
node test_crud.js           # CRUD 接口
```

测试前请确保服务已启动（默认 8787）。`test_ai_and_parent.js` 会真实调用 DeepSeek（需配置 Key），并会产生一条测试任务记录。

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
