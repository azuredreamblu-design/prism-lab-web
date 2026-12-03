[English](./README.md) · **简体中文**

# 折光实验室

[打开角色展示器 →](https://azuredreamblu-design.github.io/prism-lab-web/)

折光实验室是玩家为《失乐星图 Nornium》制作的 3D 角色展示器。你可以自由旋转视角，为单人或双人角色摆姿势，也可以保持姿势不变，比较不同灯光下的材质效果。试玩页从「月夜天线阵」开始，右上角的 **CN / EN** 可以切换界面语言。

**离线使用：** 在 GitHub 打开 [offline.html](./offline.html)，点击 **Download raw file（下载原始文件）**，再用 Chrome 或 Edge 打开下载的文件。角色和场景已包含在内，无需安装 Blender。

## 项目文件

| 位置 | 内容 |
| --- | --- |
| [`work/webapp/`](./work/webapp/) | 网页源码、带骨骼和贴图的 GLB 角色模型、动画和姿势库。 |
| [`work/`](./work/) | 构建脚本、全景背景和光照数据。两个实景环境在选中时才加载。 |
| [`assets/`](./assets/) | 原始 EXR 环境图和独立的「杀手假日」GLB。 |
| [`blender/`](./blender/) | 可编辑的 Blender 模型与动画工程，贴图已打包。原地 60 帧动画请打开 [Nornium_in_place_60fps.blend](./blender/Nornium_in_place_60fps.blend)。 |

## 重新构建

在仓库根目录运行：

```sh
npm ci --prefix work/webapp
node work/build-exr-hd.mjs
node work/build-exr-hd.mjs --pages
```

第一次构建将独立网页写入 `work/cast-next.html`；要更新离线下载版，将它复制为 `offline.html`。`--pages` 构建会生成联网首页和无损压缩资源。

## 鸣谢

- **游戏原作、角色、模型与贴图：** [《失乐星图 Nornium》](https://store.steampowered.com/app/2877160/)，开发与发行：**Flaring Cloister**。
- **姿势参考：** [anhao/ai-pose-gallery-zh](https://github.com/anhao/ai-pose-gallery-zh)。感谢ギア创作[原始图库](https://ai-pose-gallery.pages.dev/)，以及 Anhao 的整理与翻译。详见[图库授权与适用范围](./work/webapp/gallery-LICENSE.txt)。
- **社区项目参考：** [XUNDEI/Nornium-ServerDev](https://github.com/XUNDEI/Nornium-ServerDev)。展示器不依赖、也不包含该项目的服务端、游戏客户端或启动脚本。
- **环境图：** Poly Haven 的 [Studio Small 03](https://polyhaven.com/a/studio_small_03) 和 [Modern Buildings Night](https://polyhaven.com/a/modern_buildings_night)。

## 非官方声明与权利说明

折光实验室与 Flaring Cloister 无隶属关系，未经其赞助或背书。游戏名称、角色设计、模型、贴图及其他第三方素材的权利归各自权利人所有。公开展示或下载不代表获得商业使用或再分发许可；姿势参考图适用来源图库注明的非商用限制。

如需更正署名或请求移除素材，请[联系维护者](https://github.com/azuredreamblu-design/prism-lab-web/issues/new)，说明作品名称及对应页面或文件。请勿在公开反馈中提交身份证明或个人联系方式。
