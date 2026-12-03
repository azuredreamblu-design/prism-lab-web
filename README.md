**English** · [简体中文](./README.zh-CN.md)

# Prism Lab

[Open the character viewer →](https://azuredreamblu-design.github.io/prism-lab-web/)

Prism Lab is a fan-made 3D viewer for characters from *Nornium*. Rotate the camera, try poses with one or two characters, and compare how the same materials look under different lights. The viewer starts in the Moonlit Antenna Array; select **EN** or **CN** in its top-right corner to change the interface language.

**Use it offline:** Open [offline.html](./offline.html) on GitHub, choose **Download raw file**, then open the downloaded file in Chrome or Edge. The characters and scenes are included; Blender is not required.

## Project files

| Location | Contents |
| --- | --- |
| [`work/webapp/`](./work/webapp/) | Viewer source, rigged GLB models with textures and animations, and the pose library. |
| [`work/`](./work/) | Build scripts, panoramic backgrounds and lighting data. The two photographic environments load only when selected. |
| [`assets/`](./assets/) | Original EXR environment maps and a standalone Killer Holiday GLB. |
| [`blender/`](./blender/) | Editable Blender models and animation projects with packed textures. For the in-place 60 fps animation, use [Nornium_in_place_60fps.blend](./blender/Nornium_in_place_60fps.blend). |

## Rebuild

From the repository root, run:

```sh
npm ci --prefix work/webapp
node work/build-exr-hd.mjs
node work/build-exr-hd.mjs --pages
```

The first build writes the standalone viewer to `work/cast-next.html`; copy it to `offline.html` when updating the downloadable version. The `--pages` build generates the web entry point and losslessly compressed assets.

## Credits

- **Game, characters, models and textures:** [*Nornium*](https://store.steampowered.com/app/2877160/), developed and published by **Flaring Cloister**.
- **Pose references:** [anhao/ai-pose-gallery-zh](https://github.com/anhao/ai-pose-gallery-zh). Thanks to ギア for the [original gallery](https://ai-pose-gallery.pages.dev/) and to Anhao for organizing and translating it. See the [gallery license and scope](./work/webapp/gallery-LICENSE.txt).
- **Community reference:** [XUNDEI/Nornium-ServerDev](https://github.com/XUNDEI/Nornium-ServerDev). The viewer does not require or include its server, game client or launch scripts.
- **Environment maps:** [Studio Small 03](https://polyhaven.com/a/studio_small_03) and [Modern Buildings Night](https://polyhaven.com/a/modern_buildings_night) from Poly Haven.

## Unofficial project and rights

Prism Lab is not affiliated with, sponsored by or endorsed by Flaring Cloister. Game names, character designs, models, textures and other third-party assets belong to their respective rights holders. Public access to this viewer does not grant permission for commercial use or redistribution. The source gallery restricts its pose images to noncommercial use.

For a credit correction or removal request, [contact the maintainer](https://github.com/azuredreamblu-design/prism-lab-web/issues/new) with the work’s name and the relevant page or file. Please do not post identity documents or personal contact details in a public issue.
