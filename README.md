# VELORA · 曜境 — 3D 智能汽车体验平台

「光落成境，车如其人。」 基于 Three.js 实时渲染与原生 TypeScript 构建的 3D 汽车在线选配与沉浸式数字展厅，包含三套主题展厅、六步线性定制向导、3D 设计热点双向联动、分享海报与预约试驾闭环。

## 快速开始

```bash
npm install

# 开发服务器（默认 http://127.0.0.1:5173）
npm run dev

# 类型检查 + 生产构建（输出至 dist/，使用相对路径 base: './' 可直接部署到子路径）
npm run build

# 本地预览生产构建（默认 http://127.0.0.1:4173）
npm run preview
```

### 端到端验收测试

测试通过 `puppeteer-core` 驱动本机 Chrome 的真实 WebGL 渲染，覆盖机位、导览、展厅场景切换、漫游节点、车门开合、六步选配报价、撤销/重做、热点改色、轮毂/冬季胎互斥冲突双方案、空气悬架车姿、方案保存与重命名、分享链接跨页面恢复、海报二维码合成、预约校验与出票/取消、画质分档手锁，以及移动端 390×844 底部抽屉拖拽手势。

```bash
npm run build
npm run test:e2e

# 可选：指定 Chrome 路径 / 复用已运行服务 / 输出验收截图到 tests/artifacts（已 gitignore）
CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm run test:e2e
E2E_URL="http://127.0.0.1:4173/" npm run test:e2e
E2E_SHOTS=1 npm run test:e2e
```

## 核心体验

- **三套展厅场景**：S1 暗钛光环圆厅（首发灯光）、S2 穹顶日光工坊、S3 海岸暮色露台；雾包络掩护下 1.6s 平滑切换，地面实时倒影（Reflector）与定制 PMREM 柔光箱环境反射。
- **可近看的车辆细节**：多层清漆车漆与改色掠光微动画、透射玻璃、定制锻造轮毂（20" 星芒 / 21" 涡轮 / 22" 五瓣 Y）与四活塞卡钳、可开合蝴蝶车门（进入座舱自动降窗与穿窗镜头）、EV 数字仪表与实时联动中控 OLED、Nappa 皮面与木纹/碳纤维饰板、激光雷达与碳纤维包围套件、氛围灯与迎宾光毯、空气悬架车身举升/低趴。
- **六步选配与 3D 热点**：版本 → 车漆 → 轮毂 → 内饰 → 套件 → 确认，支持任意跳步、键盘快捷键、撤销/重做（最多 20 步）；热点支持快捷改色、选轮、切内饰与套件开关，并与面板选中态双向同步。
- **业务闭环**：价格与金融方案实时试算；轮毂 × 冬季胎、碳纤维套件 × 后驱底盘互斥检测与双方案冲突解决；保存方案至本地（最多 6 套，支持重命名、勾选对比差异高亮）；URL `?cfg=` 配置编码分享与 1080×1600 真实二维码海报合成；试驾预约表单校验、出票、记录查询与取消。
- **品质与兼容**：自适应画质分档（FPS 监测自动降级）+ 用户手动锁定；桌面 / 笔记本 / 移动端 390×844 底部抽屉（peek / half / full 三档手势）双套 HUD；WebGL 不可用或上下文丢失时自动平滑切换 2D 展示模式，选配与预约功能照常可用。

## 技术栈

- Vite 6 + TypeScript（strict）+ 原生 DOM 模板与事件委托
- Three.js 0.170（GLTFLoader + MeshoptDecoder、MeshPhysicalMaterial、PMREMGenerator、EffectComposer + UnrealBloomPass、Reflector）
- qrcode-generator（离线真实二维码）
- Puppeteer Core（自动化端到端验收）

## 模型与素材许可

- 基础车模 **CarConcept**：© 2024 Darmstadt Graphics Group GmbH（原模型基于 Unity Fan CC0），依据 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 许可使用，完整许可与修改说明见 [`public/models/LICENSE-CarConcept.txt`](public/models/LICENSE-CarConcept.txt)。本项目对其进行了几何/贴图压缩、材质清洗与重制、徽标与车牌/屏幕替换，并新增了定制轮毂、外观套件与座舱交互部件。
- 其余车辆徽标、UI 图形、程序化贴图与三套展厅概念缩略图为项目原创或 VELORA 设计提案视觉资产。
