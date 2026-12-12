# ChatUI-CLI 面试深潜

本地、离线可用的项目源码学习站。无需登录或模型 API；学习进度存在浏览器 localStorage。源码证据采用审计时的路径和行号，后续代码变动可能使行号漂移。

## 启动

在 `interview-prep/` 中运行：

```powershell
& 'C:\nvm4w\nodejs\node_modules\bun\bin\bun.exe' run dev
```

打开 <http://localhost:4173>。构建：

```powershell
& 'C:\nvm4w\nodejs\node_modules\bun\bin\bun.exe' run build
```

构建输出在 `dist/`。运行构建版可使用任意静态文件服务器指向 `dist/`。开发站服务器直接提供源码目录。无需安装第三方依赖。Google Fonts 不可达时使用系统字体。

## 内容边界

证据与课程数据在 `data.js`、`resume.js`，逐层扩展答案在 `answerDetails.js`，交互在 `app.js`。目前覆盖 17 个源码课程、12 条连续追问链、63 层参考答案，以及按用户提供简历写的“简历深挖”页。页面没有编造性能数字；个人角色来自用户提供的简历，具体代码归属无法由仓库单独证明。

`foundations.js` 为串行屏障、多窗口发现、MCP over SSE / JSON-RPC、三级取消树增加从零开始的场景讲解；对应题目第一层答案会先展示概念、例子、源码与口语回答。题库现含 12 条追问链、63 个逐层问题。

`humanInterview.js` 另外提供按一场项目面试组织的 10 个阶段、38 道问题：从项目用户、Bun/Ink 选型和完整请求，到模型可信度、权限、IDE、会话、故障与验证。每题均有提问意图、完整回答、延伸追问和源码路径。运行 `bun run check:content` 可核对引用及内容完整性。

“模拟面试”的 **项目对话** 模式从这 38 道题随机抽题，用户先输入回答再展开参考答案，可把薄弱题加入复习中心。运行 `bun run check:ui` 可检查题库、模式切换与答案展开的页面接线。
