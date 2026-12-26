# 映页使用手册

[返回项目首页](../README.md) · [演示成稿](../examples/) · [AI 设计](#ai-设计与修改) · [浏览器 API](#浏览器接口)

按[快速开始](../README.md#快速开始)构建，用桌面版 Chrome 或 Edge 打开根目录的「映页.html」。无需账户、服务器或安装插件。编辑器按 1280 × 720、16∶9 设计，导出宽屏 PowerPoint。工程内容保留在当前页面内，关闭标签页前用「文件 → 保存工程 JSON」保存。

## 第一次使用

1. 从「文件 → 新建演示」开始，或先打开「矢量与动效」体验路径、转场和原生图表。「山野取景指南」与「AirPods Max 初代发布会」沿用原项目示例。
2. 点工具栏插入对象，拖动位置或控制点调整尺寸，双击文字修改。右侧「图层」可选择组合内对象、调整前后顺序、隐藏或锁定。先选中两个同级顶层对象再添加连接线，移动端点后会重新计算连线。
3. 用「动效」指定对象入场和页面切换。相邻页给同一对象填相同且页内唯一的平滑切换名称，在后一页选择平滑切换。「放映」可预览顺序。不同播放器的曲线和时长可能有差异。
4. 在「检查」查看溢出、文字重叠、抽样对比度和各对象的导出方式。警告供人工复核，透明图层、刻意出血、纹理背景都可能影响判断。
5. 选择导出模式，点击「导出 PPTX」。继续改稿首选保存的工程 JSON。PPTX 回读支持常见形状、文字、首个母版、图片、媒体、图表、表格和部分公式及模型，复杂排版、多个母版、动画和第三方扩展不能保证无损往返。打开导入件后请另存副本。

| 操作 | 键盘 |
|---|---|
| 保存、撤销、重做 | Ctrl S、Ctrl Z、Ctrl Shift Z |
| 复制对象或页面、全选 | Ctrl D、Ctrl A |
| 组合、拆组 | Ctrl G、Ctrl Shift G |
| 移动 1 或 10 像素 | 方向键、Shift 加方向键 |
| 从头或从本页放映 | F5、Shift F5 |
| 播放或暂停音视频 | 点击媒体画面或按 M，切页自动停止 |
| 退出放映 | Esc |

macOS 编辑快捷键可用 Command 代替 Ctrl。输入框内按键优先用于编辑文字。

## 用作品试功能

[案例目录](../examples/) 只保留最终 PPTX。用 PowerPoint 打开放映，或用映页的「文件 → 打开 JSON 或 PPTX」导入后试改。建议另存工程，保留下载的原稿。

### 按指定动画开始或结束

在「动效」选中一个对象，填写动效名称。给后一个对象选择「同时开始」或「结束之后」，再从「时间参照」里选择要跟随的效果。未命名的参照项会自动分配名称。没有指定参照时沿用原规则，`with` 跟随紧邻上一项的起点，`after` 等本步此前全部动画结束。

~~~html
<article>
  <p data-id="lead" data-enter="move" data-dx="300" data-duration="1200"
     data-trigger="with" data-motion-key="travel">长动画</p>
  <p data-id="short" data-enter="fade" data-duration="240"
     data-trigger="with" data-relative-to="travel" data-motion-key="blink">短动画</p>
  <p data-id="next" data-enter="rise" data-duration="400"
     data-trigger="after" data-relative-to="blink" data-delay="60">300 毫秒时出现</p>
</article>
~~~

- JSON 的每个 `animation` 或 `animations` 条目可用 `key` 命名，`relativeTo` 引用同一步中排序更早的效果。每个 `click` 开始一个新步骤。不能跨步骤、循环、同名或向前引用尚未排到的效果。组件内的名称按实例隔离。
- 在步骤内直接定位可用 `at` 或 HTML 的 `data-start-at`，单位为毫秒，不与 `relativeTo` 或非零 `delay` 同用。`after` 计算参照时包含所有重复和往返行程。
- `Yingye.motionPlan(p, index)` 列出实际起止时间。`Yingye.motionGraph(p, index)` 按单击步骤给出同时开始的对象、起止关键时刻和跨页匹配。Morph 只把前后同名同类的顶层对象列为 `matched`，类型不同、嵌套、单侧出现都会单列。
- 实际延迟写入 PPTX 原生时间节点。映页只有在核对顺序、对象与时间完全一致时才恢复工程里的依赖。外部修改后以文件实际时间为准，必要时提示丢失旧参照关系。

### 动效与伪动画

打开[《午夜特快》](../examples/Midnight.pptx)，查看第 3 页的「动效 → 播放顺序」。同一对象可追加多条效果。先选运动路径，再拖动画布上的绿色起点与橙色终点。自定义路径以对象中心为原点，M-200 0 L0 0 表示从左移入原位置。可交换路径起止点、设置单程时间、循环次数、往返与缓动。前移或后移播放顺序不改变图层上下关系。

「查看动效时间轴」可跳页、拖动到指定时间、调整手动页面的停留秒数。单击动画按次序播放。音视频选「按放映设置」时只自动播放设置为自动的媒体，选「全部自动播放」时手动媒体也参与，选「仅显示封面」时不播放媒体。这三个选项只决定视频预览和导出。放映中手动媒体可以用鼠标或 M 键控制。选中音频可用「从声音生成波形」得到可改颜色的原生矢量路径。

「文件 → 导出动效预览 WebM」采用实时录制，录制期间保持标签页在前台。需要逐帧输出、MP4 章节或更稳定的音画同步时使用后文的命令行。视频按页序播放。未录制的对象点击默认保留初始状态。网页使用封面。

### 录制点击与字幕

1. 打开「文件 → 单击对象显现」，再选「文件 → 导出动效预览 WebM → 录制点击」。点左侧圆点，按 → 切页，依次点击两侧圆点，再按 → 运行独立的主动画。最后按 → 结束本页。按 Esc 可提前停止，剩余部分按默认设置播放。
2. 展开「校订动作、字幕与旁白」。可修改本页动作时间、停留终点、字幕起止与文字，点击「应用本页修改」。字幕默认从讲稿分段估算。下载前检查备注中是否有不宜公开的内容。关闭「未校订页使用讲稿」可仅导出手工校订的字幕。
3. 可添加本机 WAV 或 MP3 整稿旁白，调节延迟和音量。旁白较长时延长片尾定格，延迟从整稿 0 毫秒算起。预览字幕只叠加在编辑器中。WebM 与 SRT、VTT 分开下载。
4. 「保存到工程」可以整体撤销，随后另存工程 JSON 即可保留录制。也可以单独下载录制 JSON，它包含已选择的旁白。放映记录只采集对象 ID、主动画下一步和顺序换页的时间。录制中不跟随跳转，不记录网页操作、模型拖动、手动音视频点击或屏幕内容。

脚本可传入 `createTimeline` 选项或工程的 `playback` 字段。每个事件相对于对应页的转场结束时刻，同页按时间排序。没有显式 `end` 时，主动画的剩余单击按 `clickDelay` 自动安排。指定 `end` 会切断本页尚未结束的动画与媒体。未录制的对象可选 `missing: 'initial'` 或 `'final'`。网页始终只使用封面，`reel.warnings` 列出这些替代。自定义字幕须在本页范围内且互不重叠，按页替代讲稿。下例使用内置点击案例的对象 ID。

~~~js
const playback = {
  actions: [
    {slideId: 'reveal', at: 700, sourceId: 'button'},
    {slideId: 'reveal', at: 2600, action: 'end'},
    {slideId: 'independent', at: 600, sourceId: 'right'},
    {slideId: 'independent', at: 1400, sourceId: 'left'},
    {slideId: 'independent', at: 2500, action: 'next'}
  ],
  captions: [{slideId: 'reveal', start: 700, end: 2400, text: '单击圆点，文字出现。'}],
  useNotes: false
}
const reel = await Yingye.createTimeline(Yingye.getProject(), playback)
try {
  console.table(reel.chapters)
  console.log(reel.captions('vtt'))
  const frame = await reel.frame(730)
} finally {
  reel.dispose()
}
~~~

~~~sh
npm run film -- 工程.json 成片.mp4 1920 30 --take=录制.json --captions=both --report
npm run film -- 工程.json 成片.mp4 1280 25 --actions=动作.json --cues=字幕.json --no-notes --captions=srt --narration=旁白.wav --narration-offset=250 --narration-volume=0.8
~~~

`--actions` 和 `--cues` 分别接收上面两个数组的 JSON 文件。`--captions` 可选 srt、vtt 或 both，额外写入可开关的 MP4 字幕轨。未指定时不导出字幕。`--report` 生成同名 `.film.json`，含帧数、时间点、音轨采样数和降级提示。输出在临时目录生成，编码与总帧数校验通过后才一起替换。

### 艺术字与同组文字

- 从 12 种艺术字预设开始，可搭配 15 种文字变形、渐变描边、图片填充、发光、倒影、字距和竖排。变形使用 Office 预设，形状会随文字框变化。
- [《字有万象》](../examples/Type.pptx)第 3 页点空白或选中标题，在「设计 → 联动改字」输入新词并替换三层。系统根据同级位置、文字和重叠面积识别候选。按按钮才会修改。整次可撤销，独立的同名标题不受影响。包含母版、锁定或混排文字的候选需要逐层处理。
- 第 6 页为沿路径排字。映页里可整句改，PowerPoint 中是可逐字编辑的组合。重新导入时检查字形子对象和路径扩展。保持完整时恢复整句，外部改过的字或缺少扩展时优先保留实际单字。PowerPoint 重新保存可能重写内部格式。
- 「检查」列出使用的字体、受影响的页面及浏览器可发现的替代候选。本机探测受浏览器字体访问限制，无法预知另一台电脑的字形覆盖。导出仍保留作者指定的字体名。

### 对齐与等距分布

按住 Shift 选择同级对象，在「设计」面板按外框的边或中心对齐。旋转对象按转动后的外框计算。三个及以上对象可选「横向等距」或「纵向等距」，使各对象之间的空隙相等。首尾保持原位。若同时选中锁定对象，对齐以它们为基准，等距操作在锁定对象两侧分别计算。任一区间空间不足时整次保留原位置。可按 Ctrl Z 撤销。

### 三维模型的预览分辨率

**旋转和复位**

在映页里选中模型，打开「调整 3D 姿态」。拖动或直接填写 X、Y、Z。点「正面」只把三个角度归零。「还原初始设置」恢复本次打开窗口时的角度、布光和预览尺寸。已经应用的改动可以撤销。映页放映中按 R 回到当前页设定的姿态。

在 Windows 桌面版 PowerPoint 编辑[《第七束光》](../examples/SeventhLight.pptx)第 3 页，用模型中央的三维手柄旋转。刚转错时按 Ctrl+Z 可以撤销。潮汐号的开场姿态已设成 GLB 的正面，可以在「3D 模型视图」中选正面，或将三个旋转角设为 0°。拖动外框角点会缩放整个对象，平移和缩放工具还会调整镜头。改动这些设置后，单独归零旋转角无法还原取景。其他模型的开场姿态可能有自己的旋转角。[微软的操作说明](https://support.microsoft.com/zh-cn/office/graphics-visuals/get-creative-with-3d-models)介绍了这些手柄的区别。

映页为自行渲染的 GLB 写入[固定窗口](https://learn.microsoft.com/en-us/openspecs/office_standards/ms-odrawxml/a957cf48-1927-4d56-8d6d-f8144c2a5e10)，让兼容预览和实时模型共用相机距离和垂直视场角。旋转后，模型的投影宽度和高光仍会随朝向变化。旧版映页导出的方形模型使用[对象模式](https://learn.microsoft.com/en-us/openspecs/office_standards/ms-odrawxml/c20ace8b-ea42-4d0f-9f7e-e0bbd467152b)，PowerPoint 旋转时会根据可见轮廓调整边框。用新版打开并另存 PPTX，可以升级仍保留映页标记和原取景参数的旧模型。已由其他软件改动取景的文件，建议先保留原件。

从外部 PPTX 导入的居中透视相机会保留其视场角、距离和视口模式。重新应用新姿态或用 `poseModel` 生成新预览时，会改用映页的方形取景。偏轴相机、正交投影和手动平移的镜头暂时无法完整恢复，导入时会给出提示。

**首次转动时的颜色变化**

在模型属性面板设置「PowerPoint 首帧」。[PowerPoint 文件规范](https://learn.microsoft.com/en-us/openspecs/office_standards/ms-odrawxml/fd676695-83fa-4e92-8b65-4503ecbff9cc)允许原生模型带一张[渲染缓存图](https://learn.microsoft.com/en-us/openspecs/office_standards/ms-odrawxml/7483ab8d-6c9a-47f4-8f70-ca15693699aa)。如果初始画面来自映页，转动后由 PowerPoint 重新计算反射和高光，回到相同角度时仍可能看到不同的颜色。

| 属性面板 | 三维图层字段 `officePreview` | 导出效果 |
| --- | --- | --- |
| 由 PowerPoint 渲染 | `native` | 新导入 GLB 的默认选择。原生模型省略缓存，让支持 3D 的宿主自行生成首帧。适合需要频繁转动的模型 |
| 使用预览图 | `poster` | 为原生模型写入图片缓存。适合优先保留开场构图和映页材质效果的页面。宿主可以自行更新缓存 |

两种模式都嵌入同一份 GLB，并在 `mc:Fallback` 内保留兼容图片。导回映页时也可以从这张图片恢复预览。PowerPoint 版本、图形驱动、贴图支持和色调映射仍可能影响实际效果。

**布光与预览尺寸**

「调整 3D 姿态 → 模型布光」提供五种选择。新导入的 GLB 默认使用柔光棚拍。早期工程沿用经典布光，除非你手动修改。

| 界面 | `model.lighting` | 适用场景 |
| --- | --- | --- |
| 经典 | `classic` 或省略 | 延续原来的两盏方向光和半球光 |
| 柔光棚拍 | `studio` | 浅色背景、产品和工业零件。宽面反射便于看清金属弧面和磨砂边缘 |
| 冷暖侧光 | `orbit` | 深色背景、轮廓展示。侧面以蓝白光照亮，背面以暖光勾边 |
| 暖金轮廓 | `rim` | 暗调特写。用窄条反射和暖色逆光勾勒边缘，正面保留阴影 |
| 材质优先 | `material` | 已有光照贴图的模型。映页预览和 PowerPoint 文件使用同一组点光源和环境光参数，减少叠加照明 |

柔光棚拍、冷暖侧光和暖金轮廓在本地生成环境反射，并计算主光阴影。材质优先省去这层反射和额外的色调映射。转动模型时高光会随法线和粗糙度变化。切换布光会保留 GLB 内的网格、材质与贴图。要把光影写进模型，可使用[自动烘焙光照](#自动烘焙光照)。

导出后，PowerPoint 获得可旋转的 GLB、环境光、三盏点光和一张兼容预览。映页按文件里的光源参数识别预设。物理材质、反射和阴影由各播放器自行渲染，无法保证逐像素一致。前后页使用同一个 GLB、同一套布光和同一个 `morph` 名称时，映页在切换中连续计算三维角度。切换布光时采用两张预览过渡。

选中三维模型，打开「调整 3D 姿态」，填写「预览边长 px」。应用姿态时，映页按指定边长渲染方形 PNG，供静态画布、导出图片和无法显示三维模型的阅读器使用。模型几何和材质保持原样。

在映页放映中拖动时使用 900 像素的交互画面。如果预览图的边长更大，松开后会用原预览的分辨率和布光重绘当前角度。设备资源不足时保留交互画面。放映时接着翻到同一模型的平滑切换页，会从当前角度继续转动。按 R 恢复初始视角。放映中的操作不会修改工程，也不会改变 PowerPoint 的实时渲染设置。

边长可取 256 至 4096 的整数。新模型默认为 900。近景可试 2048，高分辨率会增加显存使用和文件大小。复制转面和回读未改动的 PPTX 后，映页沿用已有方形预览的有效边长。浏览器接口可这样使用。

~~~js
const layer = slide.layers.find(l => l.type === 'model3d')
layer.model = await Yingye.poseModel(layer.model, {x: 40, y: 25, z: 38}, {posterSize: 2048, lighting: 'orbit'})
~~~

### 自动烘焙光照

在插入工具栏点「… → 导入并烘焙 GLB」。如果页面上已有模型，选中它，在右侧点「自动烘焙光照」。想先试效果，可以插入「耳机模型示例」。普通「导入 GLB 模型」仍会保留原材质。

1. 初次打开会自动试算。左边是原模型在所选灯光下的样子，右边是烘焙后的模型在「材质优先」下的样子。拖动任一侧，两侧同步旋转。放大细节、切换背景和复位都只影响比较窗口。
2. 改参数后点击「重新烘焙」。中途改参数或取消计算不会改动页面。深色产品特写可以试暖金轮廓，浅色背景可先试柔光棚拍。烘焙以页面设定的角度为主视角。想改主视角，先在「调整 3D 姿态」里应用新角度。
3. 点击「应用到模型」或「插入烘焙模型」。跨页转动时勾选同步更新，其他未锁定的同一 GLB 会沿用各自姿态和预览尺寸，共用一个烘焙结果。批量修改可一次撤销。「保存 GLB」只下载当前结果。
4. 保存工程 JSON 可保留原始 GLB。选中烘焙模型，点击「调整烘焙与恢复原材质 → 恢复原材质」即可使用原始数据，旋转角度不变。重新烘焙也从原始 GLB 开始。只保留 PPTX 或单独的成品 GLB 时，文件里只有已烘焙的模型。映页会识别自己的烘焙标记，防止重复叠加。

| 设置 | 浏览器参数 | 用法 |
| --- | --- | --- |
| 烘焙布光 | `lighting` | `studio` 柔光棚拍、`orbit` 冷暖侧光、`rim` 暖金轮廓。新文件默认柔光棚拍，已有模型优先沿用可用的布光 |
| 贴图边长 | `size` | 512、1024、2048、4096 像素。默认 2048。4K 占用更多显存和文件空间，可先用 512 试算 |
| 固定光照强度 | `strength` | 0.1 到 0.95，默认 0.8。越高越能保留烘焙明暗，越低越受实时灯光影响 |
| 兼容预览边长 | `posterSize` | 256 至 4096 的整数。沿用已有方形预览，新文件默认 900。与贴图尺寸分开设置 |

映页使用内嵌的 [xatlas](https://github.com/jpcy/xatlas) 在后台生成独立贴图坐标。即使没有原始 UV 或多个零件共用网格，也会分别展开。渲染时从 16 个方向估计表面遮蔽，并计算主光阴影、反射和原始贴图的颜色。最终 GLB 用一张图同时提供底色和自发光，仍使用法线、金属度和粗糙度响应实时光照。应用后默认使用「材质优先」与 PowerPoint 原生首帧。若对象带有自定义相机，会按映页的固定视口重绘预览。

此功能在桌面浏览器离线运行，需要 WebGL 2、WebAssembly 和 Worker。适合资源内嵌、单场景、静态的 GLB 2.0。只烘焙不透明的 PBR 表面，透明、镂空、透射和无光照材质跳过。复杂材质会转换为标准金属度和粗糙度材质，涂层等效果可能有变化。骨骼、动画、变形、压缩网格等暂不支持。换播放器时，实际高光、色调和阴影仍可能不同。工程保留原始数据会增加文件大小。

**浏览器与 AI**

`Yingye.loadModel` 和 `Yingye.bakeModel` 接受文件、Blob、ArrayBuffer、类型化数组、GLB 的 Base64 字符串或图层的 `model`。两者都异步返回可直接赋给三维图层的新模型，输入保持不变。只需要普通导入时调用 `loadModel`。可用 `Yingye.capabilities().modelBake` 读取参数范围。

~~~js
// file 是本机选取的 GLB。计算过程中可用 controller.abort() 取消。
const controller = new AbortController()
const model = await Yingye.bakeModel(file, {
  lighting: 'rim', strength: 0.8, size: 4096, posterSize: 1600,
  signal: controller.signal,
  onProgress: ({stage, percent}) => console.log(stage, percent)
})
const turn = await Yingye.poseModel(model, {y: 90})
const slides = [model, turn].map((m, i) => ({
  type: 'canvas', bg: '#0A0B10', transition: i ? 'morph' : 'none',
  layers: [{type: 'model3d', x: 280, y: 0, w: 720, h: 720, model: m, morph: '探测器'}]
}))
Yingye.preview({name: '烘焙光照', slides})
// 如需恢复，可用 await Yingye.restoreModel(turn) 得到保留 90° 姿态的原模型。
~~~

**命令行**

完成构建并设置好 Chrome 后，可以从原 GLB 开始直接生成 PPTX。省略 `--project` 只输出 GLB。输入和输出须使用不同文件名。

~~~sh
npm run bake -- assets/AirPods-Max.glb .build/headphones.glb --lighting=studio --size=2048 --strength=0.8 --posterSize=1200 --project
npm run export -- .build/headphones.json .build/headphones.pptx
~~~

### 组合自动排版

把标题、说明、分隔线选中后组合，在「设计 → 组合排版」选择纵向排列。改长标题或刷新绑定数据后，说明和分隔线会保持设定间距。也可以横向排一组卡片。直接子项按图层从底到顶的顺序排列，隐藏项不占位。选中子项后用排列方向的方向键调整顺序。切回「自由定位」会固定当前结果，之后可单独移动。

也可以直接用映页打开[《潮声之外》](../examples/Coast.pptx)的原稿，第 2 页包含横向目录与纵向栏目，第 3、4 页可试改标题。

下面的工程可直接粘贴进「AI 设计」。试着双击标题多写几行，再调窄组合。

~~~json
{
  "name": "实验记录",
  "slides": [{
    "type": "canvas", "id": "results",
    "layers": [{
      "type": "group", "id": "caption", "x": 96, "y": 90, "w": 560, "h": 420,
      "flow": {"direction": "column", "gap": 18, "padding": 24, "align": "stretch"},
      "children": [
        {"type": "text", "id": "title", "text": "摆长如何影响周期？", "size": 48, "bold": true, "w": 460, "h": 70},
        {"type": "rect", "id": "rule", "color": "#17816C", "w": 460, "h": 4},
        {"type": "text", "id": "body", "text": "保持初始摆角不变，分组记录十次完整往复的总时间。", "size": 28, "w": 460, "h": 100}
      ]
    }]
  }]
}
~~~

- 直接子项可省略 `x`、`y`，保留正数 `w`、`h`。渲染时先确定宽度，再按文字行高排列。后续编辑源数据时会重新测量。多个组可以嵌套。
- `direction` 默认 `column`，横向用 `row`。`gap` 默认 12，`padding` 默认 0，均为组合内部像素，可写设计变量。显式 `viewW`、`viewH` 会固定相应内部尺寸，调整组合外框时该方向按比例缩放。
- `justify` 沿排列方向对齐，支持 `start`、`center`、`end`、`space-between`。最后一项把多出的空间均分到各间隙。`align` 在另一方向对齐，可用 `start`、`center`、`end`、`stretch`。两项默认均为 `start`。有倾斜或矩阵变换的子项按外框占位，保留自身尺寸。
- `autoHeight` 默认为 `true`，普通横排文字随行数调整高度。竖排、变形、沿路径文字保留原高度。横向排列并设为拉伸时，子项高度按可用区域计算。
- 空间不足时保留间距和字号，`Yingye.detectOverflow` 用 `type: "flow"` 和 `extraW`、`extraH` 指出缺口。可在设计面板扩展组合，随后检查画布边界。处于上层自动排列中的子组可自行调整未受控的尺寸。AI 的批量文字修复会跳过受控组合。可在 `Yingye.inspectLayout` 的 `flowMetrics` 中读取所需尺寸与实际间距。
- 工程 JSON 保留排版规则。PowerPoint 中的普通组合和文字仍可编辑，直接在 PowerPoint 改字时不会自动推开相邻对象。
- 将映页导出的原生组合导回映页时，会核对组合内容和实际位置。文件保持原样且重新测量一致时，支持恢复自动排版，间距等使用导出时的具体数值。文件经其他软件改动、扩展被清除或重新测量不一致时，以文件实际位置为准。往返报告会用 `GROUP_FLOW_CHANGED` 提示未恢复的规则。

### 图片、长卷和模型

导出时会把 WebP 转为兼容的 PNG。同一张图在多个页面或形状填充中复用时，只转换一次。回读时按尺寸和解码后的像素核对，包含透明度。可在工程 JSON 里保留原始 WebP。

选中图片后可改焦点、四边裁剪以及矩形、椭圆、拱门、折扇等外框，也可写自定义 SVG 路径。图片仍可在 PPTX 中替换。用「全景分镜」选择方向和镜头数，在本页后生成同一原图的系列取景，自动设置平滑切换。宽幅示例见《一叶归舟》。

选中组合后，在「设计 → 组合裁剪」选择矩形、圆角矩形、椭圆或分别设置四角。网页卡片可以用 `overflow:hidden` 配合 `border-radius`。工程 JSON 可用 `clip:true` 和 `radius:24`，或设置 `clipRadii:[[40,20],[0,0],[40,20],[0,0]]`。半径按左上、右上、右下、左下排列，每对数值表示组合内部坐标中的横向和纵向半径。

智能平衡模式会把可表达的容器轮廓写入原生图片蒙版。此时 `planExport` 会报告 `approx` 和 `replaceImage`。蒙版中的曲线用短线段近似，原图、焦点、已有裁剪和翻转保持独立。同一张原图可用于多个不同外框。PPTX 中保留被遮住的原图部分，分享前请核对素材。回读后可编辑合成的图片轮廓。要继续修改原来的容器，请保留工程 JSON。

双击编辑文字时，裁剪边界外的图片、适应框内的空白和锁定组合中的子项不会挡住下层文字。放映和导出交互 HTML 时，链接、点击触发和本地网页会随组合裁剪与擦除动画更新可点击范围。静态 HTML 和 PDF 会略过完全被组合裁掉的链接和文字索引。PDF 链接使用可见部分的矩形外框。曲线、自定义的复杂路径和部分被裁的文字仍可能有近似或完整的检索内容。裁剪只用于排版，需删除敏感内容时请处理原文件。

图片自身使用复杂路径、描边、外部阴影、透视或移动动效时可能转图或近似显示。LibreOffice 25.8 的静态输出在旋转组合、旋转叠加翻转时可能改变取景或方向。以外观为先时可选「视觉优先」或将组合指定为图片。这样会失去单独替换照片的能力。若要求保留原图，可在 `delivery.requires` 中指定 `replaceImage`，预检会拦截冲突。

选中顶层三维模型可调整姿态，或复制当前页并旋转 90°。给相邻页中的同一模型设置一致的平滑匹配名称。映页会在可用 WebGL 时重绘过渡中的实际角度，缺少 WebGL 时使用海报。放映中拖动可转动模型，按 R 复位。可用《破风》第 3 至 5 页试验。

### 互动与拼稿

在设计面板给对象指定「放映时跳转到」或完整 HTTPS 资料链接。跳转跟随目标页 ID，适合目录和选择题。点击媒体本身用于播放。网页输入可给 article 写 data-slide，并给按钮图文写 data-jump 或 data-href。外部链接只有点击时才会打开。

从「文件 → 追加 JSON、HTML 或 PPTX」插入另一份工程。追加时会重映射冲突页 ID、内部链接和同名素材，按原工程解析样式、组件与母版。遇到内容不同的同名字体文件会提示先统一字体。建议保存原始工程，方便回到独立母版和组件定义。

复制页面时，映页会一起复制本页的数据绑定、交付要求、录制动作和校订字幕。移页按页面 ID 跟随。删页仅移除关联本页的记录和指向它的跳转，撤销可整批恢复。

拼接工程 JSON 时，追加稿的逐页记录会跟随新的页面 ID。整稿的离线、外部运行时和交互限制按两份文稿中较严格的设置执行。任一方关闭了从讲稿生成字幕，拼稿后也保持关闭。全局播放设置和整稿旁白沿用当前文稿，追加稿的旁白不会叠加。页面顺序或时长变化后，请在动效时间轴复核旁白同步。浏览器接口 `Yingye.appendProject(当前工程, 追加工程, {onWarning: console.warn})` 可接收旁白与播放设置冲突提示。

### 交互分页与重置

需要在方案 A 和 B 之间反复切换时，可以把各个状态展开为独立页面。先保存工程 JSON，创建两组内容、两个按钮和一个重置按钮。选「动效 → 交互分页 · 互斥与重置」，指定按钮和内容，再选择进入时是否先显示第一项。多对象内容可预先组合。点击「预览分页」，检查缩略图、入口、返回路径、备注和总页数。勾选确认后才会修改工程，可一次撤销。

下例假设当前自由画布已经有 `btn-a`、`btn-b`、`reset`、`a` 和 `b` 五个独立对象。可以把 `spec` 的 JSON 填入分页窗口，或用浏览器接口先计算再应用。

~~~js
const p = Yingye.getProject()
const spec = {
  slideId: 'switch', initial: 'home',
  states: [
    {id:'home', label:'选择', show:[]},
    {id:'A', label:'第一项', show:['a'], overrides:{'btn-a':{color:'#1246A0'}}},
    {id:'B', label:'第二项', show:['b']}
  ],
  transitions: [
    {sourceId:'btn-a', to:'A'}, {sourceId:'btn-b', to:'B'}, {sourceId:'reset', to:'home'}
  ]
}
const plan = await Yingye.planStates(p, spec)
console.table(plan.states)
console.log(plan.messages, plan.totalPages)
~~~

确认实际总页数后再运行下面的调用。`4` 仅适用于原稿共两页、当前页展开为三页的情况。改变原稿或方案需重新预览。

~~~js
const expanded = await Yingye.expandStates(p, spec, {planId:plan.planId, confirmPages:4})
Yingye.preview(expanded)
~~~

- 每次展开 2 至 8 个可达状态。凡是列入任一 `show` 的对象只在选中它的状态出现。其他对象在各页保留。`overrides` 可逐项调整颜色、位置等展示属性。`transitions[].from` 可限制规则的起始状态，省略时适用全部状态。重复选择当前状态不会添加自跳转。
- 入口继承源页 ID。其他页顺序插入，讲稿逐页复制，原来指向入口的链接继续有效。绑定和交付要求跟随保留相应对象的页面。按钮不能同时充当链接、媒体或点击触发器。连接线端点和交互动效引用也必须存在。
- 生成的是普通 PPTX 页面与幻灯片跳转。关闭自动推进和单击空白换页，按键或播放器的「下一页」仍可按物理页序访问。若有单击主动画，点击空白仍可能推进动画。可用 `transition` 和毫秒单位的 `duration` 设置各状态的入页转场。离线 HTML 可点击，视频按实际页序播放。桌面 PowerPoint 的放映行为需在目标环境复核。

### 单击对象显现

在「文件 → 单击对象显现」打开两页内置示例。按 F5 放映。先点第一页的圆点，右边显示文字。到第二页，分别点绿、紫两个圆点，再按一次方向右键，检查主动画是否仍独立。编辑视图会显示所有对象。

在自由画布的「动效 → 单击对象触发」选择触发源、目标和效果，点「添加单击触发」。再选同一个源即可添加其他目标。支持出现、淡入、擦入、消失、淡出、擦出、运动路径、旋转和等比缩放。可设置延迟、时长、擦除方向或速度曲线。源与所有目标一起复制时，副本只控制副本。删除对象前先移除绑定。

选「运动路径」后可以填水平和垂直位移，也可以切换到弧线或自定义 SVG 路径。路径坐标以对象原有位置为起点，单位为画布像素。`M0 0 Q240 -240 480 0` 表示起点在原位，经右上方弯向右侧，终点比起点向右 480 像素。单击前，位移、旋转和缩放的目标保持原姿态。单击后，整组效果只启动一次，组内每个变换可以独立循环和往返。

下面是一份完整的工程。也可以在排版 HTML 的 `article` 上用 `data-interactions` 传入同样的数组，用 `data-id` 标记对象，设置 `data-advance-on-click="false"`。

~~~json
{
  "name": "单击显现",
  "slides": [{
    "id": "first", "type": "canvas", "advanceOnClick": false,
    "layers": [
      {"id":"dot","type":"ellipse","x":150,"y":250,"w":160,"h":160,"color":"#5943D3"},
      {"id":"note","type":"text","text":"点亮了","size":64,"x":440,"y":290,"w":680,"h":96}
    ],
    "interactions": [{
      "id":"reveal","on":{"event":"click","sourceId":"dot"},"mode":"once",
      "effects":[{"targetId":"note","type":"fade","duration":300}]
    }]
  }]
}
~~~

同一个源只建立一组动作，一个目标只归属于一组。源、目标与主动画分开设置。请避免把按钮与其他对象叠放。母版、隐藏对象、媒体、模型、网页和将被转图的图层不能直接参与。主动画的 `trigger: "click"` 仍表示下一步。

要改为单击圆点后让文字沿弧线往返两次，把上例中 `effects` 的值替换为下面的数组。每个单程 900 毫秒，200 毫秒后启动，总耗时 3.8 秒。

~~~json
[{
  "targetId":"note","type":"move","path":"M0 0 Q200 -180 360 0",
  "duration":900,"delay":200,"easing":"easeInOut","repeat":2,"autoReverse":true
}]
~~~

直线可改用 `dx` 和 `dy`。旋转使用 `"type":"spin","degrees":-90`，等比缩放使用 `"type":"scale","factor":1.25`。放映和导出的交互 HTML 共用这套时序。回读 PPTX 时从原生时间节点恢复路径、转角、倍率及往返次数。遇到暂不支持的非等比缩放，会提示并保留对象的静态外观。

普通 PPTX 使用 PowerPoint [对象触发序列](https://learn.microsoft.com/en-us/office/vba/api/powerpoint.timeline.interactivesequences)，无需宏或播放器。运行 `npm run demo:triggers` 可生成 `dist/Triggers/Triggers.pptx`、同名交互 HTML 与工程 JSON。此功能为实验性支持。已在映页和 LibreOffice Impress 25.8 中检查指定对象的首次点击。Impress 可能在空白处或第二次点击时推进放映。桌面版 PowerPoint 仍需按目标版本验证，不能用结构校验替代。导入遇到无法识别的序列会提示并保留静态对象，建议原文件另存。

### 统计表生成汇报

选择「文件 → 导入统计表 · 生成汇报」或「更多插入工具 → 统计表生成汇报」。点击「国家统计局示例」查看[三页成稿](../examples/Statistics.pptx)的输入和预览。示例整理自国家统计局各年《居民收入和消费支出情况》，可分别核对 [2021 年](https://www.stats.gov.cn/sj/zxfb/202302/t20230203_1901342.html)、[2022 年](https://www.stats.gov.cn/sj/zxfb/202302/t20230203_1901715.html)、[2023 年](https://www.stats.gov.cn/sj/zxfb/202401/t20240116_1946622.html)、[2024 年](https://www.stats.gov.cn/zwfwck/sjfb/202501/t20250117_1958325.html)和 [2025 年](https://www.stats.gov.cn/sj/zxfb/202601/t20260119_1962321.html)原文。金额以元计，名义增速采用当年公布值。

可以从国家数据网站或 Excel 复制一块含表头的矩形区域，也可打开下载的 CSV、TSV、XLSX 或保存在本地的静态 HTML。下面是可粘贴的演示数据。

~~~csv
车间月报
指标,单位,2025年3月,2025年2月,2025年1月
产量,件,"1,304",—,920
同比增速,%,5.2,0,-1.6
数据来源：示例车间
注：为演示格式而构造的数据
~~~

1. **确认指标方向。** 第一行是时间、第一列是指标时，选「每行一个指标」。第二列可写「单位」。时间或地区在第一列时，选「每列一个指标」，例如 `年份,产量（吨）,同比增速（%）`。可选「保留原顺序」。
2. **核对单位与缺数。** 指标名可带括号单位。百分数以小数写入工作簿，单位为 % 时填 5、5% 或 5％ 结果相同。CSV 中带千分位逗号的数字请加双引号。空单元格、—、… 或 N/A 表示缺数，明细表显示 —，折线在缺数处断开。0 会保留。混用单位、重复标签或无法识别的数值会提示错误。
3. **选择页和图表。** 默认时间序列用折线图，分类数据用横向条形图，可改为柱状图。每张图最多并列三个同单位指标。较长序列按页拆分。切换预览可单独插入一个图表或表格，也可一次追加整套或替换原稿。可用撤销恢复。
4. **复核和更新。** 汇报标题与数据来源可手填。表格中的「数据来源」进入页脚，「注」进入演讲者备注。标签、重点数字和明细表是独立对象。直接在 PowerPoint 中改图表工作簿时，这些对象不会跟随更新。要同步整稿，请修改原表后重新生成。

**直接使用网页公报。** 在浏览器中复制包含表头的数据表，在空白输入区粘贴或全选后粘贴。也可在「打开表格文件」中选择本地保存的 HTML。内容相同的表格会去重，多张不同表格可切换。请在「数据来源」补充发布机构和原文地址。周边网页脚本和图片不会导入，动态生成的表格建议先在原网页中复制。

居民收支类表格支持按中文数字编号的分组，以及「按常住地分」「按收入来源分」等分项标题。当百分比表头明确标注「括号内为实际增速」时，`5.2（4.8）` 会拆成名义 5.2% 和实际 4.8%。单个数值只记入名义增速。如果表头没有说明括号含义，请先把复合数据拆为数值列。

导入过程在本地进行，内置样例为固定数据。支持 UTF-8、带字节序标记的 UTF-16 和常见 GB18030 文本。XLSX 可选可见工作表，仅读取保存的单元格值，不执行公式、宏或外部链接。部分扩展名为 XLS 的网页表格也能读取。二进制 XLS 请转存为 XLSX 或 CSV。复杂多层表头和跨行合并单元格需先整理为单行表头和独立数值列。每次最多 60 个指标、1000 个类别、100 页。

### 原生数据对象

图表和表格接受电子表格粘贴以及 CSV、TSV 文件。支持带双引号的逗号、单元格换行、负数、科学计数和百分数。不能解析的数值会提示错误并保留上一次有效数据。表格可选三线表、列对齐、边距和列宽比例。

表格 rows 支持混用数字和文本。导出到 PPTX 时，映页会在数字所在的单元格写入类型标记。重新导入时以当前文字为准。带标记的 12 会恢复为数值，改写成 001、5.00 或 12% 会保留原文。第三方软件如果清除了扩展标记，导入时按文本处理。

图表、表格可以保留旋转或翻转参数。部分阅读器会忽略图表翻转或表格变换。需要继续编辑数据时，建议保持表格水平，在目标播放器试放。需要固定外观时，可以把相关对象单独转图，或选择「视觉优先」。如果设置了必须可改数据或单元格的交付要求，转图前预检会提示冲突并阻止导出。

图表支持柱状、横向条形、折线、饼图与双数轴散点图。首行可放系列名。饼图需要一列非负值。散点图要求第一列为数值 X，后续列为共享 X 的各组 Y。切到散点图前先把第一列改成数值，可分别指定哪些系列连线。坐标范围须覆盖数据。PPTX 中通过「编辑数据」打开内嵌的 Excel 工作簿。

下面的网页片段生成一张可编辑的散点图。把 data-chart 换成 data-table-style="threeLine" 并移除图表设置可生成表格。

~~~html
<article data-title="配对测量">
  <table data-id="data" data-chart="scatter" data-axis data-legend
         data-palette="#2453BD,#D7633A"
         style="width:940px;height:480px;position:absolute;left:160px;top:112px;font-size:21px">
    <tr><th>X</th><th>第一组</th><th>第二组</th></tr>
    <tr><td>0</td><td>0</td><td>1</td></tr>
    <tr><td>2</td><td>2</td><td>1.8</td></tr>
    <tr><td>5</td><td>5</td><td>4.2</td></tr>
  </table>
</article>
~~~

### 出稿前用目标播放器复核

1. 用智能平衡导出，拿目标播放器输出的一张完整 16∶9 PNG 或 JPEG。截图中请勿包含窗口边框、工具栏或黑边。切换到对应页面，在「检查 → 与实际放映截图比较」中载入图片。
2. 看平均绝对误差、变化像素比例、差异图和对象位置。对象外框可能覆盖同一批像素。尤其是多层字，排序不能证明是哪一层造成差异。
3. 有合适的艺术字候选时，导出候选对照稿。第 1 页保留原样，后续每页只把一个候选对象转成图。此稿用于静态比较，移除了动效和点击行为，以封面替代音视频和三维模型。
4. 使用同一播放器和尺寸导出全部页面，文件名带数字页码，按界面提示一次导入。核对排序、整页误差和肉眼观感后再采用设置。原图最低或并列第一时不建议替换。可以保存结果 JSON。
5. 被指定转图的文字在 PPTX 里失去改字能力，原工程内仍可修改。选择对象的「此对象的 PPTX 导出方式」可改回跟随全稿或原生优先。无需把整页转图。

### 选择交付格式

| 需要 | 操作 | 内容 |
|---|---|---|
| 继续在映页改稿 | 保存工程 JSON | 全部工程数据，含嵌入的素材及字体 |
| 在 PowerPoint 演示 | 导出 PPTX | 对象、动画、媒体、导航与讲稿 |
| 在幻灯片中操作网页 | 下载文稿和启动器 | 交互 PPTX 和通用 Windows 播放器。播放器运行时，只需分发交互 PPTX |
| 在浏览器中操作网页和按钮 | 交互 HTML | 单文件回放对象触发和主动画，本地代码可离线运行，在线网址需要网络 |
| 发送阅读稿 | 导出 PDF | 固定画面，可搜索文字索引、书签和链接，音视频只显示封面 |
| 不装演示软件直接阅读 | 导出离线阅览 HTML | 单文件静态页面、搜索、缩略图、全屏与链接。菜单导出默认不附讲稿 |
| 检查细节 | 当前页 PNG 或整套总览 | 固定画面 |
| 播放一段成片 | WebM 或命令行 MP4 | 固定顺序的画面与可解码音轨 |

用「文件 → 导出交互 HTML」生成带动作的单文件。浏览器中点击指定对象只触发对应效果，左右键或导航按钮推进和回退主动画，切页重进会复位。Tab 选中按钮后可用 Enter 或空格触发。在网页控件内操作时，方向键交给网页，仍可用底部按钮翻页。该格式保留图层顺序，按需把静态图层合并为带透明度的绘制片段。跨页转场、媒体播放、三维模型旋转和复杂背景混合需要在编辑器里另行检查。单页绘制片段总量限制为 6400 万像素。

「检查 → 按交付格式检查」中选择 PDF 或静态阅览可指定画面。默认显示全部图层。设为初始状态可隐藏等待进入的内容，设为全部动效完成可显示所有按钮触发后的结果。对应工程 `staticState`、导出选项 `state` 和命令行 `--state=all|initial|final`。隐藏对象也会从静态稿的文字索引和热区移除。页面标题和选择附带的讲稿仍会保留。

### 按对象约定交付能力

在「检查 → 按交付格式检查」选择交付目标。可以分别查看普通 PPTX、交互 PPTX 和启动器、交互 HTML、静态阅览、PDF 和视频。选择项只切换检查视角。报告中的 `features` 表示该对象计划保留的能力，`diagnostics` 列出页、对象、损失原因和可选格式。网页代码和素材不会写入预检报告，分享前仍需检查自定义对象名、标识和诊断。

AI 可先运行 `npm run plan -- --capabilities`，或调用 `Yingye.capabilities(target)` 获取格式、单位、动作约束和能力名称。首次生成自由画布后用 `Yingye.prepareProject(p)` 或 `npm run plan -- draft.json --prepare --out=stable.json` 取得带稳定 ID 的工程，后续修改请保留这些 ID。匿名对象会避开同一作用域内手写的 ID，母版和组件实例分别使用自己的前缀。显式重复的 ID 仍需改正。HTML 使用 `data-slide` 和 `data-id`。在 `planExport` 的 `pages[].sources` 中可查到每个 HTML 节点的路径、警告与实际输出 ID，内联文字和表格单元格可能共享一个对象。

下例要求第一页的标题能整段编辑、按钮能触发动画。可在工程顶层保存 `delivery`，也可只在单次调用中传入。如果换成静态格式，无法满足的要求会阻止导出。

~~~js
const p = Yingye.getProject()
p.delivery = {
  requires: [
    {slideId:'reveal', objectId:'title', ability:'editText'},
    {slideId:'reveal', objectId:'button', ability:'click'}
  ]
}
const plan = Yingye.planExport(p, {target:'pptx'})
if (plan.canExport) {
  const file = await Yingye.exportPptx(p)
  const actual = await Yingye.verifyExport(file, {plan})
  console.log(actual.ok, actual.errors, actual.host)
}
~~~

同一份工程可以同时交付可编辑的 PPTX 和只读副本。每项约定的 `targets` 是非空且不重复的格式数组。省略时该项适用于所有格式。未知格式、空数组、重复值会报错。

~~~js
p.delivery.requires = [
  {slideId:'reveal', objectId:'title', ability:'editText', targets:['pptx','officeBundle']},
  {slideId:'reveal', objectId:'button', ability:'click', targets:['pptx','interactiveHtml']}
]
~~~

此时 `npm run export -- demo.json .build/demo.pptx --pdf --interactive` 会为 PPTX 检查两项约定，为交互 HTML 检查点击，为 PDF 生成静态副本。「检查 → 按交付格式检查」与 `planExport` 的 `requirements.active`、`requirements.total` 会显示本格式适用项数和总数。格式名称可用 `Yingye.capabilities().targets` 查询。

- PDF 和静态 HTML 预检会按选定画面检查链接是否在画布和各层组合的可见范围内，交互 HTML 还检查网页和触发源。移动后可能进入画面的对象会提示 `MOTION_VISIBILITY`，请放映确认。同步预检按图框估算可见性，实际图片的透明像素、适应框留白与前景遮挡仍需目视复核。
- `requireInteractive:true` 要求保留已有的动作、链接、媒体、模型和网页能力。`offline:true` 禁止运行依赖联网的网页或加载项。`allowExternalRuntime:false` 拒绝依赖本机播放器的打包方式。各选项默认不限制。特定对象用 `requires` 更精确。
- 当约定无法满足时，`planExport` 给出 `canExport:false`，实际导出会拒绝。PPTX 带约定时还会回读成稿核验结构。命令行 `plan` 的退出码 0 表示通过本次检查，2 表示能力或文件不匹配，1 表示输入或执行错误。
- `verifyExport` 检查幻灯片顺序、对象键、跳转、触发源与目标和工作簿等部件。它不代替 Open XML 架构验证或 PowerPoint 放映，`HOST_NOT_RUN` 表示没有采集记录，`STATIC_CAPTURED` 仅表示静态采集清单与成稿相符。放映需要另行验证。
- 命令行 `export` 支持 `--plan` 随主文件另存预检、`--require-interactive`、`--offline` 和 `--no-runtime`。这些命令行开关对同一次请求的所有格式生效。只对特定格式要求交互时，使用上面的 `targets`。

~~~sh
npm run demo:triggers
npm run plan -- dist/Triggers/Triggers.json --target=pptx --require-interactive --out=.build/plan.json
npm run plan -- dist/Triggers/Triggers.json --verify=dist/Triggers/Triggers.pptx --out=.build/check.json
~~~

### 检查导出与二次回读

在「检查 → 按交付格式检查」选择普通或交互 PPTX，点击「检查导出与二次回读」。第一轮核对导出的真实文件，第二轮把读回的工程再次导出、读取。某轮出现硬错误即停止。可下载独立报告。浏览器接口为 `await Yingye.auditRoundTrip(p, file, {target: 'pptx'})`，省略文件时会在内存中生成。设置 `reopen:false` 仅检查第一轮。传入交互 PPTX 应选择 `officeBundle`。

~~~sh
npm run plan -- 工程.json --roundtrip --verify=实际成稿.pptx --out=.build/roundtrip.json
npm run check:examples
~~~

- 报告中的 `summary.fonts` 统计名称与文件字节均保持不变的内嵌字体。丢失、新增或替换字库会产生 `EMBEDDED_FONT_CHANGED`。三维模型的光源、相机或视口、旋转角度改变时，报告分别用 `MODEL_LIGHT_CHANGED`、`MODEL_VIEW_CHANGED`、`MODEL_POSE_CHANGED` 定位对象。首帧渲染选择或预览图内容变化时，对应 `MODEL_PREVIEW_CHANGED` 和 `MODEL_POSTER_CHANGED`。
- 报告按页和对象核对母版标识、正文、讲稿、数值、双向链接、触发器、主动画和媒体。图表按系列引用检查内嵌工作簿的单列范围、缓存值、空值和零。支持映页生成的工作簿。外部表格、跨列引用和多层分类标签未纳入支持范围。
- 仍可见的外观近似、局部图片和网页封面各自标明。报告不含正文、讲稿、网页代码与媒体载荷。检查范围内无硬错误时 `ok` 为 true。像素、放映行为与实际字体需要另行复测。
- 对未被外部修改的文本框，映页可恢复软折行与作者换行的区别。对未改动的图片与 3D 预览，可恢复取景框和焦点。若其他软件改变对象、清除扩展或调整框尺寸，以实际文稿为准。
- 原生图片的取景变化和蒙版路径变化会分别记录为 `PICTURE_CROP_CHANGED` 与 `PICTURE_MASK_CHANGED`。这些是复核提示。其他软件重新描述相同轮廓时，路径表示也可能变化。
- `check:examples` 以现有 PPTX 第一次导入后的对象为基准，另列初次导入提示数。无法据此推断原始设计项目、第三方软件首次导入的完整性或 PowerPoint 真机表现。

## AI 设计与修改

「AI 设计」可复制网页、自由画布或自动排版提示词。将返回的 HTML 片段或工程 JSON 粘贴进窗口，选择追加或替换。编辑器在本机解析，不会自行向模型服务发送文件。选择「转为自由画布」可逐对象修改网页内容，转换默认固定当次布局。可为需要继续重排的 Flex 容器加 [`data-flow`](#保留-flex-排版)。建议另存原 HTML，便于日后修改 CSS。

HTML 中的统一边框默认沿内侧绘制。单层渐变和边框可保留在同一形状上。四边颜色、线型或粗细不同时，映页会生成独立路径。支持四角不同的圆角、椭圆角和 `clip-path: inset(10px 5% round 20px 4px)`。选中形状后可在「描边位置」切换内侧或居中，工程属性为 `stroke.align` 的 `inside` 或 `center`。部分阅读器会把内侧描边显示为居中，粗线条建议在目标播放器复核。

智能平衡模式会拆开处理带裁剪或变换的组合。在裁剪范围内的正文、数据、按钮与跳转独立保留。越过矩形或圆角边界的纯色矩形、椭圆尽量转换为可编辑轮廓。复杂渐变、描边或阴影可单独转成透明图片。倾斜、透视下的文字使用投影中心、局部字号和旋转角近似。正文、路径文字或交互本身超出边界时优先保留对象，实际裁剪可能有差异。请查看对象报告中的 `approx` 和 `raster`，在目标放映软件复核。

网页文字按浏览器实际行框折行。支持 `white-space`、`word-break`、`overflow-wrap`、`line-height`、`letter-spacing` 与大小写转换。正文与视觉折行分开保存，修改文本、字形样式或宽度会使旧的折行位置失效。转为自由画布后由画布的排版规则重新计算。竖排和超长段落使用画布排版。不同机器缺少字体、单个字形或使用不同渲染器时字宽仍可能变化。

`Yingye.inspectLayout(p, i).sources` 保留源节点路径、输出对象 ID、变换前的 `box`、变换矩阵和警告。文字节点还有请求的字体列表、字号、行高、字距、换行设置以及实测行框 `lines`。坐标以页面左上角为原点。异步 `fontReport(p)` 在 `substitutions` 中列出缺失字体对应的页码索引、对象 ID 和可用替代候选。此检查按字体名称进行，无法保证每个字符都有对应字形。PPTX 保留作者指定的首选字体。

内联 SVG 和独立 .svg 文件都可用 `<use href="#icon">` 引用同一 SVG 中的 symbol、g、path、text 或基本图形。也兼容 `xlink:href`。需要调整大小时，为 symbol 提供 viewBox，为 use 设置宽高。普通图形的 x、y 使用数字或 px。每次引用都会展开为独立对象，渐变、currentColor、旋转与可编辑文字随实例计算。用 `data-id` 给实例命名。通过 `inspectLayout(...).sources` 或 `parseSVG(...).sources` 可根据原定义的 `outputs`、`instances` 和引用的 `reference` 找到输出对象。

仅解析文件内的引用。外部、重复、缺失、循环的引用给出提示，其他有效图形继续转换。最多展开 20000 个节点、24 层引用。SVG 文字的倾斜和非等比缩放会近似处理，复杂 tspan 合并为一段。建议把图形放在 viewBox 内，避免依赖裁剪和滤镜。

### 保留 Flex 排版

把下面的 HTML 粘到「AI 设计」中。转为自由画布后，双击「潮汐观测」改成两行，正文会下移 76 像素。打开导出后未修改的 PPTX，在映页里也能继续重排。直接在 PowerPoint 里编辑时，各对象的位置固定。

~~~html
<article data-title="观测日志" style="background:#082e39;color:#ffe9c2;padding:96px">
  <section data-id="log" data-flow style="display:flex;flex-direction:column;
           gap:24px;width:1000px;height:520px;padding:44px 56px;
           background:#113e4b;border-radius:36px">
    <p data-id="date" style="font:22px/32px Arial;color:#72e3d0">06:30  /  NORTH BAY</p>
    <h1 data-id="title" style="font-size:64px;line-height:76px">潮汐观测</h1>
    <p data-id="detail" style="font-size:32px;line-height:46px">从退潮后的岩石上，找出上一次涨潮的水线。</p>
  </section>
</article>
~~~

- `data-flow` 和 `data-flow="auto"` 启用[组合自动排版](#组合自动排版)，按内容调整普通横排文字高度。若文字框需要固定高度，使用 `data-flow="fixed"`。用 `gap` 设间隔，给容器预留改字的空间。
- 支持单行 `row`、单列 `column`、居中、起点、终点、交叉轴拉伸和 `space-between`。可嵌套。每个直接子项应对应一个图层或组合，多层内容可用 `data-group` 包起来。带背景、描边或不等内边距时，选择卡片内的「内容」组合调整排列。
- 映页先读取浏览器的实际尺寸，再试排每个子项。遇到 Grid、反向排列、换行、绝对定位、外边距或试排不符，会保留原位置并给出提示。转换后按画布规则重排，CSS 的伸缩比例、百分比和媒体查询不会动态执行。
- AI 可读取 `Yingye.inspectLayout(p, i).sources`。成功时 `flowGroupId` 指向排版组合，跳过时 `warnings` 给出原因。通过 `Yingye.capabilities().groupFlow.html` 可查询支持的模式。

### 网页示例

下面的片段可直接粘贴。每页用一个 article。支持内联 style、共用样式、CSS 变量、Flex、Grid、绝对定位、富文本、内联 SVG、多色标线性和径向渐变、基本变换、阴影和模糊。图片使用工程键名或内嵌数据。脚本、远程资源和伪元素不参与渲染。复杂 SVG 滤镜、蒙版、多层背景、3D 场景深度排序等没有完整的浏览器等价物。

~~~html
<style>
  article { padding:80px; background:#10162b; color:#fff }
  .dot { width:145px; height:145px; border-radius:50%;
         background:linear-gradient(125deg,#ffe6ac,#ef7054 55%,#8c275b) }
  h1 { font-size:72px; margin-top:54px }
</style>
<article data-title="日出" data-notes="请观众先看光点。">
  <div class="dot" data-id="sun" data-morph="sun"></div>
  <h1 data-id="title" data-enter="fade" data-trigger="after">天快亮了。</h1>
</article>
<article data-title="清晨" data-transition="morph">
  <div class="dot" data-id="sun" data-morph="sun" style="margin-left:810px"></div>
  <h1 data-id="title">光从东边来。</h1>
</article>
~~~

「AI 设计 → 导出反馈包」可选全部页或仅本页。ZIP 含总览、逐页预览、对象属性、可改字段和诊断。浏览器接口 `Yingye.feedbackBundle(p, {pages:[0,2]})` 可只导出第 1、3 页。包中保留所选页的画面、文本、对象标识和字体替代明细，以及全稿的可编辑性计数。指向未选页面的链接只标记为有跳转。只对选中页解码图片和做视觉诊断，工程结构和版本检查仍覆盖全稿。网页源码、外链地址、讲稿、字体文件和原始素材不作为属性传递。分享前仍请检查截图和文字。

AI 应从 `inspect.json` 原样复制 `baseRevision` 和页面、对象的标识，返回以下格式。把 JSON 粘贴到「AI 设计 → 局部修改」，先看原稿与候选稿，再确认是否应用。坐标相对父组合，单位为像素。一次应用可整体撤销。

~~~json
{
  "baseRevision": "从 inspect.json 复制完整指纹",
  "patches": [
    {"slideId":"reveal","id":"title","changes":{"x":96,"w":1060}}
  ]
}
~~~

`Yingye.previewRevision(p,batch)` 返回候选工程、差异和需要转换的页面。`Yingye.applyRevision(p,batch)` 异步返回新工程，只接受已有对象的 `x`、`y`、`w`、`h`。同一对象请合成一项。工程版本改变、对象锁定、关联动作、遮挡受保护区域、新增重叠或损失可编辑文字时整批拒绝。网页及自动排版页需要明确勾选同意转成画布，程序调用可在核查预览后传 `{allowConversion:true}`。

旧格式 `{"patches":[{"index":0,"id":"title","changes":{"size":64}}]}` 仍可人工预览、确认。它按从零开始的页序号修改，缺少版本约束，允许修改内容和样式。只使用可信来源的旧格式修改。

### 预览文字修复

选择「检查 → 预览文字修复」。默认检查本页。在「文字排版设置」中可以选择整份文稿。红框标记原位置，绿框标记候选位置。关闭「标出文字框」即可核对实际画面。多页结果可切换页码，取消勾选不想采用的页面，再一次应用。撤销会回到应用前的整份工程。

映页在本地测量每一行文字。溢出时先按原来的左侧、居中、底边等对齐位置扩框。越界时尝试移回页内。文字重叠时优先固定图层顺序靠前的文字，尝试在原有阅读顺序上留出间隔。只改独立画布文字的坐标和尺寸，保留内容、字号和原有格式。新增低对比度风险会撤回该页建议。无法安全处理的位置会列入人工复核清单。

组合、母版、数据绑定、动画、链接、叠字和特殊排版会保留。可以给刻意叠放的文字加 `allowOverlap:true`，或给需要延伸到页面外的文字加 `bleed:true`。网页和自动排版页请在源代码中修改，或自行转为自由画布后再检查。

~~~js
const p = Yingye.getProject()
const result = await Yingye.suggestLayout(p, {
  pages: [0, 2], margin: 24, gap: 12, maxMove: 48, maxChanges: 40
})
console.table(result.pages.map(({index, before, after}) => ({index, before, after})))
console.table(result.rejected)
if (result.proposal.patches.length) {
  const preview = await Yingye.previewRevision(p, result.proposal)
  console.table(preview.changes)
  // 确认后对当前版本应用。接口返回副本，原工程不变。
  const next = await Yingye.applyRevision(Yingye.getProject(), result.proposal)
}
~~~

浏览器接口默认按页序处理全稿，`pages` 从 0 开始。默认页边距 `margin` 为 0，重叠避让时的间隔 `gap` 为 8 像素。`maxMove` 限制对齐锚点额外的移动距离，默认 64 像素。设为 0 可以只尝试原位扩框。每批 `maxChanges` 最多且默认 512 个对象。问题数只统计文字框溢出、越界、边距和文字间重叠。请结合预览判断设计意图。

命令行的页码从 1 开始。以下命令生成可粘贴到「AI 设计 → 局部修改」的建议。若还要查看各页前后计数和跳过原因，加 `--layout-report`，取输出的 `proposal` 字段提交。空的 `patches` 无需提交。

~~~sh
npm run plan -- source.json --suggest-layout --pages=1,3 --margin=24 --gap=12 --max-move=48 --max-changes=40 --out=.build/suggestions.json
~~~

## 交互网页与 PowerPoint 加载项

### 在一份文稿里放多个网页

1. 在「更多插入工具 → 交互网页」中选择本地 HTML，或分别填写 HTML、CSS 和 JavaScript。也可以选择「单摆实验示例」。只预览自己信任的代码。
2. 点击「运行预览」，操作网页，截取需要的封面或选择本地图片。插入后可双击编辑。在同一页继续插入其他网页，分别调整位置和大小。
3. 点击「放映」，在每个区域点「启动交互」。在映页中切页或停止交互会释放网页实例，重新启动时恢复初值。需要频繁点按的页面可设置 `advanceOnClick: false`，用方向键或翻页按钮继续。

普通 `article` 用于排版。需要运行脚本的区域请单独用 `webview`，标题和图例可以保留为原生文本。下面的 JSON 可直接粘贴到「AI 设计」。

~~~json
{"name":"计数实验","slides":[{"type":"canvas","title":"点击计数","advanceOnClick":false,"layers":[
  {"type":"webview","id":"counter","name":"计数器","x":180,"y":140,"w":920,"h":440,
   "html":"<button>0</button>",
   "css":"body{display:grid;place-items:center;height:100vh;background:#102d43}button{font-size:80px;padding:20px 60px}",
   "javascript":"const b=document.querySelector('button'); b.onclick=()=>b.textContent=Number(b.textContent)+1"}
]}]}
~~~

本地代码可包含内联 HTML、CSS、JavaScript、SVG 和 Canvas，`poster` 可指定本地图片资源。网页在单独的沙盒中运行，需自带图片、字体、脚本等资源。外部脚本、远程数据请求及嵌套网页受限。不要把私钥或口令写进文稿。放映时网页显示在普通画面上方，建议给每个网页留出独立区域。PowerPoint 交互导出要求网页位于画布顶层，且没有旋转、翻转或矩阵变换。

### 导入带素材的本地网页

打开「交互网页」，点击「选择文件夹」或「打开 HTML 或 ZIP」。网站有多个页面时可在「入口文件」切换，默认优先根目录的 index.html。一个网页图层对应一个入口。切换入口会重新生成代码，手动改写代码后入口选择器会收起。要并排演示两个页面，请分别插入两个图层。

- 选择构建完成的静态网页目录。入口、样式表和脚本使用 UTF-8，文件名区分大小写。支持本地 CSS 的 @import 和 url()、图片的 srcset、独立 JS、SVG 图片、字体和常用音视频。相对路径从引用它的文件开始解析。以 / 开头的路径从网页包根目录解析。
- 仅打包明确引用的文件。导入时不会运行网页或下载外部依赖。缺文件时会提示引用位置，保留编辑框内的原代码。请检查资源清单，勿将私有信息打包进文稿。单个 ZIP 最大 64 MiB，单个网页的资源读取和打包各限 24 MiB，重复内嵌也计入预算。
- 原生 ES 模块支持 `<script type="module" src="js/main.js">` 或内联入口。使用带扩展名的相对路径，例如 `import { draw } from "./plot.mjs"`。静态 import、再导出及 `new URL("../image.svg", import.meta.url)` 会一同打包。共享模块在每个网页实例里初始化一次。运行时需要支持导入映射的浏览器或 WebView。
- 入口最多引用 256 个模块，依赖链最多 64 层。动态 import、循环、包名、自定义 importmap、外部脚本模块及带查询参数的模块路径会报错。需要这些能力时可先用项目自己的构建工具生成静态目录。动态拼接的文件名、依赖网络的 fetch、嵌套网页、服务端程序和跨页导航不会自动转换。普通外链脚本转为内联代码，带 defer 的经典脚本移到文档末尾，异步加载时序可能有变化。预览通过后再导出。
- 导出交互 HTML 或交互 PPTX 后，无需保留原网页文件夹。Windows 仍用同一份两文件启动包。普通 PPTX 只带封面。命令行导入不会自动运行脚本截图，需要自选封面时请在编辑器里操作。

### 使用互联网网址

选择「更多插入工具 → 交互网页 → 在线网址」。如果网站提供「嵌入」按钮，把嵌入代码中 `iframe` 的 `src` 地址填入网址框。填写完整的公开 HTTPS 地址，点击「运行预览」确认该网站允许嵌入。在线页面请用本地图片作为封面。下面是 [PhET 中文钟摆实验](https://phet.colorado.edu/zh_CN/simulations/pendulum-lab)对应的图层。

~~~json
{"type":"webview","id":"lab","name":"PhET 钟摆实验","x":40,"y":108,"w":812,"h":524,
 "url":"https://phet.colorado.edu/sims/html/pendulum-lab/latest/pendulum-lab_all.html?locale=zh_CN"}
~~~

- 用 `url` 时省略 `html`、`css` 和 `javascript`。文稿保留网址，网页内容由原网站提供，可能随时间变化。请勿分享带访问令牌、口令或敏感查询参数的网址。
- 打开工程、截取缩略图或导出时不会访问目标网站。预览或放映时，核对域名再点击「载入网页」。网页下方可重试、返回封面或查看「无法显示？」。断网时不请求目标网站。重试和返回封面只影响当前网页。加载项本身仍需要访问播放器与 Office.js。
- 使用[网页嵌入策略](https://developer.mozilla.org/zh-CN/docs/Web/HTTP/Reference/Headers/X-Frame-Options)或 [frame-ancestors](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors) 限制来源的网站可能拒绝显示。沙盒也限制登录、存储、表单与弹窗。请优先使用站方支持的嵌入地址。在线网页与本地网页可同页展示，两者独立操作。

### 在新电脑上试放映

导出时默认选择「新电脑」。把 ZIP 解压到本地，保留同目录的两个文件。需要支持并允许[内容加载项](https://learn.microsoft.com/zh-cn/office/dev/add-ins/design/content-add-ins)的 Windows 桌面版 Microsoft PowerPoint。

- **Start-Windows.cmd** 是多份文稿共用的播放器。双击启动。如果没有 Node.js 22 或更新版及 npm，可在确认后下载[官方便携版](https://nodejs.org/en/download/archive/v22.24.0)。脚本校验 SHA-256，把运行环境放在当前用户目录，不修改系统 PATH。
- **slides.pptx** 保存原生对象、每个网页的源码或网址以及兼容封面。无需附带 HTML 或 JSON。启动器优先打开 slides.pptx。改名后，若同目录只有一份 PPTX，就自动打开该文件。多份文稿时输入序号选择，或直接回车后在 PowerPoint 中打开。Office 锁文件不参与选择。

第一次按提示确认后，启动器通过 npm 调用微软的开发工具安装本机 HTTPS 开发证书、注册测试加载项，并把清单保存在 `%LOCALAPPDATA%\Yingye\PowerPoint`。只在允许这些操作的电脑上使用，需要能访问微软 Office.js。放映时保留启动器窗口。看到「启动交互」后即可操作。若只看到封面或加载错误，请确认使用了交互版文稿、播放器仍在运行，且 PowerPoint 允许加载项。组织限制侧载时，请联系管理员部署加载项，或导出离线交互 HTML。

所有网页共用 `https://localhost:3000/index.html`。服务仅监听本机回环地址，提供通用播放器及图标。每个网页对象独立保存自己的 [Office 设置](https://learn.microsoft.com/en-us/office/dev/add-ins/develop/persisting-add-in-state-and-settings)。同页、跨页和多份文稿都可共用这个端口。已有播放器运行时，可直接打开后续的交互 PPTX。其他程序占用 3000 端口时请先处理端口冲突。

结束放映后在启动窗口按 Ctrl+C。下次启动按回车继续，或输入 Y 重新配置。检测到本机开发证书过期时会提示重新配置。需要注销时先停止播放器，再启动并输入 U。开发证书可能被其他项目共用。确认无需保留后，可在有 npm 的终端中运行 `npx office-addin-dev-certs uninstall`。

### 启动诊断

在解压目录打开 PowerShell，运行 `.\Start-Windows.cmd --diagnose`。此模式不安装软件、不更改配置、不打开演示。未找到运行环境时返回 `RUNTIME_MISSING`。运行环境可用时输出一份 JSON 报告，退出码 0 表示本地检查通过，2 表示需要处理问题。

| 报告代码 | 处理方法 |
| --- | --- |
| `CERT_MISSING`、`CERT_EXPIRED`、`CERT_INVALID` | 缺少证书、过期或本机密钥不匹配。获准后重新配置。遇到 `CERT_FUTURE` 先检查系统时间 |
| `MANIFEST_MISSING`、`MANIFEST_STALE` | 缺少本地清单或内容与当前播放器不匹配，停止自己的旧播放器后重新配置 |
| `PORT_FREE`、`REUSABLE` | 可启动，或可复用当前播放器。复用前核对本机 HTTPS 服务的播放器和运行库 |
| `PORT_BUSY`、`PERMISSION` | 端口已被占用或系统拒绝访问。检查自己的启动器窗口和当前用户权限。诊断不会停止其他程序 |

本地检查无法确认 Office 注册是否生效、组织策略能否放行或 Office.js 是否可达，这些字段保留为未验证。若加载项已显示错误码，`OFFICE_JS` 指向 Office.js 连接，`OFFICE_SETTINGS` 指向读取权限，`NO_WEB_DATA` 或 `WEB_DATA` 指向网页数据缺失或损坏。可重新导出交互 PPTX，或直接使用交互 HTML。本地清单注册失败会尝试恢复原文件，注销失败则保留配置以便重试。

### 验收与部署

- `npm run demo:multi-web` 在 `dist/MultiWeb/Minimal/` 生成两文件示例。第一页把左侧调至 6 Hz，右侧初相位应保持 30°。只暂停左侧，右侧的光点应继续运动。用方向键到第二页，点「启动交互」，拖动摆球。
- `npm run demo:pendulum` 在 `dist/Pendulum/Minimal/` 生成单页实验。复位后从地球切换至月球，理论周期应从 2.041 秒变为 5.022 秒。把摆长从 1 米缩短到 0.25 米，周期应减半。
- `npm run demo:online` 在 `dist/Online/Minimal/` 生成联网示例。先退出旧版本的播放器。左侧载入 PhET 中文钟摆实验，选择「入门」并拖动摆球。右侧启动文稿内的计算器，设置相同的星球和摆长。地球上摆长 0.70 米时，小角近似周期为 1.678 秒。
- 在映页中打开交互 PPTX 可以恢复网页源代码或在线网址。普通 PPTX、PDF 和静态阅览版保留网页封面。交互 HTML 可直接在浏览器内运行，无需加载项和本机端口。
- 组织使用可选 Microsoft 365 管理中心集中部署或 Windows 受信任共享目录。指定播放器 HTTPS 目录，按部署包说明发布 `web/` 并安装 `manifest.xml`，无需把文稿放在网站上。其他系统请参考[微软侧载指南](https://learn.microsoft.com/zh-cn/office/dev/add-ins/testing/test-debug-office-add-ins)。

## 工程与导出

- 工程包括 name、slides 及可选的 assets、design、components、fonts、master、mode。每页可用 notes 写讲稿。自动排版沿用 cover、story、focus、chart、end。HTML 页保存 html，自由画布页使用 type 为 canvas 和从底到顶的 layers。
- 所有图层使用数值 x、y、w、h，尺寸为正数。推荐显式指定页内唯一 id。rotate 单位为度，opacity 为 0 到 1，颜色使用 #RRGGBB。group 的 children 相对于内部坐标 viewW、viewH。路径使用 SVG 的 d。图片 src 引用 assets 中的 Data URL 键，或直接填写完整 Data URL。
- design.tokens 可定义命名值，用 $名称 引用。design.styles 可用 style 名复用。components 每项包含 w、h、layers，通过 type 为 use 的图层指定 component 实例化。master 是共享图层数组，单页可设 master 为 false。含动画、图表或媒体的母版按页展开。
- 单个效果使用 animation，多个效果使用 animations 数组。type 支持 appear、fade、rise、left、zoom、wipe、move、spin、scale、fadeOut、wipeOut、hide。可用 order 控制跨对象顺序。网页输入用 data-effects 传入 JSON 数组。trigger 可填 click、with、after。delay、duration 和自动翻页停留 advance 的单位为毫秒。页面 transition 支持 none、fade、push、wipe、morph。映页会按[微软平滑切换说明](https://support.microsoft.com/zh-cn/powerpoint/morph-transition-tips-and-tricks)使用 !! 名称匹配，并给不支持该扩展的阅读器写入淡入备选。
- 智能平衡 balanced 保留文字、组合、路径、形状、渐变、阴影、图片裁剪、图表及其工作簿、表格、部分数学公式和 GLB 模型。倾斜形状可转换为路径。复杂透视、组合裁剪、混合和背景模糊可能仅将相关对象或组转为图片。编辑优先 edit 会舍弃无法映射的效果。视觉优先 visual 还可能将径向渐变、模糊、艺术字和图表转为图片。可用单层 exportAs 指定 native 或 image。
- 检查报告按末级对象计数。原生图片可替换、移动和重新裁剪，图片内部的像素无法单独编辑。原始文件会随裁剪图嵌入，请预先移除不希望他人恢复的内容。GLB 另附静态预览，浏览器旋转需要 WebGL。公式只支持分式、根式、上下标和部分希腊字母等常用语法。
- 字体优先用播放电脑已有的字体。可载入 TTF、OTF、WOFF 和 WOFF2 预览。检查面板可为通过嵌入标记检查的静态 TTF 或 OTF 勾选嵌入，采用[字体部件](https://learn.microsoft.com/en-us/openspecs/office_standards/ms-oi29500/ea097c57-5794-4624-b08e-017b47051b1d)及 [EOT](https://www.w3.org/submissions/EOT/) 格式保存完整文件。映页可从 PPTX 恢复由本引擎写出的未压缩完整字库，并核对字体名称、字形、嵌入标记与浏览器解码结果。子集、同名字体的多种字形、受限字体和无法识别的部件保留文字与字体名称，并在导入时提示。工程 JSON 包含导入字体，请自行确认分享授权。字体替换、播放器版本与渲染差异会影响文字位置、渐变、动效和模型显示，正式放映前请在目标设备检查。

## 组件与母版

将下面的 JSON 导入「AI 设计」，选中左侧卡片，在「设计 → 只改这个实例」中改文案。点「编辑共享设计」修改 `brand` 的值，观察两张卡同时换色。取消选择后可在页面设置里修改本页母版。

~~~json
{
  "name": "共用卡片",
  "design": {
    "tokens": {"brand":"#004DCE", "ink":"$brand"},
    "styles": {"base":{"color":"$ink","size":38}, "headline":{"extends":"base","bold":true}}
  },
  "master": [{"id":"footer","type":"text","x":64,"y":646,"w":520,"h":48,"text":"团队周报","size":20}],
  "components": {
    "card": {"w":500,"h":220,"layers":[
      {"id":"plate","type":"rect","x":0,"y":0,"w":500,"h":220,"color":"#EEF4FF","radius":22},
      {"id":"title","type":"text","x":40,"y":80,"w":420,"h":66,"text":"共享标题","style":"headline"}
    ]}
  },
  "slides":[{"id":"intro","type":"canvas","layers":[
    {"id":"left","type":"use","component":"card","x":92,"y":210,"w":500,"h":220,"overrides":{"title":{"text":"第一张卡"}}},
    {"id":"right","type":"use","component":"card","x":688,"y":210,"w":500,"h":220}
  ],"masterOverrides":{"footer":{"text":"本期速览"}}}]
}
~~~

~~~js
const p = Yingye.getProject()
const next = Yingye.updateDesign(p, {
  tokens: {brand: '#BC4612'},
  styles: {base: {size: 42}},
  instances: [{slideId: 'intro', objectId: 'right', overrides: {title: {text: '第二张卡'}}}],
  masters: [{slideId: 'intro', overrides: {footer: {text: null}}}]
})
const title = Yingye.inspectDesign(next).slides[0].objects.find(o => o.objectId === 'right/title')
console.log(title.fields.color, title.fields.text)
Yingye.preview(next)
~~~

- 可用 `$名称` 引用设计变量，样式可用 `extends` 继承。优先级从低到高为父样式、当前样式、组件定义、内层实例、外层实例、本页母版覆盖。文案和链接等原样保存。实例引用组件时省略宽高会采用组件尺寸。
- 要修改实例内部的文字，请在定义中写明稳定 ID。普通组合沿用同一个 ID 范围，嵌套组件每层追加一个实例 ID。例如 `left` 内有 `tag` 组件，其标题的覆盖键为 `tag/title`，在输出对象报告中的完整 ID 为 `left/tag/title`。
- `updateDesign` 返回独立工程。变量按名称、样式和局部覆盖按字段合并。传 `components: {card: 完整定义}` 或 `master: 图层数组` 可整体替换对应定义。修改中的 `null` 表示删除该值，`overrides: null` 恢复整个实例。错误引用、循环、无效尺寸和越权修改会取消整批更新。
- 局部覆盖限于纯文字、字号、字体、颜色、位置、尺寸、透明度、描边、渐变等展示属性。不能借此改对象 ID、类型、富文本正文、代码、素材来源和动作。设计面板只保存实际改动的字段。
- 追加工程时自动给同名组件、样式和变量改名，追加的自由画布保留可复用实例。其母版转为锁定的页内对象。导出 PPTX 时有局部覆盖的母版会在对应页展开，其他符合要求的页面继续共用母版。要保留设计继承和源定义，请保存工程 JSON。

## 数据绑定与刷新

从「文件 → 数据绑定与刷新」打开。选择带表头的本地表格，或粘贴数据后点击「识别各列」。默认用第一列作为唯一行键。选择纯文字、图表或表格，指定来源并加入同步列表。逐项查看预览中的变动，再点击「应用并刷新」。可一次撤销。解除绑定后保留当前内容。使用「保存工程 JSON」保留数据来源，分享前请留意未展示的行和列也会包含在工程里。

下面的工程用同一份数据生成三种可编辑对象。代码可在映页打开后的浏览器控制台运行。

~~~js
const base = {name:'月度进度', slides:[{id:'a', type:'canvas', layers:[
  {id:'title', type:'text', x:55, y:60, w:1100, h:80, size:44, text:'月度进度'},
  {id:'chart', type:'chart', chartType:'line', x:55, y:210, w:540, h:340, size:20, data:[['初始',0]]},
  {id:'grid', type:'table', x:660, y:210, w:550, h:340, size:22, rows:[['初始']]}
]}]}
const source = Yingye.parseDataset('代号,日期,完成率,数量\n001,2026-01-01,0%,20\n002,2026-02-01,24.5%,0\n003,2026-03-01,,12')
const config = {
  datasets:{progress:source},
  bindings:[
    {dataset:'progress', slideId:'a', objectId:'title', kind:'text', row:'002', template:'{{日期}}  完成率 {{完成率}}'},
    {dataset:'progress', slideId:'a', objectId:'chart', kind:'chart', category:'日期', values:['完成率']},
    {dataset:'progress', slideId:'a', objectId:'grid', kind:'table', columns:['代号','完成率','数量'], sort:{column:'数量',order:'desc'}}
  ]
}
const preview = await Yingye.previewData(base, config)
console.table(preview.changes)
const updated = await Yingye.applyDataPreview(base, preview)
Yingye.preview(updated)
~~~

### 数据口径

- 每个数据集含 `key`、`columns`、`rows`。行是与列顺序一致的数组。列用 `{id:'完成率', type:'percent', label:'本月完成率', decimals:1}` 声明。类型可用 `text`、`number`、`percent`、`date`。显示名称和小数位可省略。日期为有效的 `YYYY-MM-DD`，百分数原值为小数，`0.245` 表示 24.5%。
- `parseDataset(text, {key, columns})` 未指定类型时按列推断，默认行键作文本，保留 `001`。在已声明的百分数列可写 `24.5%` 或 `0.245`。缺失使用 JSON 的 `null`，文本输入可用 `#N/A`。数值和日期列留空也表示缺失，文字列的空串单独保留。缺失值在文字和表格中默认显示「—」，折线图和条形图保留空点。饼图和散点图需要完整数据。
- 稳定行键必须唯一且非空，更新后按键取值。图表与表格可指定 `keys` 行键列表、`sort: {column, order: 'asc' | 'desc'}` 和 `limit`。先筛选，再稳定排序，最后截取。缺失值排在末尾。图表所有系列需要相同单位。轴范围和表格尺寸仍会检查。
- 文字可用 `row` 加 `column`，或用包含 `{{列ID}}` 的 `template`。支持前后缀 `prefix`、`suffix`、缺失标记 `missing` 与精度 `decimals`。嵌套组件内的纯文字使用完整对象 ID，刷新写入实例覆盖。更新特定表格单元格用 `kind:'cells', cells:[{r:1,c:2,row:'002',column:'完成率'}]`，目标行列从 0 开始。
- `refreshData(project, {datasets, bindings})` 直接返回新工程，原工程不变。数据集按名称替换，传入 `bindings` 时替换完整绑定列表。刷新时可以只传要更新的数据集。引用缺失、重复行键、类型变化、混用单位、预览后工程被改动时，整批拒绝。绑定的内容与数据不一致时会阻止导出。

### 不打开编辑器时批量更新

~~~bash
npm run build
npm run refresh -- 原稿.json 进度.xlsx --dataset=progress --sheet=一季度
npm run refresh -- 原稿.json 进度.xlsx 更新.json --dataset=progress --sheet=一季度 --pptx
npm run refresh -- 原稿.json 绑定更新.json 更新.json --pptx
~~~

省略输出路径时只输出将修改的对象和数量。更新 JSON 的字段与 `config` 相同。表格文件刷新已有数据集，只有一个数据集时可省略 `--dataset`。电子表格读取缓存值，不运行公式或宏。加上 `--pptx` 会在同一目录生成同名 PPTX，验证实际输出后再连同工程一起替换。工作簿保存图表数据，PowerPoint 中直接修改工作簿不会自动联动其他文字和表格。需要全稿同步时请在映页刷新。

## 浏览器接口

在离线页面上下文中通过 window.Yingye 调用。下面的脚本使用内置「矢量与动效」第一页。

~~~js
const api = window.Yingye
const p = api.getProject()
const original = api.inspectLayout(p, 0)
const next = api.patchElement(p, 0, 'title', {size: 84})
const issues = await api.review(next)
if (!issues.errors.length) api.preview(next, 0)
const png = await api.renderSlide(next, 0, {width: 1920})
const file = await api.exportPptx(next, {mode: 'balanced'})
~~~

| 方法 | 返回内容 |
|---|---|
| parse、parseSVG、importPptx | 工程或解析结果，importPptx 异步返回 project 和 warnings |
| validate、warnings、inspectLayout | 校验问题、警告、实际对象边界和类型 |
| detectOverflow、detectOverlap、checkContrast | 越界、文字相交及对比度提示，最后一项为异步 |
| getEditability、review(p, {pages:[2,0]}) | 导出方式统计与异步诊断。可按指定顺序只检查部分页面，序号从 0 开始。不传第二个参数检查整稿。沿路径排字可逐字修改，不计入可整段编辑的文字 |
| renderSlide、renderOverview | 异步 PNG Data URL |
| compareExport(p, index, actual) | 传入外部播放器实际渲染的 16∶9 PNG 或 JPEG Data URL，异步返回差异图、平均误差和改变比例 |
| patchElement、applyPatches | 返回修改后的新工程，调用 preview 可应用到编辑器 |
| suggestLayout、previewRevision、applyRevision | [生成文字修复建议](#预览文字修复)、预览或按版本应用排版修改 |
| exportPptx、feedbackBundle | 异步返回 PPTX 或诊断 ZIP 的 Blob |
| exportPptx(p, {office:{}}) | 返回交互 PPTX。未传 office 时，网页区域只保留封面 |
| exportOfficeBundle(p, options) | 本机默认返回两文件 ZIP。full 设为 true 时保留开发文件。组织部署可传 baseUrl、storeType（EXCatalog 或 FileSystem）和共享路径 store |
| exportInteractive(p) | 异步返回自带交互网页的单文件 HTML |
| importWeb(input, {entry}) | 异步打包单个 HTML File、ZIP File / Blob、文件夹 FileList 或 File 数组，返回 html、name、entry、resources、bytes、模块文件列表 modules 和依赖关系 links。第二个参数可省略 |
| webProject(input, {entry}) | 输入同上，异步生成全页交互的单页工程。默认单击空白不换页 |
| appendProject(base, extra)、toCanvas(p, index) | 合并工程，或把指定页解析为自由画布 |
| wordArt、wordArtNames、warpNames | 预设样式及名称表，wordArt('neon', 96) 返回普通文字属性 |
| textStacks(p, index)、replaceStack(p, index, id, text) | 检测整组叠字，或生成局部修改过的新工程 |
| frameCrop、panorama、poseModel、waveform | 计算取景、生成系列页、[重绘三维姿态与高清预览](#三维模型的预览分辨率)、从音频提取矢量波形 |
| loadModel、bakeModel、restoreModel | 读取本地 GLB、[自动烘焙光照](#自动烘焙光照)、使用工程内的原始 GLB 恢复材质 |
| parseData(text, {chart:true}) | 解析图表数据。省略第二个参数可解析表格 |
| parseData(text, {chart:true, gaps:true}) | 空白和缺数标记转为 null，适用于柱状、横向条形和折线图。默认严格校验 |
| readSpreadsheet(file, {sheet}) | 异步读取本地文件，返回 text、sheets 和当前 sheet。XLSX 或 HTML 默认选择首表，sheet 可用名称或从 1 开始的序号，同名优先 |
| parseStatistics(text, options) | 读取文本或二维数组，返回标题、来源、备注、排序后的 labels、series 和缺失值数量 missing。orientation 可选 auto、rows 或 columns，order 可选 auto 或 source |
| statisticsProject(text, options) | 生成可直接预览和导出的工程。除解析选项外，可指定 title、source、chartType（auto、line、bar、horizontal）、output（both、chart、table） |
| fontReport(p) | 列出字体、页码、本机探测情况、回退候选和嵌入选择 |
| motionPlan、createTimeline、renderFrame | 动画顺序、可定位时间轴和指定时刻的静帧 |
| exportCaptions | 根据讲稿或校订时间生成 SRT、VTT 字符串，参数为工程、格式和时间轴选项 |
| exportMovie、exportPdf、exportViewer | WebM、PDF 和单文件静态阅览版，均异步返回 Blob |
| viewerData(p, options) | 逐页 JPEG、检索文本及跳转多边形，显式设置 notes 为 true 才带讲稿 |
| createTrials(p, index, actual, {limit:3}) | 由实测截图生成静态对照工程和候选说明，limit 可取 1 至 12 |
| compareDeck(p, images, options) | 异步逐页比较，返回 pages 及全稿平均 mae、changedRatio。按需设置 includeDiff 为 true |
| refineExport(p, renderer, options) | 对照导出并整稿复测，异步返回 project、PPTX blob 和 report |
| compareTrials(trials, images) | 按对照稿页序传入全部截图 Data URL，得到逐页结果、最低误差项及可选修改指令 |

时间轴参数均使用毫秒。draw 适合纯图形同步预览，有视频时使用异步 seek 或 frame。用完调用 dispose 释放音视频与模型资源。

~~~js
const reel = await Yingye.createTimeline(Yingye.getProject(), {
  width: 1280, hold: 1800, clickDelay: 600, mediaMode: 'all'
})
try {
  console.table(reel.chapters)
  const url = await reel.frame(reel.duration / 2)
  console.log(url.slice(0, 30))
} finally {
  reel.dispose()
}
~~~

compareExport 把实际截图缩放至 1280 × 720。mae 为 RGB 绝对差均值，范围 0 至 255。meanError 为其除以 255 后的结果。单像素三通道平均绝对差大于 threshold 时算作变化，默认阈值为 28。regions 和 objects 分别定位网格与对象，suggestions 给出可调用 applyPatches 的候选。多层重叠时应分别试验。

~~~js
const p = Yingye.getProject()
const trial = await Yingye.createTrials(p, 2, actualScreenshot)
const pptx = await Yingye.exportPptx(trial.project)
// 用相同的目标播放器渲染对照稿，将每页截图按顺序读入 imageURLs。
const result = await Yingye.compareTrials(trial, imageURLs)
console.table(result.results)
if (result.patches.length) {
  const candidate = Yingye.applyPatches(p, result.patches)
  console.log(Yingye.getEditability(candidate).text)
}
~~~


### 接入放映软件做整稿复测

在已登录的 Windows 桌面和装有 PowerPoint 的电脑上，可从源码目录运行以下命令。只处理自己信任的本地 16∶9 PPTX。脚本使用 [Presentations.Open](https://learn.microsoft.com/en-us/office/vba/api/powerpoint.presentations.open) 打开无标题的只读副本，通过 [Slide.Export](https://learn.microsoft.com/en-us/office/vba/api/powerpoint.slide.export) 导出 1280 × 720 静态图。可加 `--roundtrip` 调用 [SaveCopyAs](https://learn.microsoft.com/en-us/office/vba/api/powerpoint.presentation.savecopyas) 并重新打开副本。脚本遵循系统的执行策略，不会为运行自动调整策略。

~~~sh
npm run demo:triggers
npm run capture -- dist/Triggers/Triggers.pptx .build/powerpoint --roundtrip
npm run plan -- dist/Triggers/Triggers.json --verify=dist/Triggers/Triggers.pptx --evidence=.build/powerpoint/manifest.json --out=.build/checked.json
npm run proof -- dist/Triggers/Triggers.json .build/desktop-proof --powerpoint
~~~

采集命令需要新目录或空目录。清单记录文稿指纹、软件版本、桌面环境、字体集合摘要、幻灯片编号、动画序列数量和每页 PNG 的摘要。另存后的图在 `reopened/`，请与原始图分别核对。缺少 Windows 会返回 `HOST_NOT_RUN`。取图校验通过不代表放映实测，需按[方案附录 D 的验收用例](upgrade-plan.md)检查点击、重复进入、正常放映和保存重开。此脚本在 Linux 上仅验证过语法和缺少宿主时的处理。

不指定 `--powerpoint` 时，`proof` 使用本机 LibreOffice Impress 和 Poppler。两种自动采集都会保留 `capture/manifest.json` 及与原始文稿绑定的 PNG。指定 `--screens=已有截图目录` 时只做人工参考比较，标记为 `UNVERIFIED_IMAGES`，不能驱动自动修正。若需要自动对照，再加 `--refine`。

### 原生文字框复测

~~~sh
npm run plan -- source.json --suggest-layout --out=.build/suggestions.json
npm run proof -- source.json .build/layout --refine-layout
~~~

第一条只给建议。第二条会在真实渲染器中复测并保留原稿，Windows 可再加 `--powerpoint`。该模式只处理独立画布上已检测到溢出的文字框，扩框时保留对齐位置，再依据目标软件的实际截图测试各方向不超过 6 像素的校正。每页每轮最多采用一项，整份文稿最多复测两轮。自动转图另由 `--refine` 控制，两者互斥。

修改必须保留正文、字号和可编辑性，改善实际整页与局部误差，其他区域和页面不得退化。证据不符、中断或未经改善的候选会回退。报告保留原始目标作为比较基准。只有被采纳的修改才输出 `verified.json`、`verified.pptx` 和对应采集清单。不同软件的文字测量可能不同，请使用交付环境的结果。

浏览器可用 `Yingye.suggestLayout(p)` 获得 `proposal` 和 `rejected`。将 `proposal` 传给版本校验接口可人工预览。自动复测 `Yingye.refineLayout(p, renderer, options)` 总是需要有来源的采集清单。传入 `options.proposal` 时只测试该批修改，不再额外试探位移。

### 渲染器接口

有整稿截图时先调用 `Yingye.compareDeck(p, images)`。images 为按页序排列的 PNG 或 JPEG Data URL 数组，也可以传 `{count, read: async index => dataURL}` 逐页读取。页码 index 从 0 开始。请提供完整的 16∶9 页面，避免工具栏、黑边和动画中间帧。

若能程序化驱动放映软件，传给 refineExport 的 renderer 函数会收到 PPTX Blob 和 `{pass, phase, count, index}`。它要用同一软件和设置把文稿渲染为截图并按上面的格式返回。pass 从 0 开始。phase 依次可能为 baseline（原始文件）、trial（指定 index 页的静态对照稿）和 verify（改动后的整稿）。每一轮都要返回该轮全部 count 页。

~~~js
const {project, blob, report} = await Yingye.refineExport(p, renderer, {
  limit: 4, maxChanges: 2, threshold: 28, minGain: 0.02
})
console.table(report.patches)
console.log(report.before.mae, report.after.mae, report.textAfter)
~~~

- 自动复测时，`objects` 中的 `sources` 指向输入网页节点。`overlaps` 表示共享差异像素的候选外框，`confidence` 会标记差异很小、归因不唯一或可单独对照。重叠区域只建议人工检查。受保护对象和按钮不自动转图。命令行会核对采集文件与同一渲染环境。自定义渲染器可传 `requireEvidence:true` 并随图提供相同结构的 `evidence`。基准取图失败会报错，对照或复测时中断则返回原始 Blob 和拒绝原因。
- 每页只试验有明显差异的可编辑艺术字。保留普通正文、已锁定对象、母版和指定导出方式的文字。「编辑优先」模式只比较。limit 默认取 3 和最高分并列对象数的较大值，上限为 12。
- 每页至多将一个对象按图片导出。maxChanges 限制整稿总数，默认为页数，设 0 只比较。minGain 指单页 RGB 平均误差至少降低的绝对值，误差必须严格下降，变化像素比例也不能上升。
- 最后以实际整稿复测。未改页退化则退回初始文件，未通过的改动会撤回，剩余改动最多再复测一次。report.trials、rejected 和 patches 记录对照结果、撤回原因和最终采用的设置。
- 原始工程不变。修改网页或模板页时，工程副本中对应页面会转换成画布图层。转图的对象在 PPTX 中失去文字编辑能力，在工程里仍可改字和撤销导出设置。静态截图无法证明动效和交互正常，请在目标播放器试放。

## 源码构建与验收

用 Node.js 22 构建。命令行导出和浏览器回归需要 Chrome 或 Chromium，可设置环境变量 CHROME 指向可执行文件。没有浏览器时可先运行 npx playwright-core install chromium。媒体播放回归需要浏览器支持 H.264。首次安装依赖需要网络，编辑器运行及导出均可离线。

~~~sh
npm ci
npm run build
npm test
npm run export -- 工程.json 成品.pptx --png --pdf --viewer
npm run export -- 交互工程.json 兼容版.pptx --interactive --office
npm run export -- ./site 课堂.pptx --web --live --office --interactive
npm run export -- 课件.zip 电路.pptx --web --entry=experiments/circuit.html --live
npm run export -- 统计表.csv 统计汇报.pptx --stats --orientation=rows --chart=line
npm run export -- 统计表.xlsx 明细.pptx --stats --sheet=年度数据 --output=table
npm run export -- 公报.html 第二张表.pptx --stats --sheet=2
npm run film -- 工程.json 演示.mp4 1920 30 --media=all --hold=2000 --click-delay=600
node build.cjs --project 工程.json 独立演示.html
npm run release
~~~

加 `--stats` 时，输入为统计表。可加 `--sheet=表名`、`--orientation=columns`、`--order=source`、`--title=标题`、`--source=来源`、`--chart=bar` 和 `--output=chart`。各参数取值与浏览器接口一致。

加 `--web` 时，输入为本地网页文件夹、ZIP 或单个 HTML。可用 `--entry=相对路径` 选定入口。加 `--live` 时主输出文件为交互 PPTX，播放需要已配置的播放器。

命令行导出也接受由 article 组成的 HTML 片段。除 PPTX 外会生成同名总览 PNG 和 review.json，--png 另存逐页 1920 × 1080 预览。--pdf 和 --viewer 另存静态 PDF 及阅览 HTML。--interactive 另存单文件交互 HTML。含网页时，--office 另存含交互 PPTX 和启动器的 ZIP。MP4 需要支持 libx264 和 AAC 的 FFmpeg，可用 FFMPEG 指定可执行文件。帧宽为 32 的倍数，帧率取 1 至 60 的整数。媒体策略为 auto、all 或 poster，默认 auto。独立演示包含编辑器、指定工程和该工程用到的内置素材。「文件 → 恢复初始演示」可重新载入初始内容。release 默认写入 .build/release。

npm test 会在 .build/test 生成实际演示、截图和独立工程测试样本。可选用 .NET 8 及 Microsoft Open XML SDK 校验 Office 2019 文件结构。此项不替代真实 PowerPoint 播放测试。

~~~sh
dotnet run --project tests/openxml -- .build/test/*.pptx
dotnet run --project tests/openxml -- --workbooks .build/test/statistics/*.pptx
~~~

## 源码导航

| 模块 | 入口 |
| --- | --- |
| 场景、网页布局与绘制 | [scene.js](../src/scene.js)、[web.js](../src/web.js)、[vector.js](../src/vector.js)、[canvas.js](../src/canvas.js) |
| PowerPoint 导入与导出 | [import.js](../src/import.js)、[native.js](../src/native.js)、[motion.js](../src/motion.js)、[fonts.js](../src/fonts.js) |
| 交互网页 | [网页打包](../src/web-package.js)、[web-editor.js](../src/web-editor.js)、[web-runtime.js](../src/web-runtime.js)、[office.js](../src/office.js)、[启动器](../scripts/office-launch.cmd)、[多网页测试](../tests/webview.cjs)、[导入测试](../tests/web-package.cjs) |
| 文字、公式、表格与图表 | [art-text.js](../src/art-text.js)、[math.js](../src/math.js)、[data.js](../src/data.js) |
| 统计汇报 | [工作表读取](../src/spreadsheet.js)、[数据识别](../src/statistics.js)、[页面生成](../src/statistics-pages.js)、[交互界面](../src/statistics-editor.js)、[测试](../tests/statistics.cjs) |
| 图片与模型 | [picture.js](../src/picture.js)、[poses.js](../src/poses.js)、[model-view.js](../src/model-view.js) |
| 三维光照烘焙 | [浏览器接口](../src/model-lighting.js)、[网格展开](../src/atlas-worker.js)、[光照和材质](../src/model-bake.js)、[对比窗口](../src/bake-editor.js)、[命令行](../scripts/bake.cjs)、[回归测试](../tests/bake.cjs) |
| 编辑器 | [studio.html](../src/studio.html)、[studio.js](../src/studio.js)、[editor.js](../src/editor.js)、[controls.js](../src/controls.js) |
| 时间轴、媒体与放映 | [timeline.js](../src/timeline.js)、[media.js](../src/media.js)、[play.js](../src/play.js) |
| 阅读稿 | [pdf.js](../src/pdf.js)、[viewer.js](../src/viewer.js) |
| 浏览器接口与测试 | [qa.js](../src/qa.js)、[examples.js](../src/examples.js)、[studio.cjs](../tests/studio.cjs) |
