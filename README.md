# 🎄 Merry Christmas · 3D 圣诞贺卡

**一张会动的 3D 圣诞贺卡：流星汇成发光的圣诞树，打开礼物、堆雪人、叫醒小狐狸。改个名字，就能送给你想送的人。**

[![在线体验](https://img.shields.io/badge/%E5%9C%A8%E7%BA%BF%E4%BD%93%E9%AA%8C-Live%20Demo-c0392b?style=for-the-badge)](https://changxvdu-source.github.io/christmas-tree/)
[![GitHub stars](https://img.shields.io/github/stars/changxvdu-source/christmas-tree?style=for-the-badge&color=f1d29a)](https://github.com/changxvdu-source/christmas-tree/stargazers)
[![License: MIT](https://img.shields.io/badge/License-MIT-2e7d32?style=for-the-badge)](LICENSE)

👉 **在线体验：<https://changxvdu-source.github.io/christmas-tree/>**（首次加载约 16MB，请稍等片刻）

<!-- 演示动图：录好后放到 assets/demo.gif，再删掉这一行的注释符号即可显示
![demo](assets/demo.gif)
-->

一张用 WebGL（three.js）做的交互式 3D 圣诞贺卡：深蓝夜空下诗句缓缓浮现，流星汇聚成一棵发光的圣诞树，立在远山前的厚雪地上。

- 🎁 打开礼物，展开一片红玫瑰花田
- ⛄ 滚雪球，堆一个可以装扮的雪人
- 🦊 叫醒熟睡的小狐狸，它会叼来一个苹果
- 🌠 欣赏流星雨，配有铃声与音乐

> 如果这张贺卡让你会心一笑，欢迎点个 ⭐ Star，让更多人看到它，也是对作者最大的鼓励。

## 🎁 送给某人

在链接后面加上 `?to=名字&msg=祝福语`，开场就会显示 “To 名字” 和你写的祝福：

```
https://changxvdu-source.github.io/christmas-tree/?to=小美&msg=愿你被这个冬天温柔以待
```

- `to`：收件人的名字（最多 20 个字）
- `msg`：替换标题下方的祝福语（最多 40 个字）

复制链接发给朋友就好，不需要装任何东西。

## 快速体验

- **在线体验**：<https://changxvdu-source.github.io/christmas-tree/>
- **直接打开**：双击 `圣诞树.html`（所有资源已内联的单文件版本），用浏览器即可观看。
- **本地服务器**：
  ```bash
  python -m http.server 5178
  ```
  然后访问 <http://127.0.0.1:5178/>。

## 开发

```bash
npm install
npm run build   # 打包到 dist/app.js
npm run watch   # 监听源码变化自动打包
```

源码在 `src/`：

| 文件 | 内容 |
| --- | --- |
| `main.js` | 渲染器、场景、交互与流程编排 |
| `tree.js` | 圣诞树与装饰 |
| `sky.js` | 夜空、月亮、星星与流星 |
| `terrain.js` | 雪地与远山 |
| `roses.js` | 玫瑰花田 |
| `snowman.js` | 雪球与雪人 |
| `fox.js` | 小狐狸 |
| `effects.js` | 落雪、冲击波等特效 |
| `env.js` | HDR 环境光 |
| `audio.js` | 音效与音乐 |
| `glsl.js` | 共享着色器片段 |

## English

**An interactive 3D Christmas card built with three.js.** Meteors gather into a glowing Christmas tree on a snowy night. Open the gift to reveal a field of red roses, roll snowballs into a snowman you can dress up, and wake a sleeping fox who brings you an apple.

- **Live demo:** <https://changxvdu-source.github.io/christmas-tree/>
- **Send it to someone:** add `?to=Name&msg=Your%20wishes` to the link.
- **Run locally:** open `圣诞树.html` (single-file build) in a browser, or `python -m http.server` in the repo root.

If it made you smile, a ⭐ star helps other people find it.

## 素材与致谢

- [three.js](https://threejs.org/)（MIT）
- HDRI 与雪地/岩石纹理：[Poly Haven](https://polyhaven.com/)（CC0）
- 字体 Great Vibes：SIL Open Font License 1.1（见 `assets/GreatVibes-OFL.txt`）
- 开场诗句引自 Gerard Manley Hopkins、Alfred, Lord Tennyson、Sara Teasdale（公有领域）

## 许可证

代码以 [MIT](LICENSE) 许可证开源；第三方素材遵循各自的许可证。
