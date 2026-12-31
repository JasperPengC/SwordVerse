# SwordVerse · 大庚剑阵

基于 Web 的手势御剑 3D 交互页面：通过摄像头识别 7 种手势切换剑阵模式，以 900 把飞剑（760 把剑阵 + 140 把随行剑龙）的实时编队呈现御剑飞行、双剑合璧、大庚剑阵、天女散剑、万剑朝宗、聚剑成束等效果。所有依赖（three.js、MediaPipe Tasks Vision、手部模型）均已本地化，无需联网。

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
| 握拳 | 剑阵归位 | 飞剑收拢成双层球状剑阵，缓慢旋转待命 |
| 一指（仅食指伸出） | 御剑飞行 | 飞剑汇成彗星剑流，随手掌位置高速游走 |
| 剑指（食指 + 中指） | 双剑合璧 | 青紫双螺旋交缠上升，随手掌偏转 |
| 三指（食指、中指、无名指） | 大庚剑阵 | 三道旋转剑环交错成阵 |
| 五指张开 | 天女散剑 | 飞剑向四周飞散成剑雨 |
| 竖拇（仅拇指竖起） | 万剑朝宗 | 飞剑卷成上旋剑暴风，剑尖朝上翻涌 |
| 捏合（拇指与食指相捏） | 聚剑成束 | 飞剑聚成高速旋转的细长剑束 |

- **全模式跟随**：手掌位置通过弹簧阻尼牵引剑阵重心平滑跟随，不同模式有不同跟随幅度与惯性；指尖在世界空间中拖出光带，140 把随行飞剑沿光带盘绕成「剑龙」；静止时随行剑环绕成星环。
- **姿态控制**：手掌左右倾斜（roll）带动整个剑阵旋转并轻微倾斜镜头，手掌偏移量（tilt）影响阵型偏航；食指/捏合的光标环实时跟随手掌。
- **手势离开画面**约 1.6 秒后自动回到「剑阵归位」。
- **键盘 `1`–`7`** 手动切换：`1` 御剑飞行、`2` 大庚剑阵、`3` 天女散剑、`4` 剑阵归位、`5` 双剑合璧、`6` 万剑朝宗、`7` 聚剑成束（下一次识别到手部后恢复手势控制）。
- 右上角显示识别状态、推理后端（GPU/CPU）与帧率；右下角摄像头画面实时叠加手部骨架、伸指高亮与捏合连线。

## 实现

- **手势识别**：MediaPipe Tasks Vision `HandLandmarker`（VIDEO 模式、单只手、GPU 优先、失败自动回退 CPU），运行在 Web Worker 中，主线程不阻塞。
- **分类与防抖**：`src/gesture.js` 按手指各关节弦长比与夹角判定每根手指伸展，结合拇指抬升与拇指-食指捏合判定识别 7 种手势，并输出手掌旋转 `roll` 与倾斜 `tilt`；时序稳定器对「四指 + 拇指 + 捏合」六维特征做滑动窗口多数投票与连续帧确认，短暂丢手有容错；手掌坐标与姿态经 One Euro 滤波平滑。
- **渲染**：three.js r160（`EffectComposer` → `UnrealBloomPass` → `OutputPass`），`InstancedMesh` 绘制 900 把带剑格剑柄的飞剑与双端渐隐拖尾；自绘极光星云背景贴图叠加轻量动态辉光 Shader、星点与浮尘；剑体重心由二级弹簧驱动，随行剑沿指针轨迹缓冲盘旋；模式切换带冲量、扩散光环与辉光脉冲。
- **界面**：无框架原生 ES 模块 + CSS，7 项手势图例、状态/FPS、摄像头骨架叠加、加载与错误重试遮罩。

## 目录结构

```
index.html              入口页面
styles.css              界面样式
src/main.js             启动流程、手势→模式映射、指针/姿态平滑、状态与调试钩子
src/gesture.js          手势分类、时序稳定器、One Euro 滤波器
src/tracker.js          摄像头采集、Worker 调度、骨架与捏合叠加绘制、错误文案
src/handWorker.js       MediaPipe HandLandmarker Worker（经典 Worker）
src/scene.js            three.js 场景、900 把飞剑、极光背景、7 种模式与跟随剑龙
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
