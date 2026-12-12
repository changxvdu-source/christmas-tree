# 🎄 Merry Christmas · 3D 圣诞贺卡

一张用 WebGL（three.js）做的交互式 3D 圣诞贺卡：深蓝夜空下诗句缓缓浮现，流星汇聚成一棵发光的圣诞树，立在远山前的厚雪地上。

- 🎁 打开礼物，展开一片红玫瑰花田
- ⛄ 滚雪球，堆一个可以装扮的雪人
- 🦊 叫醒熟睡的小狐狸，它会叼来一个苹果
- 🌠 欣赏流星雨，配有铃声与音乐

## 快速体验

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

## 素材与致谢

- [three.js](https://threejs.org/)（MIT）
- HDRI 与雪地/岩石纹理：[Poly Haven](https://polyhaven.com/)（CC0）
- 字体 Great Vibes：SIL Open Font License 1.1（见 `assets/GreatVibes-OFL.txt`）
- 开场诗句引自 Gerard Manley Hopkins、Alfred, Lord Tennyson、Sara Teasdale（公有领域）

## 许可证

代码以 [MIT](LICENSE) 许可证开源；第三方素材遵循各自的许可证。
