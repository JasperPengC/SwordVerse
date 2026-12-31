# SwordVerse · 大庚剑阵

基于 Web 的手势御剑 3D 交互页面：通过摄像头识别手势切换剑阵模式，以 600 把飞剑的实时粒子化编队呈现御剑飞行、大庚剑阵、天女散剑等效果。所有依赖（three.js、MediaPipe Tasks Vision、手部模型）均已本地化，无需联网。

## 运行

页面依赖本地 ES 模块与 WASM/模型文件，必须通过 HTTP 访问（不能直接双击 `index.html`）：

```bash
python -m http.server 8765 --bind 127.0.0.1
```

然后访问 <http://127.0.0.1:8765/>。Windows 下推荐直接双击 `start.bat`，会自动挑选可用端口、启动服务并用 Chrome/Edge 打开页面。

如果启动时报 `PermissionError: [WinError 10013]`，说明该端口被系统保留或占用（开启 Hyper-V / WSL / Docker 的 Windows 上 8000、8080 等端口常被划入保留范围），换一个端口即可，或直接使用 `start.bat`。需要摄像头权限、支持 WebGL 2 的浏览器（推荐最新版 Chrome / Edge）并开启硬件加速。

## 手势与按键

| 手势 | 模式 | 效果 |
| --- | --- | --- |
| 握拳 | 剑阵归位 | 飞剑收拢成球状剑阵，缓慢旋转待命 |
| 一指（仅食指伸出） | 御剑飞行 | 飞剑汇成彗星剑流，随手掌位置移动 |
| 三指（食指、中指、无名指） | 大庚剑阵 | 飞剑分为三道旋转剑环，交错成阵 |
| 五指张开 | 天女散剑 | 飞剑向四周飞散成剑雨 |

- 手掌位置实时控制场景方向与剑流中心（已做镜像与平滑）。
- 手离开画面约 1.6 秒后自动回到「剑阵归位」。
- 键盘 `1` `2` `3` `4` 可手动切换御剑飞行 / 大庚剑阵 / 天女散剑 / 剑阵归位（下一次识别到手部后恢复手势控制）。
- 右上角显示识别状态、推理后端（GPU/CPU）与帧率；右下角摄像头画面实时叠加手部骨架与伸指高亮。

## 实现

- **手势识别**：MediaPipe Tasks Vision `HandLandmarker`（VIDEO 模式、单只手、GPU 优先、失败自动回退 CPU），运行在 Web Worker 中，主线程不阻塞。
- **分类与防抖**：`src/gesture.js` 按手指各关节弦长比与夹角判定伸指，输出握拳 / 一指 / 三指 / 五指；滑动窗口多数投票 + 连续帧确认 + 短暂丢手容错，避免临界手势来回跳变；手掌坐标经 One Euro 滤波平滑。
- **渲染**：three.js r160（`EffectComposer` → `UnrealBloomPass` → `OutputPass`），`InstancedMesh` 绘制 600 把飞剑与拖尾，弹簧阻尼驱动位置与朝向过渡，模式切换有平滑加速与散开冲量。
- **界面**：无框架原生 ES 模块 + CSS，手绘风格手势图标说明、状态/FPS、摄像头骨架叠加、加载与错误重试遮罩。

## 目录结构

```
index.html              入口页面
styles.css              界面样式
src/main.js             启动流程、手势→模式映射、指针平滑、状态与调试钩子
src/gesture.js          手势分类、时序稳定器、One Euro 滤波器
src/tracker.js          摄像头采集、Worker 调度、骨架叠加绘制、错误文案
src/handWorker.js       MediaPipe HandLandmarker Worker（经典 Worker）
src/scene.js            three.js 场景、飞剑实例、拖尾、辉光与四种模式
tests/gesture.test.mjs  分类/稳定器/滤波器单元测试
vendor/three/           three.js r160 及后处理插件
vendor/mediapipe-tasks/ Tasks Vision 1.5.0 经典 bundle 与 WASM
vendor/models/          hand_landmarker.task
start.bat               Windows 一键启动本地服务并打开页面
```

## 测试

```bash
node --test tests/gesture.test.mjs
```
