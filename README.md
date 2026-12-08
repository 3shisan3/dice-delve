# 骰子地牢 (`dice-delve`) — v1.0.0

> **一句话卖点**：把骰子嵌进 3×3 符文石板，利用**邻接连携**（同点共振、顺子导流与棱镜/增幅/雷链/汲魂光环）打出爆炸伤害与护盾，闯过三层地牢十五场战斗、构筑你的专属骰子肉鸽流派！

- **当前版本**：`v1.0.0`（与 [status.json](./status.json) 同步）
- **在线试玩**：https://3shisan3.github.io/dice-delve/
- **仓库地址**：https://github.com/3shisan3/dice-delve
- **技术栈**：原生 HTML5 / CSS3 / ES Modules / Canvas 2D / SVG 连携层 / 本地 CC0 像素精灵与 OGG/WAV 音效素材（零构建链、零外链 CDN）

---

## 宣传素材与画面预览

所有宣传截图均保存在 [`docs/screenshots/`](./docs/screenshots/) 目录，可直接用于发布与分发：

| 场景 | 存放路径 | 说明 |
| --- | --- | --- |
| 桌面端主战斗 | [`docs/screenshots/promo-battle-desktop.png`](./docs/screenshots/promo-battle-desktop.png) | 1280×900 战斗舞台、3×3 符文石板与多重邻接连携预览 |
| 桌面端开始界面 | [`docs/screenshots/promo-start-desktop.png`](./docs/screenshots/promo-start-desktop.png) | 三档难度选择、历史最高分/最深进度与连携速览 |
| 手机竖屏 390×844 | [`docs/screenshots/promo-mobile-portrait.png`](./docs/screenshots/promo-mobile-portrait.png) | 单手触屏点选与拖放嵌骰，零横向溢出 |
| 手机横屏 844×390 | [`docs/screenshots/promo-mobile-landscape.png`](./docs/screenshots/promo-mobile-landscape.png) | 左右双栏单屏完整操作布局 |

![桌面端战斗截图](./docs/screenshots/promo-battle-desktop.png)

---

## 核心玩法

1. **掷骰与嵌入**：每回合掷出 4–5 颗骰子，将其嵌入 3×3 棋盘上的符文石板（烈焰剑板、玄铁盾板、共鸣棱镜、蚀毒符板、炽热增幅、汲魂圣板、冰霜锁板、连锁雷板）。
2. **邻接连携**：上下左右相邻的已嵌骰子会自动触发连携：
   - **同点共振**：相邻点数相同，双方主效果各 **+3**（持有遗物「双子魔镜」翻倍至 **+6**）。
   - **顺子导流**：相邻点数差 1，双方主效果各 **+2** 且额外获得 **+1 护盾**。
   - **石板光环**：棱镜强化四周、增幅强化攻防、雷板按邻接数追加雷伤、汲魂在有邻接时触发吸血回复。
3. **三层地牢 15 场战斗与肉鸽构筑**：
   - **第一层 · 苔石地窟**（古老石坛）→ **第二层 · 熔岩锻炉**（中央符格 +2）→ **第三层 · 虚空圣殿**（每条连携额外 +1 伤害，终战「骰运魔主」）。
   - 战后三选一：安装/升级 Lv.2 石板、获取永久遗物（8 种），或营火休整回血。
4. **三档难度曲线**：见习（52 HP / 3 次重掷）、冒险（44 HP / 2 次重掷 / 得分 ×1.25）、噩梦（36 HP / 强敌高伤 / 得分 ×1.6），最高分与音效偏好自动持久化至 `localStorage`。

---

## 操作方式

### 触屏 / 鼠标
- **点选嵌入**：点击骰子托盘中的骰子，再点击棋盘石板即可嵌入；轻点已嵌骰子可取回。
- **拖拽换位**：直接从托盘或已嵌石板上按住拖拽到任意石板格（拖到空白处可取回）。
- **重掷与发动**：点击「重掷」刷新未嵌骰子；点击「发动符文」结算本回合攻防。
- **顶部操作栏**：规则（15 秒上手）、音效静音切换、暂停（切后台/失焦自动暂停）、一键重开。

### 键盘快捷键
| 按键 | 功能 |
| --- | --- |
| `1`–`5` | 选中对应编号骰子（奖励界面 `1`–`3` 选择奖励） |
| `方向键` / `W A S D` | 移动 3×3 符文棋盘光标 |
| `Enter` / `Space` | 嵌入当前骰子 / 无未选骰子时发动符文 / 确认开始与重开 |
| `Backspace` | 取回光标格的已嵌骰子 |
| `R` | 重掷未嵌骰子 |
| `P` / `Esc` | 暂停 / 继续（或关闭规则与取消安装石板） |
| `H` | 打开 / 关闭 15 秒规则指南 |
| `M` | 静音 / 取消静音 |

---

## 本地运行与构建说明

本项目为**纯静态原生 ES Modules 工程，无需 `npm install` 或任何打包构建步骤**，使用任意本地静态服务器即可运行：

```bash
# 1. 进入项目目录
cd dice-delve

# 2. 启动本地静态服务（Python 3）
python -m http.server 8000 --bind 127.0.0.1

# 3. 浏览器打开
# http://127.0.0.1:8000/
```

### 自动化验证与素材同步

```bash
# 运行完整 Playwright 验收（桌面 1280x900 + 手机竖屏 390x844 + 手机横屏 844x390 + 60fps 性能预算 + 0 外链检查）
python tools/verify.py

# 验证线上部署地址
python tools/verify.py --url https://3shisan3.github.io/dice-delve/

# 如需从共享素材库重新同步本地 CC0 素材并刷新 LICENSES.md
python tools/sync_assets.py
```

---

## 许可声明与项目文档

- **自研代码**：MIT License
- **第三方美术与音效素材**：全部复用自白名单 **CC0 1.0** 公共领域素材包（Kenney Tiny Dungeon / Tiny Battle / Boardgame Pack / Fantasy UI Borders / UI Pack / Interface Sounds / RPG Audio、OpenGameArt 512 Sound Effects），全部本地打包至 `assets/`，零外部 CDN 依赖。完整逐文件来源与许可清单见 [LICENSES.md](./LICENSES.md)。
- **开发阶段与验收清单**：[PLAN.md](./PLAN.md)
- **当前进度状态**：[status.json](./status.json)
