# Ami Personal Space

一个像素 CRT 风格的个人空间站，用 React、TypeScript 和 Vite 搭建。主页像一台可交互的桌面电脑，用户可以打开「个人介绍」「阿迷的小酒馆」「联系方式」「我的电脑」四个窗口，也可以把窗口独立打开成单页视图。

## 功能

- CRT 开机动画与故障终端背景
- 可拖拽、可调整大小的桌面窗口
- 独立窗口链接：`?space=profile`、`?space=tavern`、`?space=contact`、`?space=computer`
- 可拖拽个人工牌、卡片轮播、文件夹展开动效
- 响应式桌面与移动端布局

## 本地开发

```bash
npm install
npm run dev
```

同一 Wi-Fi 下用手机预览：

```bash
npm run dev:lan
```

启动后使用终端里显示的 `Network` 地址，例如 `http://100.65.254.170:5173/`。

## 验证

```bash
npm run build
npm run lint
```

## 部署

仓库包含 GitHub Pages workflow。推送到 `main` 后，GitHub Actions 会自动构建并部署到：

```text
https://<你的 GitHub 用户名>.github.io/ami-personal-space/
```

## 技术栈

- React 19
- TypeScript
- Vite
- GSAP
- Three.js 生态依赖
