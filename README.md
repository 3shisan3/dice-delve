# 骰子地牢 (`dice-delve`)

骰子肉鸽构筑：把骰子嵌进 3×3 符文石板，利用**邻接连携**（同点共振、顺子导流、棱镜/增幅/汲魂/雷链光环）打出爆发输出与护盾，闯过三层地牢十五场战斗并收集石板与遗物构筑。

- **技术栈**：原生 HTML5 + ES Modules + Canvas 2D + SVG 连携层 + Python(Pillow) 程序化本地素材（无构建链、零外链 CDN）
- **初始化日期**：2026-12-07
- **线上地址**：https://3shisan3.github.io/dice-delve/

## 本地运行

```bash
python -m http.server 8000 --bind 127.0.0.1
# 浏览器打开 http://127.0.0.1:8000/
```

本地自动化验证（Playwright 桌面 + 390×844 竖屏 + 844×390 横屏）：

```bash
python tools/verify.py
```

## 项目文档

- 开发阶段与验收清单：[PLAN.md](./PLAN.md)
- 当前进度状态：[status.json](./status.json)
- 许可声明：[LICENSES.md](./LICENSES.md)
