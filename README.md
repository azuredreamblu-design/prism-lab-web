# Prism Lab · 折光实验室

非官方角色研究。直接在 Chrome 或 Edge 打开 `index.html` 即可离线运行。默认场景为月夜天线阵，右上角 CN / EN 切换语言。

- `work/webapp/`：交互源码、网页使用的角色 GLB（含贴图和动作）、姿势库及其授权说明。
- `work/`：网页构建脚本及两套室内／城市环境图与环境光数据。
- `assets/`：原始 EXR 环境图、独立的杀手假日 GLB。
- `blender/`：可编辑底模与动作工程，贴图已打包；同目录保留一套独立贴图。原地 60 FPS 版本为 `Nornium_in_place_60fps.blend`。

## 重新构建

从仓库根目录运行 `npm ci --prefix work/webapp`，然后运行 `node work/build-exr-hd.mjs`。生成的独立网页位于 `work/cast-next.html`。

## 素材说明

游戏模型、贴图等第三方资产的版权归原权利人。本仓库未为这些素材提供再分发许可；取得许可前，请勿公开仓库、发布网页或转发资产。内置姿势参考的署名和授权范围见 [gallery-LICENSE.txt](work/webapp/gallery-LICENSE.txt)。环境图为 Poly Haven 的 [Studio Small 03](https://polyhaven.com/a/studio_small_03) 和 [Modern Buildings Night](https://polyhaven.com/a/modern_buildings_night)。

## Credits · 鸣谢

- **原作、角色设计、游戏模型和贴图**：[《失乐星图 Nornium》](https://store.steampowered.com/app/2877160/)，开发和发行：**Flaring Cloister**。折光实验室是非官方项目，与游戏开发商无隶属关系。
- **姿势参考图库**：[anhao/ai-pose-gallery-zh](https://github.com/anhao/ai-pose-gallery-zh)，感谢 Anhao 的整理与翻译，以及[原始图库](https://ai-pose-gallery.pages.dev/)作者ギア。
- **社区项目参考**：[XUNDEI/Nornium-ServerDev](https://github.com/XUNDEI/Nornium-ServerDev)。此处仅引用和致谢，不包含其服务端代码、游戏客户端或启动脚本，运行网页也不依赖该项目。
