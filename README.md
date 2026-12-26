# 映页 · Yingye

用 HTML、CSS、SVG 或 JSON 设计幻灯片，在浏览器里预览和修改，再导出可在 PowerPoint 里继续编辑的 PPTX。

映页可以打包成一个离线 HTML 文件。你可以自己写设计代码，也可以把「AI 设计」里的提示词交给外部模型，再把结果粘贴回来。编辑器在本地完成排版、检查和导出，无需配置模型密钥。

[快速开始](#快速开始) · [单击对象显现](docs/guide.md#单击对象显现) · [统计表生成汇报](#统计表生成汇报) · [交互网页](#交互网页) · [15 份演示成稿](#演示作品) · [使用手册](docs/guide.md) · [浏览器 API](docs/guide.md#浏览器接口)

![九份主稿封面，依次为午夜特快、字有万象、第九次日出、一叶归舟、破风、扑通、为什么日落是红色的、iPhone 18 概念发布会和字，还是图](docs/showcase.jpg)

## 快速开始

只想看演示，可以直接下载[成稿](#演示作品)。如果要运行编辑器，请先安装 Git 和 Node.js 22（含 npm），然后执行以下命令。

~~~sh
git clone https://github.com/466774321-code/yingye.git
cd yingye
npm ci
npm run build
~~~

也可以[下载项目 ZIP](https://github.com/466774321-code/yingye/archive/refs/heads/main.zip)，解压后在包含 `package.json` 的目录中执行最后两条命令。

用桌面版 Chrome 或 Edge 打开根目录生成的 **映页.html**。构建完成后，可以把这个文件单独复制到其他电脑上使用。

- **试单击交互**　打开「文件 → 单击对象显现」，按 F5 后点左侧圆点。也可运行 `npm run demo:triggers` 导出普通 PPTX。此能力正在做桌面版兼容性验证，详见[使用与限制](docs/guide.md#单击对象显现)。
- **录制操作**　从「文件 → 导出动效预览 WebM」录制对象点击，按页调整动作时刻与字幕，添加本地旁白。可用 `film` [逐帧导出 MP4](docs/guide.md#录制点击与字幕)。
- **试放映**　打开内置的「矢量与动效」，按 F5 查看平滑切换，按 Esc 返回编辑器。
- **改现有演示**　在「文件 → 打开 JSON 或 PPTX」中选择一份[案例](examples/)。建议另存为工程 JSON，保留后续修改所需的图层和资源。
- **烘焙三维光照**　点击插入工具栏的「… → 导入并烘焙 GLB」，左右同步转动模型比较效果。也可以插入耳机模型示例，在右侧选择「自动烘焙光照」。烘焙和导出都在本机完成，PPTX 中保留可旋转的原生模型。见[烘焙、恢复与 AI 调用](docs/guide.md#自动烘焙光照)。
- **修复文字排版**　在「检查 → 预览文字修复」中对照调整前后的文字框。可按页采用并整体撤销。在「文字排版设置」里可选整稿、页边距、避让间隔和移动上限。[AI 和命令行也能生成建议](docs/guide.md#预览文字修复)。
- **写一页设计**　点击「AI 设计」，把下面的代码粘贴进去，选择「追加页面」，再点击「导出 PPTX」。

~~~html
<article data-title="潮汐" data-notes="从月亮的引力讲起。"
         style="background:#0a1832;color:white;padding:96px">
  <div data-id="moon" style="position:absolute;right:130px;top:120px;
       width:460px;height:460px;border-radius:50%;
       background:linear-gradient(145deg,#fff4c4,#fa9060 55%,#972e65)"></div>
  <p style="font:22px Arial;letter-spacing:6px;color:#97c7ff">OCEAN STUDIES</p>
  <h1 data-id="title" data-enter="fade" data-duration="700"
      style="font-size:118px;margin-top:128px">潮汐</h1>
  <p style="font-size:34px;margin-top:20px">月亮怎样牵动海洋？</p>
</article>
~~~

每个 `<article>` 对应一张 1280 × 720 的幻灯片。在导出的 PPTX 中可以分别选中渐变圆和标题，标题带有 700 毫秒的淡入动画。

## 可复用的设计

用一套组件排十页卡片，在「设计」面板单独改某张卡的文字、颜色或字号。之后统一修改品牌色，已单独指定的字段继续保留。共享母版也能只改一页。AI 可用 `Yingye.inspectDesign` 查询每个属性来自哪一层，用 `Yingye.updateDesign` 一次更新整稿。见[组件与母版](docs/guide.md#组件与母版)。

改长标题或刷新数据后，后面的内容可自动让出空间。选中组合后打开「设计 → 组合排版」，选择横向或纵向，设置间距和对齐。支持[嵌套组合与 JSON 排版规则](docs/guide.md#组合自动排版)。用 HTML 写稿时，给单行或单列 Flex 容器加 [`data-flow`](docs/guide.md#保留-flex-排版)，转为自由画布后也能继续重排。

## 用同一份数据更新整稿

「文件 → 数据绑定与刷新」可以把本地 CSV、TSV、XLSX 或粘贴的表格关联到现有文字、图表和表格。按行键保持对应关系，核对变更后整批应用。已有绑定的工程也可以用 `npm run refresh -- 原稿.json 新数据.xlsx 更新.json --pptx` 生成新稿并校验工作簿。见[数据绑定与刷新](docs/guide.md#数据绑定与刷新)。

## 统计表生成汇报

打开「文件 → 导入统计表 · 生成汇报」，点击「国家统计局示例」就能预览[居民收支汇报](examples/Statistics.pptx)。也可以打开本地 XLSX、CSV、TSV 和已保存的网页，或直接从浏览器和电子表格粘贴。数据只在当前浏览器内处理。

- 自动识别指标方向和年、季、月，支持倒序时间、千分位、百分数及缺失值。不同单位分图，长表分页，保留来源和备注。
- 能识别[统计局居民收支表](https://www.stats.gov.cn/sj/zxfb/202601/t20260119_1962321.html)中的分组标题。如果表头注明括号内为实际增速，就会把名义增速和实际增速拆为两个系列。
- 可把一个图表插入当前页，也可追加整组图表和明细表。PowerPoint 中可选择图表并「编辑数据」，修改内嵌工作簿。
- 命令行示例为 `npm run export -- data.xlsx .build/report.pptx --stats --sheet=年度数据`。详见[表格格式和限制](docs/guide.md#统计表生成汇报)。

## 动画的相对时间

让两个动画同时开始，第三个效果可以选择跟随较短的那个结束。用 `Yingye.motionGraph` 查看每次单击的并行分组、关键时刻和 Morph 对象匹配。见[按指定动画开始或结束](docs/guide.md#按指定动画开始或结束)。

## 用按钮切换内容

在「动效 → 交互分页」选按钮和内容，预览各状态及新增页数。确认后用普通幻灯片跳转实现方案切换和重置。入口 ID、讲稿、已有链接和绑定会保留，支持整批撤销。见[交互分页与重置](docs/guide.md#交互分页与重置)。

## 交互网页

在「更多插入工具 → 交互网页」里选择「本地代码」或「在线网址」。本地网页可直接选 **文件夹、ZIP 或单个 HTML**，也可分别编写 HTML、CSS 和 JavaScript。映页会沿入口文件查找本地样式表、脚本、图片、字体和音视频，打包进文稿。使用相对路径的 [ES 模块](docs/guide.md#导入带素材的本地网页)也可直接导入，导入时不会执行脚本。多个入口可以切换。在线网页填写网站提供的 HTTPS 嵌入地址。确认来源后点击「运行预览」。放映时分别点击「启动交互」或「载入网页」。每个网页在独立的沙盒中运行。

| 想做什么 | 选哪种导出 |
| --- | --- |
| 第一次在 Windows 电脑上交互放映 | 下载文稿和启动器。ZIP 内只有 `slides.pptx` 和 `Start-Windows.cmd`，需要允许内容加载项的桌面版 PowerPoint。可[检查启动环境](docs/guide.md#启动诊断) |
| 播放器已配置并运行 | 只下载交互 PPTX。文稿中保存每个网页的代码或网址 |
| 用浏览器放映 | 交互 HTML。本地代码可离线运行，在线网址仍需联网 |
| 只展示画面 | 普通 PPTX、静态阅览版或 PDF。网页区域显示封面 |

运行 `npm run demo:multi-web` 生成两页、三个网页的实验。进入 `dist/MultiWeb/Minimal/`，双击 `Start-Windows.cmd`。首次配置需联网并确认开发证书和测试加载项。保留窗口，放映时分别点「启动交互」。同页和跨页的网页都共用本机 3000 端口，每个控件有独立状态。运行 `npm run demo:pendulum` 生成单页版，或用 `npm run demo:online` 演示在线 PhET 实验与本地计算器。详见[使用说明](docs/guide.md#交互网页与-powerpoint-加载项)。

## 演示作品

[examples/](examples/) 收录 15 份最终 PPTX，共 171 页，每页都有演讲者备注。点击作品名进入文件页，下载原文件后放映。可以先试《第七束光》的三维模型和单击动画，再看《午夜特快》的运动路径和《字有万象》的可编辑文字。

| 成稿 | 页数 | 可以试什么 |
| --- | ---: | --- |
| [第七束光](examples/SeventhLight.pptx) | 16 | 在桌面版 PowerPoint 编辑第 3 页，旋转潮汐号，选正面恢复开场角度。放映第 6、7 页时分别点「追踪星光」「标出远侧」。从第 10 页翻到第 11 页，观察同一组六次信号的时间间隔。全稿无内嵌视频 |
| [午夜特快](examples/Midnight.pptx) | 11 | 从头放映。第 3 页的远山、楼群和护栏以不同速度移动。全稿使用 88 条运动路径 |
| [字有万象](examples/Type.pptx) | 14 | 第 3 页试改霓虹标题，第 6 页拆看沿曲线排列的文字 |
| [潮声之外](examples/Coast.pptx) | 5 | 第 2 页点图跳转。用映页打开原稿，在第 3 页把标题改成两行，分隔线和说明跟着下移。7 个图片对象共用一张程序绘制的海景 |
| [国际主义设计](examples/Swiss.pptx) | 16 | 第 10 至 13 页看一张音乐会海报如何按四栏网格重排，第 15 页点击曲目或时间回看两种版式 |
| [南京大学计算机学院学术汇报示例](examples/NJU-CS.pptx) | 16 | 非官方模板，在 PowerPoint 中新建幻灯片可选 20 种版式。第 7 页可编辑公式，第 10、12 页可替换合成实验数据 |
| [全国居民人均收支](examples/Statistics.pptx) | 3 | 用国家统计局公开数据生成的示例，含两张原生折线图、两份内嵌工作簿、明细表和逐年来源链接 |
| [第九次日出](examples/Dawn.pptx) | 10 | 第 2 页旋转飞船模型，听第 5、9 页的两次呼号 |
| [一叶归舟](examples/Scroll.pptx) | 10 | 从第 10 页点选景别，沿水墨长卷游览八景 |
| [破风](examples/Split.pptx) | 11 | 第 3 至 5 页观察同一辆自行车在不同角度的结构 |
| [扑通！](examples/Plop.pptx) | 10 | 在第 3 页选择口味，进入不同产品分支 |
| [为什么日落是红色的？](examples/Sunset.pptx) | 16 | 第 8 至 10 页切换空气量，第 12 页回答火星日落问题 |
| [字，还是图？](examples/Research.pptx) | 18 | 第 7 页打开散点图的内嵌工作簿，第 14 页查看艺术字渲染实验 |
| [iPhone 18 概念发布会](examples/iPhone18.pptx) | 12 | 第 4 页旋转模型，第 9 页点击播放海面短片。外观与功能均为非官方概念设计 |
| [扑通 · 罐身展开图](examples/Plop-Labels.pptx) | 3 | 在编辑视图中取消组合，修改包装插画和配色 |

## 工作原理

1. **排版**　[网页解析器](src/web.js)把受支持的 HTML 和 CSS 放入隔离的页面区域，读取浏览器算出的尺寸、位置与样式。SVG 路径和 JSON 图层也进入同一套[场景图](src/scene.js)。
2. **预览与检查**　[Canvas 渲染器](src/canvas.js)绘制页面，[时间轴](src/timeline.js)计算动画与媒体进度。[检查接口](src/qa.js)能定位越界、文字重叠和对比度问题，也能将实际放映截图与预览逐区域比较。
3. **写入 PowerPoint**　[导出引擎](src/native.js)先用 PptxGenJS 建立文档，再写入 Office Open XML 对象、[动画与转场](src/motion.js)、图表工作簿和媒体。文本、路径、表格、图表等可以分别编辑。

默认的「智能平衡」按对象选择导出方式。例如带背景模糊的装饰层可以局部转图，独立标题仍是文本框。选「编辑优先」会简化部分效果，选「视觉优先」可能将更多对象转图。转图后的像素不能逐个编辑。

## 命令行与测试

命令行和测试需要 Chrome 或 Chromium。可用环境变量 `CHROME` 指向浏览器可执行文件。构建后，把上面的 HTML 存为 `slide.html`，即可从命令行导出。

~~~sh
npm run plan -- slide.html --target=pptx --out=.build/plan.json
npm run export -- slide.html .build/tide.pptx --pdf --viewer
npm run plan -- slide.html --verify=.build/tide.pptx --out=.build/check.json
npm run demo:triggers
npm run bake -- assets/AirPods-Max.glb .build/headphones.glb --lighting=studio --size=2048 --project
npm run export -- ./site .build/demo.pptx --web --live --office --interactive
npm test
npm run release
~~~

- 「检查 → 按交付格式检查」与 `plan` 共享[交付规则](docs/guide.md#按对象约定交付能力)，列出每个对象能否编辑、点击或运行。每项要求可用 `targets` 限定格式，例如只要求 PPTX 里的标题能整段编辑，同时导出 PDF 讲义。传入 `--verify` 可回读成稿核对实际结构。
- `export` 同时生成总览 PNG 和检查报告。可用已保存的工程 JSON。全部请求的格式生成成功后才替换旧文件。
- `bake` 把静态 GLB 的光照写入新 GLB。加 `--project` 同时生成可恢复原材质的工程 JSON，接着用 `npm run export -- .build/headphones.json .build/headphones.pptx` 导出。浏览器中可直接调用 `Yingye.bakeModel(file, options)`。
- `demo:triggers` 生成同一份两页点击样例的 PPTX、交互 HTML 和工程 JSON。可以离线打开 HTML 直接试用，PPTX 仍需在目标 PowerPoint 上实测。
- `npm run proof -- source.json .build/check --refine-layout` 在本机渲染器中复测文字框修正。也可以在编辑器中[导出指定页的反馈包](docs/guide.md#ai-设计与修改)，让 AI 提议修改，逐页对照后再应用。
- `npm run check:examples` 对 README 列出的展示稿逐份执行[两轮往返检查](docs/guide.md#检查导出与二次回读)，写入 `.build/quality/examples.json`。不改动成稿。
- `npm run benchmark` 用 10、50、150 页混合样本各测 5 次，包括实际成稿核对、取消和重试。加 `-- --feedback` 可测单页 AI 反馈包和整稿诊断。见[验证范围和性能记录](docs/engine-status.md)。
- `test` 构建离线版并运行浏览器回归测试。媒体测试需要浏览器支持 H.264。
- `release` 在 `.build/release/` 生成独立编辑器 `Yingye.html` 和包含源码、文档及成稿的 `Yingye-source.zip`。

更多用法见[工程格式](docs/guide.md#工程与导出)、[浏览器接口](docs/guide.md#浏览器接口)和[视频导出与文件校验](docs/guide.md#源码构建与验收)。

## 兼容性与素材

- 普通 `article` 排版只解析受支持的 HTML 和 CSS，忽略脚本和远程资源。交互网页需用 `webview` 图层，预览和放映时只运行自己信任的代码。导入第三方 PPTX 时，复杂母版、字体、艺术字、三维模型和动效可能发生变化。正式演示前请在目标播放器中检查。
- 展示文稿的画面、三维模型和声音由项目自行生成。《第七束光》的首尾画面使用生成式概念图，探测器为自建 GLB，黑洞和光波画面由程序绘制。思想实验的假设、数值计算和出处见各页备注。《为什么日落是红色的》的资料来源见第 15 页。编辑器另带两套早期示例，它们使用的 Unsplash 和 Apple Newsroom 照片来源记录在 [build.cjs](build.cjs) 中。
- 依赖版本见 [package-lock.json](package-lock.json)。离线文件内附主要依赖的许可文本。分发自有演示前，请核对其中图片、字体和媒体的使用授权。

## 许可证

项目使用 [MIT 许可证](LICENSE)。第三方依赖及素材保留各自的许可条款。
