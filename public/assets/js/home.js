    // ===================== 学情报告预览 =====================
    function openReportPreview(e) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        const el = document.getElementById('reportPreviewModal');
        if (!el) return;
        bootstrap.Modal.getOrCreateInstance(el).show();
    }
    document.getElementById('reportPreviewNav')?.addEventListener('click', openReportPreview);
    document.getElementById('reportFloatCard')?.addEventListener('click', openReportPreview);
    document.getElementById('reportFloatCard')?.addEventListener('keydown', function(e) {
        if (e.key === 'Enter' || e.key === ' ') openReportPreview(e);
    });
    document.getElementById('hwReportBtn')?.addEventListener('click', openReportPreview);

    // ===================== 登录入口弹窗（未登录时导航栏登录按钮触发） =====================
    if (!window.HOME_LOGGED_IN) {
    (function() {
        document.querySelectorAll('a[href="/login"]').forEach(a => {
            if (a.classList.contains('nav-cta-login')) {
                a.addEventListener('click', e => {
                    e.preventDefault();
                    const m = document.getElementById('loginEntryModal');
                    if (m) new bootstrap.Modal(m).show();
                });
            }
        });
    })();
    }

    // ===================== 商务咨询按钮弹窗 =====================
    function openBusinessConsult(e) {
        e.preventDefault();
        const modal = new bootstrap.Modal(document.getElementById('businessConsultModal'));
        modal.show();
    }
    document.getElementById('businessConsultBtn')?.addEventListener('click', openBusinessConsult);
    document.getElementById('ctaContactBtn')?.addEventListener('click', openBusinessConsult);

    // ===================== 导航栏滚动变色 =====================
    const navbar = document.querySelector('.navbar');
    const backTop = document.getElementById('backTop');
    const spyLinks = Array.from(document.querySelectorAll('.nav-link[href^="#"]')).filter(function (a) {
        var id = a.getAttribute('href').slice(1);
        return document.getElementById(id);
    }).map(function (a) { return { link: a, sec: document.getElementById(a.getAttribute('href').slice(1)) }; });
    let navScrollQueued = false;
    window.addEventListener('scroll', () => {
        if (navScrollQueued) return;
        navScrollQueued = true;
        requestAnimationFrame(function () {
            navScrollQueued = false;
            if (window.scrollY > 60) navbar.classList.add('scrolled');
            else navbar.classList.remove('scrolled');
            if (backTop) backTop.classList.toggle('show', window.scrollY > 460);
            if (spyLinks.length) {
                const margin = 130;
                let curr = spyLinks[0];
                spyLinks.forEach(function (it) {
                    if (it.sec.getBoundingClientRect().top <= margin) curr = it;
                });
                spyLinks.forEach(function (it) { it.link.classList.toggle('active', it === curr); });
            }
        });
    }, { passive: true });
    if (backTop) backTop.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });

    // ===================== 滚动动画 =====================
    const observerOptions = { threshold: 0.1, rootMargin: '0px 0px -50px 0px' };
    const fadeObserver = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('visible');
                fadeObserver.unobserve(entry.target);
            }
        });
    }, observerOptions);
    document.querySelectorAll('.fade-in-up').forEach(el => fadeObserver.observe(el));

    // ===================== 粒子背景 =====================
    const canvas = document.getElementById('particles-canvas');
    const ctx = canvas.getContext('2d');
    let particles = [];
    const isLowPerfDevice = navigator.hardwareConcurrency && navigator.hardwareConcurrency < 4;
    const maxParticles = isLowPerfDevice ? 30 : 45;
    let animationId = null;
    let lastTime = 0;
    const targetFPS = 30;

    let particleColor = 'rgba(129,140,248,0.45)';
    let particleLineRGB = {r:59,g:130,b:246};
    let particleLineBaseA = 0.10;
    function refreshParticleColor() {
        try {
            const root = getComputedStyle(document.documentElement);
            const pc = root.getPropertyValue('--particle-color').trim();
            const pl = root.getPropertyValue('--particle-line').trim();
            if (pc) particleColor = pc;
            if (pl) {
                const m = pl.match(/rgba?\(([^)]+)\)/);
                if (m) {
                    const p = m[1].split(',').map(s=>s.trim());
                    particleLineRGB = { r: parseInt(p[0]), g: parseInt(p[1]), b: parseInt(p[2]) };
                    particleLineBaseA = parseFloat(p[3] || 0.10);
                }
            }
        } catch(e) {}
    }
    refreshParticleColor();
    window.__refreshParticleColor = refreshParticleColor;

    function resize() {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
    }
    window.addEventListener('resize', resize);
    resize();

    class Particle {
        constructor() { this.reset(); }
        reset() {
            this.x = Math.random() * canvas.width;
            this.y = Math.random() * canvas.height;
            this.size = Math.random() * 2 + 0.6;
            this.speedX = (Math.random() - 0.5) * 0.4;
            this.speedY = (Math.random() - 0.5) * 0.4;
            this.life = Math.random() * 180 + 100;
        }
        update() {
            this.x += this.speedX;
            this.y += this.speedY;
            this.life -= 0.3;
            if (this.life <= 0 || this.x < 0 || this.x > canvas.width || this.y < 0 || this.y > canvas.height) this.reset();
        }
        draw() {
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
            ctx.fillStyle = particleColor;
            ctx.fill();
        }
    }
    for (let i = 0; i < maxParticles; i++) particles.push(new Particle());

    function animate(currentTime) {
        animationId = requestAnimationFrame(animate);
        const deltaTime = currentTime - lastTime;
        if (deltaTime < 1000 / targetFPS) return;
        lastTime = currentTime;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        particles.forEach(p => { p.update(); p.draw(); });
        for (let i = 0; i < particles.length; i++) {
            const p1 = particles[i];
            const checkCount = Math.min(3, particles.length - i - 1);
            for (let j = i + 1; j <= i + checkCount; j++) {
                if (j >= particles.length) break;
                const p2 = particles[j];
                const dx = p1.x - p2.x;
                const dy = p1.y - p2.y;
                const dist = Math.sqrt(dx*dx + dy*dy);
                if (dist < 120) {
                    ctx.beginPath();
                    ctx.moveTo(p1.x, p1.y);
                    ctx.lineTo(p2.x, p2.y);
                    ctx.strokeStyle = 'rgba(' + particleLineRGB.r + ',' + particleLineRGB.g + ',' + particleLineRGB.b + ',' + ((1 - dist/120) * particleLineBaseA * 1.2) + ')';
                    ctx.stroke();
                }
            }
        }
    }

    document.addEventListener('visibilitychange', function() {
        if (document.hidden) {
            if (animationId) { cancelAnimationFrame(animationId); animationId = null; }
        } else {
            if (!animationId && getComputedStyle(canvas).display !== 'none') { lastTime = 0; animationId = requestAnimationFrame(animate); }
        }
    });
    window.addEventListener('load', function () {
        if (getComputedStyle(canvas).display === 'none') return;
        animationId = requestAnimationFrame(animate);
    });

    // ===================== 管理入口 =====================
    document.getElementById('adminEntry').addEventListener('click', function(e) {
        e.preventDefault();
        const pwd = prompt('请输入平台管理密码：');
        if (!pwd) return;
        fetch('/api/admin_auto_login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ password: pwd })
        })
        .then(async r => {
            const text = await r.text();
            try { return JSON.parse(text); }
            catch(e) {
                throw new Error('服务器返回了非 JSON 数据 (HTTP ' + r.status + '): ' + text.substring(0, 200));
            }
        })
        .then(data => {
            if (data.success) window.location.href = '/admin/dashboard';
            else alert(data.error || '密码验证失败，请重新输入');
        })
        .catch(err => alert('请求失败: ' + err.message));
    });

    // ===================== 退出登录 =====================
    function logout() {
        fetch('/logout').finally(() => window.location.href = '/');
    }

    // ===================== 数字增长特效 =====================
    function animateCounter(el) {
        const target = parseInt(el.dataset.count, 10);
        const suffix = el.dataset.suffix || '';
        const duration = 2000;
        const start = performance.now();
        function step(now) {
            const progress = Math.min((now - start) / duration, 1);
            const eased = 1 - Math.pow(1 - progress, 3);
            const val = Math.floor(eased * target);
            el.textContent = val + suffix;
            if (progress < 1) requestAnimationFrame(step);
            else el.textContent = target + suffix;
        }
        requestAnimationFrame(step);
    }
    const statObserver = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                animateCounter(entry.target);
                statObserver.unobserve(entry.target);
            }
        });
    }, { threshold: 0.3 });
    document.querySelectorAll('.stat-num[data-count]').forEach(el => statObserver.observe(el));

    // ===================== 国际化 + 主题切换 =====================
    const I18N = {
        zh: {
            'nav.products':'产品矩阵','nav.hardware':'智能硬件','nav.subjects':'学科覆盖','nav.ai':'AI 学伴','nav.video':'演示视频','nav.download':'下载中心','nav.report':'学情报告',
            'nav.console':'管理控制台','nav.logout':'退出登录','nav.login':'登录','nav.register':'免费注册',
            'hero.badge':'全新 AI 批改引擎已上线 · 手写识别准确率 98%',
            'hero.title':'AI 驱动的智能批改<br><span class="grad">让每位老师告别重复劳动</span>',
            'hero.lead':'智鉴琢 Smarviso 面向中小学打造一体化智慧教学系统，AI 自动批改试卷作业，自动生成学情报告，家校数据实时互通，大幅降低教师重复性工作。',
            'hero.cta_trial':'立即免费试用','hero.cta_video':'观看演示视频','hero.cta_contact':'商务咨询',
            'hero.visual.title':'AI 批改引擎运行中','hero.visual.sub':'实时处理 128 份作业',
            'hero.visual.acc':'准确率','hero.visual.time':'平均耗时','hero.visual.today':'今日批改',
            'hero.visual.progress':'批改进度','hero.visual.done':'作业批改完成','hero.visual.report':'学情报告已生成',
            'cert.c1':'一体智慧Agent','cert.c2':'全链路 HTTPS 加密','cert.c3':'自研手写识别引擎','cert.c4':'多端数据实时同步','cert.c5':'家长端可控可管',
            'hw.title':'智能硬件终端 · 智鉴琢学习平板','hw.desc':'软硬一体的自主学习终端，把 AI 批改、错题本、学情报告装进书包——随时随地书写作答、拍照上传、查看报告',
            'vision.title':'愿景与使命','vision.t1':'创设学习体验','vision.t2':'激发每个学生','vision.t3':'驾驭自主学习',
            'vision.desc':'我们希望让每一次作业批改都成为一次真实的学习反馈，用 AI 释放教师的重复劳动，让老师把时间真正花在"教"与"育"上，让学生获得及时、具体、有温度的成长指引。',
            'vision.s1':'批改效率','vision.s2':'AI 智能体','vision.s3':'随时可用',
            'login.title':'选择你的身份','login.desc':'同一个账号体系，为教师、学生、家长提供各自专属的工作台与数据视图',
            'cards.teacher.title':'教师端','cards.teacher.desc':'发布作业、AI 自动批改、班级学情报表、题库管理','cards.teacher.login':'教师登录入口','cards.teacher.register':'教师账号注册',
            'cards.student.title':'学生端','cards.student.desc':'查看批改试卷、专属错题本、专项练习、课堂 PK','cards.student.login':'学生登录入口','cards.student.register':'学生账号注册',
            'cards.parent.title':'家长端','cards.parent.desc':'绑定子女账号、查看原卷、成绩推送、错题同步','cards.parent.login':'家长登录入口','cards.parent.register':'家长绑定注册',
            'video.title':'2 分钟，看懂智鉴琢','video.desc':'从扫描上传到自动批改、从学情看板到家长推送，完整流程一次看清','video.unsupported':'您的浏览器不支持视频播放，请更换浏览器访问',
            'products.title':'多场景构建自主学习生态','products.desc':'基于自研教育大模型与核心算法，深度贯通家庭和学校学习场景，系统化塑造学生的自主学习能力',
            'products.p1.title':'AI 智能批改','products.p1.desc':'覆盖选择、判断、填空、简答、作文六大题型，客观题秒级判分，主观题 AI 辅助评分。','products.p1.t1':'六大题型','products.p1.t2':'秒级响应','products.p1.t3':'AI 智能',
            'products.p2.title':'智能学习平板','products.p2.desc':'软硬一体的自主学习终端，10.1 英寸高清触控屏，拍照上传、AI 答疑、错题回看一站完成。','products.p2.t1':'拍照批改','products.p2.t2':'手写作答','products.p2.t3':'学情报告',
            'products.p3.title':'AI 未来课堂','products.p3.desc':'人机协同的常态化自主学习解决方案，辅助教师组织教学，实时呈现全班作答与薄弱点。','products.p3.t1':'学情诊断','products.p3.t2':'资源推送','products.p3.t3':'实时看板',
            'products.p4.title':'未来实践教育','products.p4.desc':'聚焦跨学科的线下自主探究实践，沉浸式教育剧场、寒暑假研学营与本地单日研学营。','products.p4.t1':'沉浸式剧场','products.p4.t2':'研学营','products.p4.t3':'跨学科',
            'subjects.title':'深挖学科本质，覆盖全学科批改','subjects.desc':'遵循认知科学原理，用沉浸式动画、真实情境重构知识，让晦涩变有趣，实现底层原理的深刻理解与知识应用的高效统一',
            'subjects.math':'数学','subjects.math_d':'公式 / 推理 / 几何','subjects.physics':'物理','subjects.physics_d':'力学 / 电学 / 实验',
            'subjects.chem':'化学','subjects.chem_d':'方程式 / 反应 / 计算','subjects.bio':'生物','subjects.bio_d':'概念 / 图解 / 实验',
            'subjects.chn':'语文','subjects.chn_d':'阅读 / 作文 / 文言','subjects.eng':'英语','subjects.eng_d':'听力 / 阅读 / 写作',
            'subjects.hist':'历史','subjects.hist_d':'朝代 / 事件 / 史料','subjects.geo':'地理','subjects.geo_d':'地球 / 气候 / 人文',
            'subjects.moral':'道德与法治','subjects.moral_d':'法治 / 国情 / 时政','subjects.science':'科学','subjects.science_d':'观察 / 探究 / 实验',
            'subjects.it':'信息技术','subjects.it_d':'编程 / 应用 / 操作','subjects.art':'美术','subjects.art_d':'鉴赏 / 技法 / 创作',
            'ai.title':'让孩子拥有专属的 AI 智能学伴','ai.desc':'提供个性化、即时反馈和情境化的支持，让孩子轻松、专注的自主学习，并感受到情感认同',
            'ai.a1.title':'AI 批改大师','ai.a1.tag':'一拍即解，精准批改','ai.a1.desc':'一键拍照上传，AI 即刻完成批改并给出思路点拨与详细解析，拒绝直接给答案。',
            'ai.a2.title':'AI 私人助教','ai.a2.tag':'专属私教，随叫随到','ai.a2.desc':'为你量身打造的"一对一"AI 导师，24 小时答疑解惑，精准定位知识薄弱点。',
            'ai.a3.title':'AI 规划导师','ai.a3.tag':'因材施教，定制计划','ai.a3.desc':'动态组建一个与你水平相匹配的"虚拟班级"，安排个性化的学习节奏与内容。',
            'ai.a4.title':'AI 思维教练','ai.a4.tag':'学会思考与表达','ai.a4.desc':'通过启发式提问，还原思考过程，帮你从"解一题"到"通一类"。',
            'ai.a5.title':'AI 自律伙伴','ai.a5.tag':'游戏化激励，习惯养成','ai.a5.desc':'将学习任务化为趣味挑战，在正向反馈中自然建立自主学习的节奏。',
            'ai.a6.title':'AI 情感陪伴','ai.a6.tag':'情绪慰藉，暖心鼓励','ai.a6.desc':'有温度、能共情的 AI，平等对话，缓解学习焦虑与情绪问题。',
            'stats.title':'数据看智鉴琢','stats.desc':'海量数据见证成长，每一次互动都是进步',
            'stats.teachers':'合作在校教师','stats.graded':'累计批改作业份数','stats.accuracy':'AI 手写识别准确率','stats.agents':'AI 智能体','stats.tip':'数据仅供参考',
            'eval.title':'真实用户评价','eval.desc':'来自一线教师、家长与学生的真实使用体验，见证智鉴琢陪伴每一个成长瞬间',
            'eval.t_name':'庄老师','eval.t_role':'教师 · 高中语文','eval.t_text':'以前手动批改作文和作业每天要占用我三四个小时，现在拍照上传，AI 几分钟就批完，还能自动生成每个孩子的薄弱点报告。省下的时间都用在备课和个别辅导上，班里成绩明显提升，我也更有精力关注每个孩子的成长了。',
            'eval.p_name':'周老师','eval.p_role':'教师 · 高中物理','eval.p_text':'以前批改高中物理作业，最头疼的是统计全班正答率和把受力分析、实验题的错因逐个归类，经常忙到深夜。现在系统自动生成每个知识点的掌握情况和错因分布，一眼就能看出哪些题型、哪几个学生需要补强，讲评课更有针对性，学生学物理的思路也清晰多了。',
            'eval.s_name':'小涵','eval.s_role':'学生 · 高一','eval.s_text':'AI 好友会陪我做题、耐心讲错题，还会用鼓励的话给我打气。做错的题目会自动整理成错题本，复习的时候直接就能看，上课也不怕被老师点名了，成绩进步了好多。',
            'eval.t2_name':'张老师','eval.t2_role':'教师 · 高中地理','eval.t2_text':'以前每次地理测验，光统计全班正答率就要忙到很晚。现在系统自动生成每个知识点的掌握情况，一眼就能看出哪个题型、哪几个学生需要补救，讲评课更有针对性，孩子们对地理课的兴趣也更高了。',
            'eval.p2_name':'尤先生','eval.p2_role':'家长 · 高中学生爸爸','eval.p2_text':'以前总担心孩子有没有认真完成作业，现在在手机上一看就知道批改情况、错在哪里、掌握得怎么样，周末该怎么辅导也心里有数。孩子也愿意把学习情况讲给我听，我们交流顺畅多了。',
            'eval.s2_name':'思远','eval.s2_role':'学生 · 高二','eval.s2_text':'错题不用再手抄整理了，AI 会自动收进错题本，还会推荐类似的题目巩固。不会的随时问 AI 好友，不怕问老师丢面子，复习更有底气，临近考试的焦虑也小了很多。',
            'dl.title':'最新下载日志','dl.sub':'· Windows 教师端与 Agent Skill 已上线','dl.more':'下载中心',
            'dl.win_title':'智鉴琢教师工作台 · Windows 版','dl.win_sub':'完整功能桌面客户端 · 支持批量扫描批改',
            'dl.skill_title':'智鉴琢 Agent Skill','dl.skill_sub':'WorkBuddy / Deep Harness / MCP 插件 · 让 Agent 直接操作教学数据','dl.skill_guide':'使用说明',
            'dl.meta_ver':'版本','dl.meta_size':'大小','dl.meta_date':'更新','dl.download':'立即下载','dl.all':'查看全部',
            'dl.empty':'安装包与 Agent Skill 正在准备中，稍后再来查看~','dl.recent':'最近更新',
            'dl.cta_prefix':'点击此处进入','dl.cta_center':'下载中心','dl.cta_hint':' · 查看教师端 / 学生端 / 家长端安装包与 Agent Skill（Windows / Android / iOS / MCP）','dl.cta_arrow':'进入下载中心',
            'news.title':'公司新闻','news.desc':'公司动态与 AI 智慧知识库精选，最近更新 6 条','news.more':'阅读详情',
            'footer.brand_desc':'AI 驱动的自主学习，让每个中国孩子都能掌握面向未来的核心能力。',
            'footer.product':'产品中心','footer.all_features':'产品矩阵','footer.subjects':'学科覆盖','footer.board':'Smartviso board','footer.about':'关于我们',
            'footer.support':'支持服务','footer.docs':'操作文档中心','footer.download':'下载中心','footer.agreement':'用户服务协议','footer.privacy':'用户隐私政策','footer.support_online':'在线客服',
            'footer.contact':'联系我们','footer.weixin_cs':'企业微信客服','footer.weixin_tip':'扫描二维码添加企业微信客服',
            'footer.copyright':'© 2026 智鉴琢科技（温州）有限公司',
            'footer.trial_tip':'注册账号+添加企微客服，新学校免费试用 60 天 | 产品反馈邮箱：kcaipi@163.com','footer.admin_entry':'平台管理后台入口',
            'modal.title':'选择身份登录 / 注册','modal.intro':'智鉴琢 Smarviso 为教师、学生、家长、学校管理员提供专属工作台。请选择您的身份进入对应端。','modal.teacher':'教师端','modal.teacher_desc':'布置作业、AI 批改、班级学情、题库管理','modal.student':'学生端','modal.student_desc':'作业提交、错题本、学习报告','modal.parent':'家长端','modal.parent_desc':'绑定子女、查看成绩、家校互通','modal.admin':'学校管理员','modal.admin_desc':'学校管理、师生管理、组织邀请码','modal.login':'登录','modal.register':'注册','modal.apply':'申请','modal.tip':'登录后系统将根据您的 UID 自动识别身份，下次访问可自动登录',
            'business.modal_title':'商务咨询','business.modal_text':'扫码联系客服，获取免费 60+ 天试用权限',
            'culture.kick':'企业文化','culture.title':'让技术有温度，让教育有回响','culture.desc':'智鉴琢相信：好的教育科技不是替代老师，而是把老师从重复劳动中解放出来，把时间还给孩子。我们用它塑造每一天的产品与每一次更新。',
            'culture.v1.t':'以生为本','culture.v1.d':'一切产品设计都以孩子的真实成长出发，拒绝制造焦虑，只提供恰到好处的引导与陪伴。',
            'culture.v2.t':'长期主义','culture.v2.d':'教育是慢工细活，我们愿意用十年之功打磨一套系统，不求速成，只求每一步都扎实。',
            'culture.v3.t':'技术创新','culture.v3.d':'坚持自研核心算法与中文手写识别引擎，把 AI 用得充分、也用得克制，让技术真正解决问题。',
            'culture.v4.t':'温度同行','culture.v4.d':'做有人味儿的技术——让老师减轻负担，让孩子被看见、被鼓励，让家校沟通更顺畅。',
            'journey.kick':'发展历程','journey.title':'一路走来，与教育同行','journey.desc':'从一间工作室到覆盖教师、学生、家长多端的智慧教学系统，我们用每一步打磨回应每一份信任。',
            'journey.m1.t':'启动研发','journey.m1.d':'正式启动智慧教学系统与 AI 批改引擎的全面自研，从一间工作室出发与教育同行。',
            'journey.m3.t':'AI 智能学伴发布','journey.m3.d':'基于多智能体协同架构的 AI 智能学伴正式上线，批改、答疑、规划、陪伴一体化，聚焦学生自主学习能力培养。',
            'journey.m4.t':'教师端 PC 客户端','journey.m4.d':'Windows 教师工作台一键安装包发布，支持批量扫描批改与离线作业处理，把批改效率再提一档。',
            'journey.m5.t':'师小智智慧 Agent','journey.m5.d':'真正接入教学系统的 AI Agent 上线——一句话查学情、组卷、建作业、发起批改，老师的多面手已经就位。','journey.m6.t':'有限公司注册成立','journey.m6.d':'智鉴琢科技（温州）有限公司正式注册成立，智慧教学产品迈入商业化新阶段。',
            'service.kick':'服务保障','service.title':'为什么选择智鉴琢','service.desc':'不止是工具，更是一整套看得见效果、用得安心、跟着成长的服务。',
            'service.s1.t':'免费试用 60 天','service.s1.d':'注册即享 60 天全功能免费试用，无需信用卡，效果看得见再续约。',
            'service.s2.t':'极速上云部署','service.s2.d':'云端开箱即用，无需自建机房；也支持按校本地化部署，数据自主可控。',
            'service.s3.t':'数据安全合规','service.s3.d':'全链路 HTTPS 加密，支持数据留在校内、权限收敛到教师本人，隐私有边界。',
            'service.s4.t':'贴心专属服务','service.s4.d':'专属对接顾问 + 7×24 在线客服，从开通到上手全程陪伴，随时响应。',
            'service.s5.t':'培训与文档','service.s5.d':'提供教师端使用培训、操作文档中心与演示视频，零门槛上手不是口号。',
            'service.s6.t':'持续快速迭代','service.s6.d':'每周产品迭代，把一线反馈第一时间变成好用功能，你的建议我们真的在听。',
            'cta.title':'今天就让 AI 帮你接下批改的活','cta.sub':'注册即享 60 天免费试用，无需信用卡，三分钟开启智慧教学','cta.trial':'立即免费试用','cta.contact':'商务咨询'
        },
        en: {
            'nav.products':'Products','nav.hardware':'Hardware','nav.subjects':'Subjects','nav.ai':'AI Companions','nav.video':'Demo Video','nav.download':'Downloads','nav.report':'Reports',
            'nav.console':'Console','nav.logout':'Log Out','nav.login':'Log In','nav.register':'Sign Up',
            'hero.badge':'New AI Grading Engine Online · 98% Handwriting Accuracy',
            'hero.title':'AI-Powered Smart Grading<br><span class="grad">Free Every Teacher from Repetition</span>',
            'hero.lead':'Smarviso builds an all-in-one smart teaching system for K-12. AI auto-grades papers and homework, generates learning reports, and syncs data between school and home — greatly reducing repetitive teacher workload.',
            'hero.cta_trial':'Start Free Trial','hero.cta_video':'Watch Demo','hero.cta_contact':'Business Inquiry',
            'hero.visual.title':'AI Grading Engine Running','hero.visual.sub':'Processing 128 papers in real-time',
            'hero.visual.acc':'Accuracy','hero.visual.time':'Avg. Time','hero.visual.today':'Graded Today',
            'hero.visual.progress':'Progress','hero.visual.done':'Grading Complete','hero.visual.report':'Report Generated',
            'cert.c1':'Integrated Smart Agent','cert.c2':'Full-Chain HTTPS','cert.c3':'In-house Handwriting OCR','cert.c4':'Real-time Multi-device Sync','cert.c5':'Parental Controls',
            'hw.title':'Smart Hardware · Smarviso Learning Tablet','hw.desc':'An integrated hardware-and-software learning terminal: AI grading, mistake book and learning reports in one backpack-friendly device.',
            'vision.title':'Vision & Mission','vision.t1':'Create Learning Experiences','vision.t2':'Inspire Every Student','vision.t3':'Master Self-Directed Learning',
            'vision.desc':'We want every homework grading session to become a real learning feedback — releasing teachers from repetitive work through AI, letting them spend time on teaching and nurturing, and giving students timely, specific, warm guidance.',
            'vision.s1':'Faster Grading','vision.s2':'AI Agents','vision.s3':'Always Available',
            'login.title':'Choose Your Identity','login.desc':'One account system, dedicated dashboards and data views for teachers, students and parents.',
            'cards.teacher.title':'Teacher','cards.teacher.desc':'Assign homework, AI auto-grading, class analytics, question bank','cards.teacher.login':'Teacher Login','cards.teacher.register':'Teacher Sign Up',
            'cards.student.title':'Student','cards.student.desc':'View graded papers, mistake book, targeted practice, class PK','cards.student.login':'Student Login','cards.student.register':'Student Sign Up',
            'cards.parent.title':'Parent','cards.parent.desc':'Bind child account, view original papers, score push, mistake sync','cards.parent.login':'Parent Login','cards.parent.register':'Parent Bind & Sign Up',
            'video.title':'Understand Smarviso in 2 Minutes','video.desc':'From scan upload to auto-grading, from analytics dashboard to parent push — see the full flow in one go.','video.unsupported':'Your browser does not support video playback. Please try another browser.',
            'products.title':'Building a Self-Directed Learning Ecosystem','products.desc':'Based on our self-developed education LLM and core algorithms, we deeply connect home and school learning scenarios to systematically shape students\' self-directed learning ability.',
            'products.p1.title':'AI Smart Grading','products.p1.desc':'Covers choice, true/false, fill-in, short-answer and essay questions — objective items scored in seconds, subjective items scored with AI assistance.','products.p1.t1':'6 Types','products.p1.t2':'Instant','products.p1.t3':'AI Smart',
            'products.p2.title':'Smart Learning Tablet','products.p2.desc':'An integrated hardware-and-software terminal with a 10.1-inch HD touchscreen for photo grading, AI Q&A and mistake review.','products.p2.t1':'Photo Grading','products.p2.t2':'Handwriting','products.p2.t3':'Reports',
            'products.p3.title':'AI Future Classroom','products.p3.desc':'A human-machine collaborative solution for routine self-directed learning, assisting teachers in class and showing live class responses and weak points.','products.p3.t1':'Diagnosis','products.p3.t2':'Resource Push','products.p3.t3':'Live Board',
            'products.p4.title':'Future Practice Education','products.p4.desc':'Cross-disciplinary offline inquiry practice: immersive education theatre, holiday camps, and local day camps.','products.p4.t1':'Immersive Theatre','products.p4.t2':'Camps','products.p4.t3':'Cross-Disciplinary',
            'subjects.title':'Dig Deep into Subject Essence','subjects.desc':'Following cognitive science principles, we reconstruct knowledge with immersive animation and real-world scenarios — making the obscure interesting and unifying deep understanding with efficient application.',
            'subjects.math':'Mathematics','subjects.math_d':'Formulas / Reasoning / Geometry','subjects.physics':'Physics','subjects.physics_d':'Mechanics / Electricity / Experiments',
            'subjects.chem':'Chemistry','subjects.chem_d':'Equations / Reactions / Calculation','subjects.bio':'Biology','subjects.bio_d':'Concepts / Diagrams / Experiments',
            'subjects.chn':'Chinese','subjects.chn_d':'Reading / Writing / Classical','subjects.eng':'English','subjects.eng_d':'Listening / Reading / Writing',
            'subjects.hist':'History','subjects.hist_d':'Dynasties / Events / Sources','subjects.geo':'Geography','subjects.geo_d':'Earth / Climate / Humanity',
            'subjects.moral':'Morality & Law','subjects.moral_d':'Rule of Law / National / Current','subjects.science':'Science','subjects.science_d':'Observe / Explore / Experiment',
            'subjects.it':'IT','subjects.it_d':'Coding / Applications / Operations','subjects.art':'Arts','subjects.art_d':'Appreciation / Skills / Creation',
            'ai.title':'Every Child Deserves Their Own AI Companion','ai.desc':'Providing personalized, instant-feedback and contextual support — making self-directed learning relaxed, focused, and emotionally validated.',
            'ai.a1.title':'AI Grading Master','ai.a1.tag':'Snap, Solve, Grade','ai.a1.desc':'Upload a photo, AI grades instantly and provides hints and detailed analysis — never just the answer.',
            'ai.a2.title':'AI Private Tutor','ai.a2.tag':'Your Own Tutor, Anytime','ai.a2.desc':'A personalized 1-on-1 AI tutor, answering questions 24/7 and pinpointing knowledge gaps.',
            'ai.a3.title':'AI Study Planner','ai.a3.tag':'Adaptive Study Plan','ai.a3.desc':'Dynamically form a "virtual class" matching your level and arrange a personalized pace and content.',
            'ai.a4.title':'AI Thinking Coach','ai.a4.tag':'Learn to Think & Express','ai.a4.desc':'Through Socratic questioning, reconstruct the thinking process and move from "solving one problem" to "mastering a category".',
            'ai.a5.title':'AI Self-Discipline Buddy','ai.a5.tag':'Gamified Habit Building','ai.a5.desc':'Turn learning tasks into playful challenges and build self-directed learning rhythms naturally through positive feedback.',
            'ai.a6.title':'AI Emotional Companion','ai.a6.tag':'Warm Encouragement','ai.a6.desc':'A caring, empathetic AI that talks as equals and eases learning anxiety and emotional issues.',
            'stats.title':'Smarviso in Numbers','stats.desc':'Massive data bears witness to growth — every interaction is progress.',
            'stats.teachers':'Partner Teachers','stats.graded':'Papers Graded','stats.accuracy':'AI Handwriting Accuracy','stats.agents':'AI Agents','stats.tip':'Data for reference only',
            'eval.title':'Real Feedback from Users','eval.desc':'Real experiences from frontline teachers, parents and students — witnessing Smarviso accompany every moment of growth.',
            'eval.t_name':'Teacher Zhuang','eval.t_role':'Teacher · Senior High Chinese','eval.t_text':'Grading compositions and homework by hand used to take 3–4 hours every day. Now I just upload photos and AI grades them in minutes, while auto-generating weak-point reports for each student. The time saved goes into lesson prep and one-on-one coaching — class scores visibly improved and I have more energy for every child.',
            'eval.p_name':'Teacher Zhou','eval.p_role':'Teacher · Senior High Physics','eval.p_text':'Grading senior-high physics homework used to mean staying up late tallying correct-answer rates and categorizing mistakes in force analysis and experiment questions by hand. Now the system auto-generates mastery per knowledge point and mistake distribution, so I can see at a glance which question types and which students need reinforcement. My review sessions are far more targeted, and students approach physics with a clearer mind.',
            'eval.s_name':'Xiaohan','eval.s_role':'Student · Senior 1','eval.s_text':'My AI buddy practices with me, patiently explains mistakes, and cheers me on. Wrong problems are automatically organized into a mistake book for review. I\'m no longer afraid of being called on in class, and my grades have improved a lot.',
            'eval.t2_name':'Teacher Zhang','eval.t2_role':'Teacher · Senior High Geography','eval.t2_text':'It used to take me until late just tallying correct-answer rates after every geography quiz. Now the system auto-generates mastery per knowledge point, so I can see at a glance which question types and which students need remediation — targeted review, and students became more interested in geography.',
            'eval.p2_name':'Mr. You','eval.p2_role':'Parent · Middle School Dad','eval.p2_text':'I used to worry whether my child actually completed homework. Now I can see grading results, where mistakes are and how well things are mastered right on my phone, and I know exactly what to help with on weekends. My child also shares more about school — we communicate much more smoothly.',
            'eval.s2_name':'Siyuan','eval.s2_role':'Student · Senior 2','eval.s2_text':'I no longer hand-copy mistakes — the AI automatically files them into a mistake book and recommends similar questions to practice. I can ask my AI buddy anytime without the awkwardness of asking in class, so review feels more confident and I worry less about upcoming exams.',
            'dl.title':'Latest Download Log','dl.sub':'· Windows Teacher App and Agent Skill are Live','dl.more':'Downloads Center',
            'dl.win_title':'Smarviso Teacher Workbench · Windows','dl.win_sub':'Full-feature desktop client · Batch scan grading',
            'dl.skill_title':'Smarviso Agent Skill','dl.skill_sub':'WorkBuddy / Deep Harness / MCP plugin · Let agents work with teaching data','dl.skill_guide':'Usage Guide',
            'dl.meta_ver':'Version','dl.meta_size':'Size','dl.meta_date':'Updated','dl.download':'Download Now','dl.all':'View All',
            'dl.empty':'Installers and Agent Skill are being prepared. Check back later.','dl.recent':'Recent Updates',
            'dl.cta_prefix':'Click to enter','dl.cta_center':'Downloads Center','dl.cta_hint':' · Teacher / Student / Parent installers and Agent Skill (Windows / Android / iOS / MCP)','dl.cta_arrow':'Go to Downloads',
            'news.title':'Company News','news.desc':'Company news and selected AI education knowledge, latest 6 updates.','news.more':'Read More',
            'footer.brand_desc':'AI-powered self-directed learning, enabling every Chinese child to master future-ready core capabilities.',
            'footer.product':'Products','footer.all_features':'Product Matrix','footer.subjects':'Subject Coverage','footer.ai':'AI Companions','footer.about':'About Us',
            'footer.support':'Support','footer.docs':'Docs Center','footer.download':'Downloads','footer.agreement':'User Agreement','footer.privacy':'Privacy Policy','footer.support_online':'Online Support',
            'footer.contact':'Contact Us','footer.weixin_cs':'WeCom Service','footer.weixin_tip':'Scan the QR code to add WeCom customer service',
            'footer.copyright':'© 2026 Zhijianzhuo Technology (Wenzhou) Co., Ltd.',
            'footer.trial_tip':'Register + add WeCom customer service — new schools get a 60-day free trial | Feedback: kcaipi@163.com','footer.admin_entry':'Platform Admin Entry',
            'modal.title':'Select Identity to Log In / Sign Up','modal.intro':'Smarviso provides dedicated workspaces for teachers, students, parents and school admins. Pick your identity to enter the right portal.','modal.teacher':'Teacher','modal.teacher_desc':'Assign homework, AI grading, class analytics, question bank','modal.student':'Student','modal.student_desc':'Submit homework, mistake book, learning reports, efficiency list','modal.parent':'Parent','modal.parent_desc':'Bind child, view scores, home-school messaging','modal.admin':'School Admin','modal.admin_desc':'School management, teacher/student management, invite codes','modal.login':'Log In','modal.register':'Sign Up','modal.apply':'Apply','modal.tip':'After login, the system auto-detects your identity by UID. Auto-login on next visit.',
            'business.modal_title':'Business Inquiry','business.modal_text':'Scan to contact customer service and get a free trial of 60+ days.',
            'culture.kick':'Culture','culture.title':'Technology with Heart, Education that Echoes','culture.desc':'Smarviso believes great education technology does not replace teachers — it frees them from repetitive work and gives the time back to children. It shapes our products and every update we ship.',
            'culture.v1.t':'Students First','culture.v1.d':'Every product decision starts from a child\'s real growth. We avoid manufacturing anxiety and offer guidance and companionship that is just right.',
            'culture.v2.t':'Long-term Thinking','culture.v2.d':'Education is slow and careful. We\'re willing to spend a decade perfecting one system — not chasing quick wins, but making every step solid.',
            'culture.v3.t':'Technology Innovation','culture.v3.d':'We develop our own core algorithms and Chinese handwriting recognition engine — using AI fully yet judiciously, so technology truly solves problems.',
            'culture.v4.t':'Companionship with Warmth','culture.v4.d':'Technology with a human touch — lightening teachers\' load, making children seen and encouraged, and smoothing home-school communication.',
            'journey.kick':'Journey','journey.title':'Walking Forward, Side by Side with Education','journey.desc':'From a small studio to a smart teaching system covering teachers, students and parents — every step of refinement answers a measure of trust.',
            'journey.m1.t':'R&D Kicks Off','journey.m1.d':'Full in-house development of the smart teaching system and AI grading engine kicked off, starting from a single studio and growing with educators.',
            'journey.m3.t':'AI Companion Launched','journey.m3.d':'The AI companion built on a multi-agent architecture went live — grading, Q&A, planning and companionship in one, focused on self-directed learning.',
            'journey.m4.t':'Teacher PC Client','journey.m4.d':'The Windows teacher workbench one-click installer launched, supporting batch scan grading and offline homework handling.',
            'journey.m5.t':'ShiXiaoZhi Smart Agent','journey.m5.d':'A true AI agent wired into the teaching system — one sentence queries progress, composes papers, creates homework and starts grading. Your versatile assistant is ready.','journey.m6.t':'Company Officially Incorporated','journey.m6.d':'ZhiJianZhuo (Wenzhou) Technology Co., Ltd. was formally registered, marking a new commercial stage for its smart teaching products.',
            'service.kick':'Service','service.title':'Why Choose Smarviso','service.desc':'More than a tool — a complete service that proves its value, earns your trust, and grows with you.',
            'service.s1.t':'60-Day Free Trial','service.s1.d':'Register for 60 days of full-featured free trial. No credit card. See real results before you renew.',
            'service.s2.t':'Rapid Cloud Deployment','service.s2.d':'Open and use instantly from the cloud, no server room needed; on-premise deployment per school is also supported.',
            'service.s3.t':'Secure & Compliant','service.s3.d':'Full-chain HTTPS encryption, with data staying on campus and permissions scoped to each teacher — privacy with boundaries.',
            'service.s4.t':'Dedicated Support','service.s4.d':'A dedicated account manager plus 7×24 online support, accompanying you from onboarding to daily use.',
            'service.s5.t':'Training & Docs','service.s5.d':'Teacher training, a documentation center and demo videos make a zero-barrier start more than a slogan.',
            'service.s6.t':'Fast Iteration','service.s6.d':'Weekly product iterations turn frontline feedback into useful features fast. We really listen to your suggestions.',
            'cta.title':'Let AI Take Over the Grading Grind Today','cta.sub':'Register for a 60-day free trial. No credit card. Start smart teaching in three minutes.','cta.trial':'Start Free Trial','cta.contact':'Business Inquiry'
        }
    };

    let currentLang = 'zh';
    function applyLang(lang) {
        if (!I18N[lang]) lang = 'zh';
        currentLang = lang;
        const dict = I18N[lang];
        document.documentElement.lang = (lang === 'en') ? 'en' : 'zh-CN';
        document.querySelectorAll('[data-i18n]').forEach(el => {
            const k = el.getAttribute('data-i18n');
            if (dict[k] !== undefined) el.textContent = dict[k];
        });
        document.querySelectorAll('[data-i18n-html]').forEach(el => {
            const k = el.getAttribute('data-i18n-html');
            if (dict[k] !== undefined) el.innerHTML = dict[k];
        });
        const langBtn = document.getElementById('langToggleBtn');
        if (langBtn) langBtn.textContent = (lang === 'en') ? '中' : 'EN';
    }

    function applyTheme(theme) {
        if (theme === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
        else document.documentElement.removeAttribute('data-theme');
        const tBtn = document.getElementById('themeToggleBtn');
        if (tBtn) {
            const icon = tBtn.querySelector('i');
            if (icon) icon.className = (theme === 'dark') ? 'fas fa-sun' : 'fas fa-moon';
        }
        if (typeof window.__refreshParticleColor === 'function') setTimeout(window.__refreshParticleColor, 50);
    }

    (function() {
        try {
            const savedLang = localStorage.getItem('smarviso_lang');
            if (savedLang === 'en') applyLang('en'); else applyLang('zh');
        } catch(e) { applyLang('zh'); }
        try {
            const savedTheme = localStorage.getItem('smarviso_theme');
            applyTheme(savedTheme === 'dark' ? 'dark' : 'light');
        } catch(e) { applyTheme('light'); }
    })();

    const themeBtn = document.getElementById('themeToggleBtn');
    if (themeBtn) {
        themeBtn.addEventListener('click', function() {
            const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
            const next = isDark ? 'light' : 'dark';
            applyTheme(next);
            try { localStorage.setItem('smarviso_theme', next); } catch(e) {}
        });
    }
    const langBtn = document.getElementById('langToggleBtn');
    if (langBtn) {
        langBtn.addEventListener('click', function() {
            const next = (currentLang === 'zh') ? 'en' : 'zh';
            applyLang(next);
            try { localStorage.setItem('smarviso_lang', next); } catch(e) {}
        });
    }

function openShixiaozhiAnnounce() {
    document.getElementById('newsDetailTitle').textContent = '师小智教学智慧 Agent 正式上线';
    document.getElementById('newsDetailDate').textContent = '2026-10-22';
    var row = function (d, a, g, t) {
        return '<tr>' +
            '<th style="padding:10px 12px;text-align:left;color:var(--text-secondary);white-space:nowrap;border-top:1px solid var(--border-subtle);">' + d + '</th>' +
            '<td style="padding:10px 12px;border-top:1px solid var(--border-subtle);color:var(--text-primary);">' + a + '</td>' +
            '<td style="padding:10px 12px;border-top:1px solid var(--border-subtle);color:var(--text-tertiary);">' + g + '</td>' +
            '<td style="padding:10px 12px;border-top:1px solid var(--border-subtle);color:var(--text-tertiary);">' + t + '</td></tr>';
    };
    var chip = function (t, d) {
        return '<div style="background:var(--surface);border:1px solid var(--border-subtle);border-radius:12px;padding:.9rem 1rem;">' + t +
            '<div style="color:var(--text-secondary);font-size:.86rem;line-height:1.6;margin-top:4px;">' + d + '</div></div>';
    };
    var h =
        '<p style="line-height:1.9;">师小智不再是「只会聊天的问答机器人」，而是真正接入你的教学系统、能直接替你办事的智慧 Agent。教师登录工作台，用一句自然语言就能<b>查班级、看成绩、追错题、组试卷、建作业、发起批改、管理通知</b>。说得清，就办得到——看到的每一组数据，都来自你学校真实的学情。</p>' +
        '<h5 style="margin:1.3rem 0 .6rem;color:var(--text-primary);">它凭什么「不一样」？</h5>' +
        '<p style="line-height:1.9;">市面上的通用 AI 助手（ChatGPT、豆包、文心一言等）能说会道，却看不见你的数据、更无法替你办事；传统教务系统功能齐全，却要你在十几个页面里来回点按。师小智把两者的短板都补上了。</p>' +
        '<div style="overflow-x:auto;border:1px solid var(--border-subtle);border-radius:12px;">' +
            '<table style="width:100%;border-collapse:collapse;font-size:.85rem;">' +
                '<thead><tr style="background:var(--surface-hover);">' +
                    '<th style="padding:10px 12px;text-align:left;color:var(--text-tertiary);white-space:nowrap;">对比维度</th>' +
                    '<th style="padding:10px 12px;text-align:left;">师小智智慧 Agent</th>' +
                    '<th style="padding:10px 12px;text-align:left;">通用 AI 助手</th>' +
                    '<th style="padding:10px 12px;text-align:left;">传统教务系统</th>' +
                '</tr></thead><tbody>' +
                row('<b style="color:var(--primary);">查数据</b>', '直连真实班级、成绩、错题、任务，<b style="color:var(--primary);">一问即出分数段、均分、提交率</b>', '无权限，只能泛泛建议', '要逐页翻找、手动汇总') +
                row('<b style="color:var(--primary);">替你办事</b>', '一句话<b style="color:var(--primary);">组卷、建作业、发起批改、管通知</b>', '仅对话，无法触达业务', '每步都要手动点按') +
                row('<b style="color:var(--primary);">懂教学懂批改</b>', '作文/框选/扫描<b style="color:var(--primary);">多模式智能批改</b>，准确率 98%', '无专业评分与批改闭环', '只记录打分，无智能批改') +
                row('<b style="color:var(--primary);">上手成本</b>', '自然语言提问，<b style="color:var(--primary);">零培训</b>', '依赖个人构思提示词', '界面复杂需专门培训') +
                row('<b style="color:var(--primary);">数据安全</b>', '<b style="color:var(--primary);">按校定制</b>，数据留在校内', '数据上传第三方模型', '数据在校内但欠智能') +
            '</tbody></table></div>' +
        '<h5 style="margin:1.4rem 0 .7rem;color:var(--text-primary);">六大创新亮点</h5>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;">' +
            chip('<b style="color:var(--text-primary);">学情一句话直达</b>', '查班级、看分数段、追错题，说话就能问出来。') +
            chip('<b style="color:var(--text-primary);">一句话组卷建作业</b>', '按知识点自动出题组卷，文档、图片一键建成作业发布。') +
            chip('<b style="color:var(--text-primary);">多模式智能批改</b>', '框选、扫描、作文智批多入口，识别准确率 98%。') +
            chip('<b style="color:var(--text-primary);">家校提醒管家</b>', '汇总班级通知、一键已读，还能代写家校留言。') +
            chip('<b style="color:var(--text-primary);">学生信息秒查</b>', '一句话定位学生，学情表现了然于心。') +
            chip('<b style="color:var(--text-primary);">数据留在校内</b>', '按校定制、权限收敛到教师本人，安全可控。') +
        '</div>' +
        '<p style="margin-top:1.3rem;"><a href="/register" style="display:inline-block;padding:.65rem 1.5rem;border-radius:100px;background:var(--primary);color:#fff;font-weight:600;text-decoration:none;">免费注册，立即体验师小智</a></p>';
    document.getElementById('newsDetailContent').innerHTML = h;
    var m = document.getElementById('newsDetailModal');
    if (typeof bootstrap !== 'undefined' && window.bootstrap.Modal) {
        window.bootstrap.Modal.getOrCreateInstance(m).show();
    } else if (m) {
        m.classList.add('show'); m.style.display = 'block';
    }
}

(function () {
    'use strict';

    /* 首页体验问答接口，与 index.php 同目录 */
    var API_URL = 'homepage_chat.php';

    var modalEl  = document.getElementById('moduleExperienceModal');
    var titleEl  = document.getElementById('meTitle');
    var descEl   = document.getElementById('meDesc');
    var iconEl   = document.getElementById('meIcon');
    var quickEl  = document.getElementById('meQuick');
    var chatEl   = document.getElementById('meChat');
    var inputEl  = document.getElementById('meInput');
    var sendBtn  = document.getElementById('meSendBtn');

    if (!modalEl || !chatEl || !inputEl) return;

    var currentModule = null;
    var history = [];
    var sending = false;

    /* ---------- 各模块配置 ---------- */
    var MODULES = [
        {
            selector: '.product-card',
            icon: 'fa-layer-group',
            title: function (el) { return txt(el, '.product-card-title'); },
            desc:  function (el) { return txt(el, '.product-card-desc'); },
            prompts: ['这个产品适合什么学校使用？', '能帮老师解决哪些具体问题？', '怎么申请试用？']
        },
        {
            selector: '.ai-agent-card',
            icon: 'fa-robot',
            title: function (el) { return txt(el, '.ai-agent-title'); },
            desc:  function (el) { return txt(el, '.ai-agent-desc'); },
            prompts: ['这个 AI 智能体怎么用？', '适合几年级学生？', '和普通 AI 问答有什么区别？']
        },
        {
            selector: '.subject-card',
            icon: 'fa-book-open',
            title: function (el) { return txt(el, '.subject-card-name'); },
            desc:  function (el) { return '覆盖内容：' + txt(el, '.subject-card-desc'); },
            prompts: ['这个学科支持哪些题型批改？', '主观题能自动评分吗？', '有配套练习资源吗？']
        },
        {
            selector: '.cert-card',
            icon: 'fa-shield-halved',
            title: function (el) { return txt(el, '.cert-card-title'); },
            desc:  function (el) { return txt(el, '.cert-card-sub'); },
            prompts: ['这项保障具体包含什么？', '学生数据安全怎么保证？']
        },
        {
            selector: '.hw-feature',
            icon: 'fa-tablet-screen-button',
            title: function (el) { return txt(el, '.t'); },
            desc:  function (el) { return txt(el, '.d'); },
            prompts: ['平板必须联网才能用吗？', '手写笔支持哪些操作？', '能同步到家长端吗？']
        },
        {
            selector: '.vv-item',
            icon: 'fa-chart-simple',
            title: function (el) { return txt(el, '.l'); },
            desc:  function (el) { return '数值：' + txt(el, '.n'); },
            prompts: ['这个数据是怎么统计的？', '多久更新一次？', '报告能导出吗？']
        }
    ];

    function txt(el, sel) {
        var n = el.querySelector(sel);
        return n ? (n.textContent || '').replace(/\s+/g, ' ').trim() : '';
    }
    function clip(s, n) { return s && s.length > n ? s.slice(0, n) + '…' : s; }

    /* ---------- 绑定点击 ---------- */
    MODULES.forEach(function (m) {
        document.querySelectorAll(m.selector).forEach(function (el) {
            if (el.classList.contains('no-link')) return;   /* 标记为无链接的卡片不绑定点击 */
            el.classList.add('me-clickable');
            el.addEventListener('click', function (e) {
                if (e.target.closest('a, button')) return;   /* 内部链接/按钮不拦截 */
                e.preventDefault();
                openExperience(el, m);
            });
        });
    });

    function openExperience(el, m) {
        var title = clip(m.title(el) || '模块体验', 40);
        var desc  = clip(m.desc(el) || '', 120);

        currentModule = { title: title, desc: desc };
        history = [];

        titleEl.textContent = title;
        descEl.textContent  = desc;
        iconEl.className    = 'fas ' + (m.icon || 'fa-wand-magic-sparkles');

        /* 快捷提问 */
        quickEl.innerHTML = '';
        (m.prompts || []).forEach(function (p) {
            var b = document.createElement('button');
            b.type = 'button';
            b.textContent = p;
            b.addEventListener('click', function () { send(p); });
            quickEl.appendChild(b);
        });

        /* 欢迎语 */
        chatEl.innerHTML = '';
        addBubble('assistant',
            '你好！我是「' + title + '」的 AI 体验助手。' +
            (desc ? '这个模块' + (desc.charAt(desc.length - 1) === '。' ? '' : '：') + desc : '') +
            '你可以直接提问，也可以点上面的快捷问题开始体验～');

        inputEl.value = '';
        autosize();

        if (window.bootstrap && window.bootstrap.Modal) {
            window.bootstrap.Modal.getOrCreateInstance(modalEl).show();
        }
    }

    /* ---------- 气泡 ---------- */
    function addBubble(role, text, typing) {
        var wrap = document.createElement('div');
        wrap.className = 'me-msg ' + role;
        var av = document.createElement('div');
        av.className = 'me-avatar';
        av.innerHTML = role === 'user' ? '<i class="fas fa-user"></i>' : '<i class="fas fa-robot"></i>';
        var b = document.createElement('div');
        b.className = 'me-bubble' + (typing ? ' typing' : '');
        b.textContent = text || '';
        wrap.appendChild(av);
        wrap.appendChild(b);
        chatEl.appendChild(wrap);
        chatEl.scrollTop = chatEl.scrollHeight;
        return b;
    }

    function autosize() {
        inputEl.style.height = 'auto';
        inputEl.style.height = Math.min(inputEl.scrollHeight, 120) + 'px';
    }

    /* ---------- 发送 ---------- */
    function send(text) {
        if (sending) return;
        var msg = (text == null ? inputEl.value : text).trim();
        if (!msg) return;
        if (msg.length > 1000) msg = msg.slice(0, 1000);

        inputEl.value = '';
        autosize();
        addBubble('user', msg);

        var bubble = addBubble('assistant', '', true);
        sending = true;
        sendBtn.disabled = true;
        inputEl.disabled = true;

        var payload = {
            module: currentModule ? currentModule.title : '智鉴琢平台',
            desc:   currentModule ? currentModule.desc  : '',
            message: msg,
            history: history
        };

        fetch(API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        })
        .then(function (res) {
            if (!res.ok || !res.body) throw new Error('网络请求失败（HTTP ' + res.status + '）');
            var reader  = res.body.getReader();
            var decoder = new TextDecoder('utf-8');
            var buffer = '', full = '', errMsg = '';

            function pump() {
                return reader.read().then(function (r) {
                    if (r.done) {
                        if (errMsg) throw new Error(errMsg);
                        if (!full) throw new Error('AI 未返回内容，请重试');
                        bubble.classList.remove('typing');
                        history.push({ role: 'user', content: msg }, { role: 'assistant', content: full });
                        if (history.length > 8) history = history.slice(-8);
                        return;
                    }
                    buffer += decoder.decode(r.value, { stream: true });
                    var idx;
                    while ((idx = buffer.indexOf('\n')) >= 0) {
                        var line = buffer.slice(0, idx).replace(/\r$/, '');
                        buffer = buffer.slice(idx + 1);
                        if (line.indexOf('data:') !== 0) continue;
                        var data = line.slice(5).trim();
                        if (!data || data === '[DONE]') continue;
                        var json;
                        try { json = JSON.parse(data); } catch (e) { continue; }
                        if (json.error) { errMsg = json.error; continue; }
                        var delta = json.choices && json.choices[0] && json.choices[0].delta
                                  ? json.choices[0].delta.content : '';
                        if (delta) {
                            full += delta;
                            bubble.textContent = full;
                            chatEl.scrollTop = chatEl.scrollHeight;
                        }
                    }
                    return pump();
                });
            }
            return pump();
        })
        .catch(function (err) {
            bubble.classList.remove('typing');
            var box = bubble.closest('.me-msg');
            if (box) box.classList.add('error');
            bubble.textContent = '⚠️ ' + (err && err.message ? err.message : '请求失败，请稍后重试');
            chatEl.scrollTop = chatEl.scrollHeight;
        })
        .then(function () {
            sending = false;
            sendBtn.disabled = false;
            inputEl.disabled = false;
            inputEl.focus();
        });
    }

    /* ---------- 交互事件 ---------- */
    sendBtn.addEventListener('click', function () { send(); });

    inputEl.addEventListener('input', autosize);

    inputEl.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
            e.preventDefault();
            send();
        }
    });

    modalEl.addEventListener('shown.bs.modal', function () {
        inputEl.focus();
        chatEl.scrollTop = chatEl.scrollHeight;
    });
})();

(function(){
    var bar=document.createElement('div');
    bar.className='scroll-progress';
    document.body.appendChild(bar);
    var ticking=false;
    function upd(){
        var de=document.documentElement;
        var max=de.scrollHeight-de.clientHeight;
        bar.style.width=(max>0?(window.scrollY/max)*100:0)+'%';
        ticking=false;
    }
    window.addEventListener('scroll',function(){if(!ticking){ticking=true;requestAnimationFrame(upd);}},{passive:true});
    window.addEventListener('resize',upd);
    upd();
})();

(function(){
    'use strict';
    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    /* 入场动效兜底：动画若被暂停/节流，1.6s 后强制恢复可见 */
    setTimeout(function(){
        document.querySelectorAll('.nav-area > .navbar-nav > .nav-item, .nav-area > .navbar-ops, .v3-intro')
            .forEach(function(el){ el.classList.add('v3-settled'); });
    }, 1600);

    /* ---- 1. 滚动入场错峰：同组元素依次登场 ---- */
    document.querySelectorAll('.fade-in-up').forEach(function(el){
        if(!el.parentElement) return;
        var sibs = Array.prototype.filter.call(el.parentElement.children, function(c){
            return c.classList && c.classList.contains('fade-in-up');
        });
        var i = sibs.indexOf(el);
        if(i > 0) el.style.setProperty('--v3-stagger', Math.min(i, 5) * 90 + 'ms');
    });

    /* ---- 2. 提问框：字数统计 ---- */
    var input  = document.getElementById('meInput');
    var count  = document.getElementById('meCharCount');
    var modal  = document.getElementById('moduleExperienceModal');
    var sendB  = document.getElementById('meSendBtn');
    var quick  = document.getElementById('meQuick');
    function syncCount(){
        if(input && count){
            count.textContent = input.value.length;
            count.style.color = input.value.length > 900 ? '#f59e0b' : '';
        }
    }
    if(input && count){
        input.addEventListener('input', syncCount);
        input.addEventListener('keydown', function(e){ if(e.key === 'Enter' && !e.shiftKey) setTimeout(syncCount, 0); });
        if(modal) modal.addEventListener('shown.bs.modal', syncCount);
        if(sendB) sendB.addEventListener('click', function(){ setTimeout(syncCount, 0); });
        if(quick) quick.addEventListener('click', function(){ setTimeout(syncCount, 0); });
        syncCount();
    }

    if(reduced) return;

    /* ---- 3. 按钮点击水波纹 ---- */
    document.addEventListener('pointerdown', function(e){
        var t = e.target.closest && e.target.closest('.btn-glow, .me-send-btn, .me-quick button');
        if(!t || t.disabled) return;
        var r = t.getBoundingClientRect();
        var size = Math.max(r.width, r.height) * 1.7;
        var s = document.createElement('span');
        s.className = 'v3-ripple';
        s.style.width = s.style.height = size + 'px';
        s.style.left = (e.clientX - r.left - size / 2) + 'px';
        s.style.top  = (e.clientY - r.top  - size / 2) + 'px';
        t.appendChild(s);
        setTimeout(function(){ s.remove(); }, 720);
    });

    /* ---- 4. Hero 光标光晕 + 视觉卡片轻微视差 ---- */
    var hero = document.querySelector('.hero');
    var visual = document.querySelector('.hero-visual');
    if(hero && window.matchMedia('(min-width:992px)').matches){
        hero.addEventListener('pointermove', function(e){
            var r = hero.getBoundingClientRect();
            hero.style.setProperty('--v3-cx', (e.clientX - r.left) + 'px');
            hero.style.setProperty('--v3-cy', (e.clientY - r.top) + 'px');
            if(visual){
                var vr = visual.getBoundingClientRect();
                var x = ((e.clientX - vr.left) / vr.width - .5) * 14;
                var y = ((e.clientY - vr.top) / vr.height - .5) * 10;
                visual.style.setProperty('--v3-px', x.toFixed(1) + 'px');
                visual.style.setProperty('--v3-py', y.toFixed(1) + 'px');
            }
        }, {passive:true});
        hero.addEventListener('pointerleave', function(){
            if(visual){
                visual.style.setProperty('--v3-px', '0px');
                visual.style.setProperty('--v3-py', '0px');
            }
        });
    }

    /* ---- 5. 首屏开场编排：逐项立体揭幕（只播放一次） ---- */
    function v3Intro(sel, seq){
        var el = document.querySelector(sel);
        if(!el) return;
        el.style.setProperty('--v3-in-delay', (120 + seq * 105) + 'ms');
        el.classList.add('v3-intro');
    }
    [
        ['.hero-badge', 0],
        ['.hero h1', 1],
        ['.hero-visual', 2],
        ['.hero p.lead', 3]
    ].forEach(function(p){ v3Intro(p[0], p[1]); });
    document.querySelectorAll('.hero-actions .btn-glow').forEach(function(el, i){
        el.style.setProperty('--v3-in-delay', (120 + (4 + i * .55) * 105) + 'ms');
        el.classList.add('v3-intro');
    });

    /* ---- 6. 数据卡片：数字滚动 + 进度条生长 ---- */
    function v3ParseNum(text){
        var m = /^([^\d\-]*)(-?[\d,]+(?:\.\d+)?)([\s\S]*)$/.exec((text || '').trim());
        if(!m) return null;
        var raw = m[2], target = parseFloat(raw.replace(/,/g, ''));
        if(!isFinite(target)) return null;
        return {
            prefix:m[1], suffix:m[3], target:target,
            decimals: raw.indexOf('.') >= 0 ? raw.split('.')[1].length : 0,
            grouping: raw.indexOf(',') >= 0
        };
    }
    function v3Fmt(v, info){
        var s = v.toFixed(info.decimals);
        if(info.grouping){
            var p = s.split('.');
            p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
            s = p.join('.');
        }
        return info.prefix + s + info.suffix;
    }
    function v3CountUp(el, info, delay){
        el.classList.add('v3-num-glow');
        var dur = 1400, start = null, done = false;
        function finish(){
            if(done) return;
            done = true;
            el.textContent = v3Fmt(info.target, info);
            el.classList.remove('v3-num-glow');
        }
        setTimeout(function(){
            requestAnimationFrame(function step(ts){
                if(done) return;
                if(start === null) start = ts;
                var p = Math.min((ts - start) / dur, 1);
                el.textContent = v3Fmt(info.target * (1 - Math.pow(1 - p, 3)), info);
                if(p < 1) requestAnimationFrame(step);
                else finish();
            });
        }, delay);
        /* 兜底：标签页在后台被节流、rAF 不推进时，仍强制落到最终值 */
        setTimeout(finish, delay + dur + 500);
    }
    var numEls = Array.prototype.slice.call(document.querySelectorAll('.vmc-stat-num'));
    var progPct = document.querySelector('.vmc-progress-label span:last-child');
    if(progPct) numEls.push(progPct);
    numEls.forEach(function(el, i){
        var info = v3ParseNum(el.textContent);
        if(info) v3CountUp(el, info, 700 + i * 130);
    });

    var fill = document.querySelector('.vmc-progress-fill');
    if(fill){
        var pct = parseFloat(fill.style.width);
        if(!isFinite(pct)){
            var pw = parseFloat(getComputedStyle(fill.parentNode).width);
            pct = pw ? (parseFloat(getComputedStyle(fill).width) / pw * 100) : 87;
        }
        fill.style.transition = 'none';
        fill.style.width = '0%';
        /* 用定时器而非帧回调触发，后台标签页也不会把进度条卡在 0 */
        setTimeout(function(){
            fill.style.transition = 'width 1.5s cubic-bezier(.16,1,.3,1)';
            fill.style.width = pct + '%';
        }, 120);
    }

    /* 一次性光效兜底：动画被暂停时也能收干净，避免光带残留 */
    setTimeout(function(){
        var card = document.querySelector('.visual-main-card');
        var h1 = document.querySelector('.hero h1');
        if(card) card.classList.add('v3-scan-done');
        if(h1) h1.classList.add('v3-sweep-done');
    }, 2800);
})();

(function () {
    /* 图片：懒加载 + 载入淡入，减少布局跳动与生硬闪现 */
    var imgs = Array.prototype.slice.call(document.querySelectorAll('section img'));
    imgs.forEach(function (img, i) {
        if (i >= 2 && !img.hasAttribute('loading')) img.setAttribute('loading', 'lazy');
        if (!img.hasAttribute('decoding')) img.setAttribute('decoding', 'async');
        if (img.complete && img.naturalWidth) return;
        img.style.transition = 'opacity .5s ease, transform .5s ease';
        img.style.opacity = '0';
        img.style.transform = 'scale(1.015)';
        function show() { img.style.opacity = '1'; img.style.transform = 'none'; }
        img.addEventListener('load', show, { once: true });
        img.addEventListener('error', show, { once: true });
    });
})();

(function () {
    'use strict';
    // 尊重系统「减少动态效果」偏好
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    /* ---------- 1. 点击烟花粒子 ---------- */
    var canvas = document.createElement('canvas');
    canvas.id = 'fx-fireworks-canvas';
    document.body.appendChild(canvas);
    var ctx = canvas.getContext('2d');
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var W = 0, H = 0, rafId = null, lastFrame = 0;
    var particles = [];
    var MAX_PARTICLES = 260;
    var PALETTE = ['#4f46e5', '#6366f1', '#818cf8', '#a5b4fc', '#06b6d4', '#f59e0b', '#10b981', '#ffffff'];

    function resize() {
        W = window.innerWidth; H = window.innerHeight;
        canvas.width = W * dpr; canvas.height = H * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener('resize', resize, { passive: true });

    function burst(x, y) {
        var count = 22 + Math.floor(Math.random() * 10);
        var hueShift = Math.floor(Math.random() * PALETTE.length);
        for (var i = 0; i < count; i++) {
            if (particles.length >= MAX_PARTICLES) break;
            var angle = (Math.PI * 2 * i) / count + (Math.random() - .5) * .25;
            var speed = 2.2 + Math.random() * 4.8;
            particles.push({
                x: x, y: y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed - 1.2,
                life: 1,
                decay: .012 + Math.random() * .010,
                size: 1.6 + Math.random() * 2.6,
                gravity: .10 + Math.random() * .06,
                color: PALETTE[(i + hueShift) % PALETTE.length]
            });
        }
        canvas.classList.add('active');
        if (!rafId) { lastFrame = 0; rafId = requestAnimationFrame(render); }
    }

    function render(ts) {
        ctx.clearRect(0, 0, W, H);
        // 限帧 ~60fps，避免高刷屏耗电
        if (ts - lastFrame < 14) { rafId = requestAnimationFrame(render); return; }
        lastFrame = ts;
        for (var i = particles.length - 1; i >= 0; i--) {
            var p = particles[i];
            p.x += p.vx; p.y += p.vy;
            p.vy += p.gravity;
            p.vx *= .985; p.vy *= .985;
            p.life -= p.decay;
            if (p.life <= 0) { particles.splice(i, 1); continue; }
            ctx.globalAlpha = Math.max(0, p.life);
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
        if (particles.length) {
            rafId = requestAnimationFrame(render);
        } else {
            rafId = null;
            canvas.classList.remove('active');
        }
    }

    // 点击空白/卡片区域触发烟花；跳过表单输入、文本选择与交互态元素
    document.addEventListener('click', function (e) {
        var t = e.target;
        if (!t || t.nodeType !== 1) return;
        var tag = t.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable) return;
        var sel = window.getSelection && window.getSelection().toString();
        if (sel && sel.length > 0) return;
        // 弹窗内表单区不触发，避免干扰填写
        if (t.closest('.me-composer, .modal-body form, input, textarea')) return;
        burst(e.clientX, e.clientY);
    }, { passive: true });

    /* ---------- 2. 按钮涟漪反馈（仅视觉，不拦截事件） ---------- */
    document.addEventListener('pointerdown', function (e) {
        var btn = e.target.closest && e.target.closest('a.btn, button.btn, .nav-cta-login, .nav-cta-register, .btn-glow, .me-send-btn');
        if (!btn) return;
        var rect = btn.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        if (getComputedStyle(btn).position === 'static') btn.style.position = 'relative';
        var r = document.createElement('span');
        r.className = 'fx-ripple';
        var size = Math.max(rect.width, rect.height) * 2.2;
        r.style.width = size + 'px'; r.style.height = size + 'px';
        r.style.left = (e.clientX - rect.left) + 'px';
        r.style.top = (e.clientY - rect.top) + 'px';
        btn.appendChild(r);
        setTimeout(function () { if (r.parentNode) r.parentNode.removeChild(r); }, 650);
    }, { passive: true });
})();

(function () {
    // 导航滚动收缩（幂等：宿主页面已有同逻辑时只是重复赋值）
    var nav = document.querySelector('.navbar');
    if (nav) {
        var onScroll = function () {
            if (window.scrollY > 60) nav.classList.add('scrolled');
            else nav.classList.remove('scrolled');
        };
        onScroll();
        window.addEventListener('scroll', onScroll, { passive: true });
    }
    // 当前页高亮：按真实路由计算，三页共用同一套逻辑（不写死在任一页）
    (function () {
        var links = document.querySelectorAll('.nav-area .navbar-nav .nav-link');
        if (!links.length) return;
        var here = location.pathname.replace(/\/+$/, '') || '/';
        links.forEach(function (a) {
            var href = a.getAttribute('href') || '';
            if (!href || href.charAt(0) === '#') return;
            var target;
            try {
                target = new URL(href, location.origin).pathname.replace(/\/+$/, '') || '/';
            } catch (e) { return; }
            if (!target) return;
            // 仅当本站路径能「唯一匹配」时高亮，避免 / 误命中全部
            var hit = (target === here) ||
                      (target !== '/' && here.indexOf(target) === 0);
            if (hit) {
                a.classList.add('nav-current');
                a.setAttribute('aria-current', 'page');
            }
        });
    })();
    // 折叠菜单兜底：仅在 Bootstrap Collapse 不可用时接管，避免与官方 JS 双重切换
    var toggler = document.querySelector('.navbar-toggler');
    var collapse = document.getElementById('navbarNav');
    var bsReady = !!(window.bootstrap && window.bootstrap.Collapse);
    if (toggler && collapse && !bsReady) {
        toggler.addEventListener('click', function (e) {
            e.preventDefault();
            collapse.classList.toggle('show');
            toggler.setAttribute('aria-expanded', collapse.classList.contains('show') ? 'true' : 'false');
        });
        collapse.querySelectorAll('a').forEach(function (a) {
            a.addEventListener('click', function () { collapse.classList.remove('show'); });
        });
    }
})();

(function () {
    if (!window.IntersectionObserver) return;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var hero = document.querySelector('.hero-bg-video .hero-bg-media video');
    var promo = document.getElementById('promoVideo');
    if (hero) {
        if (getComputedStyle(hero.parentNode).display === 'none') {
            hero.preload = 'none';
            hero.removeAttribute('autoplay');
            try { hero.load(); } catch (e) {}
        } else {
            hero.preload = 'metadata';
        }
    }

    var targets = [hero, promo].filter(Boolean);
    if (!targets.length) return;

    var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
            var v = entry.target;
            if (entry.isIntersecting) {
                if (v.__perfAutoPaused) {
                    v.__perfAutoPaused = false;
                    v.play().catch(function () {});
                } else if (v === hero && !reduce) {
                    v.play().catch(function () {});
                }
            } else if (!v.paused) {
                v.pause();
                v.__perfAutoPaused = true;
            }
        });
    }, { threshold: 0.15 });

    targets.forEach(function (v) { io.observe(v); });

    if (promo) {
        document.querySelectorAll('a[href="#video"]').forEach(function (a) {
            a.addEventListener('click', function () {
                if (promo.preload !== 'metadata') promo.preload = 'metadata';
            });
        });
    }
})();
