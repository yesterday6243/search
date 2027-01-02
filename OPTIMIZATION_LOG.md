# Optimization Log

## Usage Rule
- 每次开始修复/优化前，先快速检查本文件，避免同类问题回归。
- 每次完成修复/优化后，追加一条记录，写明：
  - 现象
  - 根因
  - 处理方案
  - 涉及文件

## Recent Records

### 2027-01-02 - 减轻滚轮起步时的跳动
- 现象与原因：上一版在滚轮事件里直接移动至少 28% 的距离，缓出阶段初始速度又最高，滚动一格时先跳再减速。
- 处理方案：取消同步跳步，分格滚轮每次按 150ms 曲线从静止起步，约 1/3 处速度最高，随后减速。同向输入叠加尚未完成的位移，每帧只写一次滚动位置；反向从实际位置重新起步。保留精细输入、触摸和减少动态效果模式的原有处理。
- 验证：本机无头 Chrome 模拟 300 张卡片，单次输入 120px 的首个非零采样由 34px 降至约 2px，三次连续输入累计 360px。反向、点击打断、顶部滚轮、精细输入与减少动态效果检查通过。禁用淡出后快速滚动采样 99 帧，未检测到越界像素。
- 涉及文件：`public/js/tag-board.js`。

### 2026-12-28 - 缩短滚轮响应时间并减少标签图标合成图层
- 现象与原因：分格滚轮要等动画帧才开始移动，指数衰减尾段过长。原版图标的背面隐藏样式叠加逐卡淡出，在本机 Chrome 产生了大量合成图层。
- 处理方案：仅对 `.tile-icon img` 恢复 `backface-visibility: visible`。滚轮事件中立即移动至少 28% 的剩余距离，最多留 96px 给 90ms 的三次缓出。反向时从实际位置重新起算，按下鼠标立即停止。保留原生触摸、精细输入、吸顶和标签渐隐。
- 验证：本机无头 Chrome 模拟 300 张卡片，图层数从 1228 降至 328；三次独立的 120px 滚轮输入，事件内即写入约 34px，滚动位置到达目标耗时由 182–191ms 缩短至 79–83ms（不是屏幕显示延迟）。另测连续输入、反向、中断、减少动态效果、拖动排序和分类收起。
- 涉及文件：`public/styles.css`、`public/js/tag-board.js`。

### 2026-12-28 - 试调滚轮阻尼、搜索框柔性停靠和标签渐隐
- 现象与原因：分格滚轮输入会逐段跳动，搜索框原来跟随滚动线性移动，到吸顶位置速度突然归零，标签透明度也以恒定速度变化。
- 滚轮：对识别出的分格输入累计目标距离，以 34ms 为时间常数按帧间隔衰减，剩余不到 0.75px 时停下。反向从当前位置重算，点击、按键和拖动中断余量。设备类型只能根据输入特征估计；细小或横向输入及随后的 160ms 优先使用原生滚动，触摸和减少动态效果模式不加阻尼。
- 停靠与淡出：支持滚动时间轴时，前 75% 位移与滚动同步，最后 25% 位移用 37.5% 行程减速到零；反向沿原曲线展开。原生与兼容路径的淡出改为 S 形曲线，保留原裁剪线和淡出范围。
- 验证：本机 Chrome 模拟 300 张卡片交替测试两种曲线，每种 2×144 帧，超过 25ms 的帧各 31 次、布局次数均为 0（直接改变滚动位置，仅对比曲线）。单独快速滚轮测试关闭淡出采集 209 帧，未发现越界。另测滚轮累计、反向、触摸模拟、短列表及拖动换位。
- 涉及文件：`public/styles.css`、`public/js/main.js`、`public/js/tag-board.js`。

### 2026-12-28 - 快速滚动时防止标签穿过搜索框
- 现象与原因：标签原本随整个页面滚动，只靠每张卡片的淡出动画隐藏；快速滚动跳过淡出区时，没有容器边界阻止标签露到吸顶搜索框上方。
- 裁剪边界：由 `.tag-stage` 代替整页滚动，使用 `position: fixed` 和 `overflow: hidden auto`。上沿 `--tag-viewport-top` 等于吸顶位置加实际搜索框高度（移动端使用紧凑高度）再加 2px。即使关闭淡出，浏览器也会裁掉越界内容。没有叠加蒙版，也不逐帧修改 `clip-path`。
- 搜索框联动：通过 `.layout` 的 `timeline-scope` 共享 `--tag-scroll`。前 `--search-travel` 像素的滚动将搜索框从初始偏移移到 0，再继续滚动时搜索框保持不动。短列表没有滚动空间时，基础样式保留初始偏移。
- 淡出与性能：卡片通过 `view()` 在滚动区上沿的最后 34px（窄屏 30px）只改变 `opacity`。原生路径不逐帧测量卡片，仅交互时检查目标是否已透明。缺少滚动动画支持时用 `requestAnimationFrame` 合并更新，并在可用时用 `IntersectionObserver` 限制测量范围。
- 交互坐标：拖动槽位缓存和命中判断均用视口坐标加 `tagStage.scrollTop`，不再读 `window.scrollY`。边缘自动滚动、分类收起占位及弹窗锁定也使用同一滚动区；顶部滚轮和键盘翻页转发到该区域。
- 性能：本机无头 Chrome，1564×1000、300 张模拟卡片，预热后两轮各 144 个滚动帧。改动前后均未触发布局，帧间隔超过 25ms 的次数从 16 降至 6。仅代表本次本机样本。
- 验证：禁用淡出后，用高对比卡片在 5 组尺寸/高度共 20 个位置及 51 帧快速滚轮采样中检查，未发现越界像素。另测手机触摸、短列表、展开收起、拖动排序、自动滚动、删除取消、键盘及兼容路径。项目测试 7 项通过。
- 涉及文件：`public/styles.css`、`public/js/state.js`、`public/js/main.js`、`public/js/tag-board.js`、`public/js/drag.js`。

### 2026-12-26 - 调整放置区反馈、删除流程和编辑图标
- 现象与根因：实色操作块与首页不一致；操作松手复用了排序回弹；编辑预览只限定容器，原尺寸图片被裁切。
- 处理方案：顶部使用透明虚线区，命中后缩隐卡片并高亮，移出恢复。删除确认前保持空位，默认聚焦取消，支持 Esc。确认后常规列表滑动补位并提示，筛选列表重新计算结果。预览图片按比例完整居中。
- 验证：Chrome 1434px（300 张）和 390px（39 张）模拟数据验证拖入移出、编辑、取消和确认删除，检查 256px 图标及反馈截图。项目测试 7 项通过。
- 涉及文件：`public/styles.css`、`public/settings-themes.css`、`public/js/drag.js`、`public/js/dialogs.js`、`public/js/main.js`。

### 2026-12-26 - 首页拖动标签编辑与删除
- 现象与原因：首页拖动只处理排序和跨分类移动，修改或删除单个标签需要进入设置。
- 处理方案：单卡拖动时显示顶部编辑、删除区，按卡片中心判定。命中后撤销预排序，编辑复用添加弹窗并保留 ID 和位置，删除需再次确认。分类拖动不显示操作区。
- 验证：Chrome 模拟数据下，1434px（300 张）和 390px（39 张）均通过编辑、顺序保持、取消删除和确认删除检查。
- 涉及文件：`public/index.html`、`public/styles.css`、`public/js/drag.js`、`public/js/quick-add.js`。

### 2026-12-26 - 修复设置第 4 页切第 5 页时闪空
- 现象：从搜索历史切换到标签分类时，标题、侧栏和正文有时短暂消失，部分按钮仍可见。
- 排查：页面切换同步完成，未发现淡出逻辑。闪空表现与外壳的背景模糊和连续圆角裁剪叠加有关。
- 处理方案：有主题的设置外壳使用实色背景及普通圆角，关闭外壳背景模糊，内部分组保留连续圆角。
- 验证：1434px 和 390px 下各切换 12 次，采样确认始终有一个可见的内容面板。
- 涉及文件：`public/settings-themes.css`

### 2026-12-26 - 扩大搜索提交与清空热区
- 现象：点放大镜或清空图标旁边的留白只会聚焦输入框。
- 根因：按钮只覆盖图标附近，外侧由搜索框内边距占据。
- 处理方案：两侧按钮填满搜索框可用高度，桌面按钮宽 68px，手机端宽 44px；放大镜使用原生表单提交，手机端引擎切换保留独立区域。
- 验证：1440px 和 390px 下点击远离图标的按钮边缘，确认触发搜索和清空，热区不与引擎按钮重叠。
- 涉及文件：`public/styles.css`、`public/index.html`、`public/js/main.js`、`public/js/state.js`、`public/js/search.js`

### 2026-12-26 - 搜索框恢复标准胶囊形状
- 现象：搜索框改为连续圆角后，用户希望改回 Google 搜索框常见的两端半圆形状。
- 根因：超椭圆规则把搜索框两端拉长。
- 处理方案：移除搜索框的超椭圆覆盖，恢复标准胶囊圆角。
- 涉及文件：`public/styles.css`

### 2026-12-26 - 统一五个设置页的连续圆角
- 现象：设置弹窗外壳使用连续圆角，内层侧栏、主题选项与编辑区仍有明显的圆弧转折。
- 根因：五个页面的组件使用各自的圆角规则，缺少统一的半径层级。
- 处理方案：将面板、选项和控件分为三档半径，支持时使用 superellipse(1.6)，并用当前主题色处理分组底色与选中状态。
- 验证：在 1440px 和 390px 视口逐个切换五个设置页，确认连续圆角生效且页面无横向溢出。
- 涉及文件：`public/settings-themes.css`

### 2026-12-26 - 首页和设置面板使用连续圆角
- 现象：书签、分类按钮和弹窗的直边与圆弧交界处转折明显。
- 根因：原有圆角采用标准圆弧，曲率在连接点突变。
- 处理方案：使用 superellipse(1.6) 近似苹果风格的连续圆角，调整卡片与弹窗半径，搜索框保留胶囊形。浏览器不支持时沿用原圆角。
- 验证：检查 1440px 和 390px 视口下的卡片、拖动副本、分类、搜索引擎按钮、搜索框和设置弹窗计算样式。
- 涉及文件：`public/styles.css`

### 2026-12-26 - 单卡拖动以卡片中心判定换位
- 现象：从边缘抓取时，鼠标会比卡片中心更早或更晚进入目标格。
- 根因：预览、松手和自动滚动直接使用指针坐标，放大也围绕抓取点进行。
- 处理方案：保留起始抓取偏移，以卡片中心缩放，用同一中心坐标判定移动、松手和边缘滚动。
- 验证：30 张及 300 张卡片下，分别从左右边缘拖动均未提前换位，松手后落在目标格。
- 涉及文件：`public/js/drag.js`

### 2026-12-26 - 消除换行让位时横穿网格的残影
- 现象：跨行拖动时，边缘卡片斜穿中间列，快速反向时尤其明显。
- 根因：行首与上一行末尾之间的长距离位移使用了连续直线动画。
- 处理方案：边缘卡片短距离滑出，透明时切换至另一端，再滑入。大看板快速折返时反向播放当前动画，松手和取消时清理预览。
- 验证：浏览器模拟 30 张和 300 张卡片的跨行及折返，采样中未发现可见的边缘卡片穿过中间列，落位顺序正确。
- 涉及文件：`public/js/drag.js`

### 2026-12-26 - 恢复大看板拖动时的实时让位动画
- 现象：上一版大看板仅显示落点框，拖动时看不到相邻卡片挪动。
- 根因：延迟调整节点顺序时省略了换位预览。
- 处理方案：按原始网格位置计算受影响卡片的位移，用 210ms 过渡展示让位和回退；在松手时一次调整顺序并衔接剩余动画。移除落点框。
- 验证：300 张卡片下检查了滑动中间帧、反向移动、跨分类、取消和最终顺序。连续 60 次移动期间网格子节点增删为 0。
- 涉及文件：`public/js/drag.js`、`public/styles.css`

### 2026-12-26 - 大看板拖动时固定网格，松手后一次换位
- 现象：在 300 张卡片的看板上快速跨行拖动，多排邻居连续让位，鼠标移动时出现卡顿。
- 根因：每次经过目标都会移动节点、重排网格并中断和重启动画，限制测量范围后仍要反复计算布局。
- 处理方案：总数达到 50 张时在拖动开始缓存网格坐标，移动时只更新落点框，松手时一次插入并复用卡片。折叠分类末格限制在可见位置，改变窗口大小后重新测量。
- 浏览器模拟 300 张卡片、60 次跨行移动，平均落点处理时间从 5.91 ms 降至 0.12 ms，移动期间网格子节点增删从 116 次降至 0 次。该计时不含绘制及松手保存。
- 涉及文件：`public/js/drag.js`、`public/js/tag-board.js`、`public/styles.css`

### 2026-12-26 - 大分类的单卡拖动按可视网格行更新
- 现象：展开大分类或跨分类拖动卡片时，卡片越多越容易掉帧。
- 根因：换位逐张测量目标分类或整块看板，包括折叠和屏幕外的卡片，还逐张枚举动画；松手计算顺序时深拷贝并遍历全部书签。
- 处理方案：按网格列数和行高直接定位可视范围，只测量来源和目标分类的可视卡片；只跟踪本次换位动画；跨分类进入空白区直接定位折叠边界；松手只复制受影响的两个书签列表，并处理同帧尚未执行的最后一次移动。
- 涉及文件：`public/js/drag.js`

### 2026-12-26 - 降低首页拖动、加载和滚动开销
- 现象：标签多时，行内拖动会卡顿；首页空闲后仍会集中加载折叠区图标。
- 根因：每次换位都会测量全看板及各卡片的裁剪边界；布局读写交错；图标被统一切到立即加载；历史列表为每行重复创建日期格式化器。
- 处理方案：行内换位只测量当前分类，跨分类只重算两个受影响分类的溢出状态；批量读取布局后再写入。保留浏览器图标懒加载，展开时优先加载当前分类。滚动淡出的兼容路径仅写入变化的样式，日期格式化器复用，书签搜索忽略内容不变的输入。
- 涉及文件：`public/js/drag.js`、`public/js/tag-board.js`、`public/js/utils.js`

### 2026-10-27 - 备份页每次操作都像整页刷新；搜索引擎按钮悬停上浮
- 现象：
  - 备份页里立即备份、恢复、重命名、删除、展开快照等任何操作后，整个列表重新淡入，看起来像整页刷新。
  - 鼠标放到搜索引擎按钮上会上浮。
- 根因：
  - `renderBackupList()` 每次都用 `innerHTML` 重建整个列表，每一行的入场动画（逐行错开的淡入上移）都会重新播放；内容没变也会重建。
  - `.engine-button:hover` 有 `translate: 0 -2px` 和加深的阴影。
- 处理方案：
  - 列表渲染改走 `setBackupListHtml()`：内容相同直接跳过；需要重建时，之前已显示过的行（按 `data-backup-key` 识别）加 `is-settled` 关闭入场动画，只有新出现的行播放动画。
  - 去掉引擎按钮的悬停上浮和阴影，保留按下时的缩放反馈。
- 涉及文件：
  - `public/js/backup.js`、`public/js/state.js`、`public/settings-themes.css`、`public/styles.css`

### 2026-10-27 - 同步轮询从每 60 秒改为按使用情况
- 现象：
  - 页面开着不操作也每 60 秒请求一次服务器，没有必要。
- 根因：
  - 字段级合并后，晚一点拿到别人的改动不会造成覆盖，定时轮询只是为了让一直开着的页面显示最新内容。
- 处理方案：
  - 切回页面 / 获得焦点 / 恢复联网时同步（不变）；用户开始点击或按键且距上次同步超过 30 秒时同步一次；可见但无人操作的页面每 10 分钟兜底一次；推送回包也算一次同步。
- 涉及文件：
  - `public/js/sync.js`、`public/js/state.js`、`docs/DEVELOPER_GUIDE.md`

### 2026-10-27 - 改为字段级同步：多人 / 多窗口同时修改不再互相覆盖
- 现象：
  - 上一版用「跨标签页同步 + 自动备份历史」缓解了多窗口覆盖，但本质仍是整份上传、后写覆盖：两台设备同时改，晚到的一份会把早到的改动整份盖掉；每次自动备份都存完整一份，数据量大。
- 根因：
  - 同步单位是整份状态，没有「改了什么」的信息，服务端只能整份替换。
- 处理方案：
  - 新增 `public/js/sync-core.js`（前后端共用）：数据按 id 拆成分类 / 标签 / 引擎对象和独立的设置路径；位置用分数排序键，移动只改被移动的一项；删除留墓碑。
  - 客户端把每次改动 diff 成字段级 op（例如改名只发 `{c:"links", id, set:{label}}`，约 100 字节），1.5 秒后推送；服务端逐条校验、按字段后写覆盖、递增 `rev` 并记日志；客户端带 `since` 增量拉取，空闲时回包约 50 字节；只在页面可见时每 60 秒轮询一次。
  - `batchId` 幂等，页面关闭时用 keepalive 发出未发送的改动；多标签页共用本地同步存储，用 `navigator.locks` 串行推送 / 拉取。
  - 设置抽屉保存时只对比打开时的版本，只提交抽屉里改过的字段。
  - 自动备份改为服务端「自动快照」：最多每小时一份改动前的状态，保留 10 份，与手动备份（10 条）分开计数，互不挤占；恢复改为服务端 reset 批次，所有设备自动跟上，恢复前强制留快照。
  - 从旧版本升级：服务端用旧状态 / 最新备份中最新的一份初始化；客户端旧的未备份改动以 op 形式补发一次。
  - 移除 `PUT /api/backups/auto` 和 `PUT /api/state`；新增 `npm test`。
- 涉及文件：
  - `public/js/sync-core.js`、`public/js/sync.js`（新增）
  - `server.js`
  - `public/js/store.js`、`public/js/backup.js`、`public/js/auth.js`、`public/js/main.js`、`public/js/settings.js`、`public/js/state.js`
  - `public/index.html`
  - `tests/sync-core.test.js`、`package.json`
  - `docs/API.md`、`docs/DEVELOPER_GUIDE.md`、`README.md`

### 2026-10-27 - 两个窗口同时打开，改动被「变回原来的」，自动备份只有一条
- 现象：
  - 同一账号开两个窗口，在一个窗口修改、自动备份后，数据又变回修改前；服务器上自动备份记录始终只有一条。
- 根因：
  - 每个窗口各自持有一份内存状态，互不同步。旧窗口只要有任何改动（哪怕切换引擎），就会把它那份旧的完整状态写回本地快照并自动备份，覆盖新窗口的修改（后写覆盖）。
  - 自动备份是「每个用户唯一一条、每次覆盖」，被旧数据覆盖后没有历史可找回，所以只看到一条。
  - 启动时只加载最新的**手动**备份；刷新页面会把已自动备份的新数据回退成更早的手动备份。
- 处理方案：
  - 跨窗口同步：监听 `storage` 事件，其他窗口写入更新的本地快照时直接采用（拖拽中延后应用）；设置页打开期间被其他窗口修改时提示，并在保存时确认。
  - 自动备份改为带时间戳的历史版本：每次保存新增一个版本，保留最近 20 个，内容相同只刷新时间；备份页置顶最新版本，可展开历史逐个恢复；所有备份显示精确时间（年月日 时分秒）。
  - 启动时加载自动备份与手动备份中更新的那份。
- 涉及文件：
  - `server.js`
  - `public/js/store.js`
  - `public/js/backup.js`
  - `public/js/auth.js`
  - `public/js/settings.js`
  - `public/js/main.js`
  - `public/js/state.js`
  - `public/index.html`
  - `public/settings-themes.css`
  - `docs/API.md`
  - `docs/DEVELOPER_GUIDE.md`

### 2026-10-27 - 「＋」卡片展开时先透明后变毛玻璃
- 现象：
  - 展开分类时「＋」先是透明的，动画结束后变成和右侧展开按钮一样的毛玻璃。
- 根因：
  - 「＋」使用 `backdrop-filter`；展开动画期间所在区域有 `clip-path`，会成为毛玻璃的「背景根」，此时取不到背后的背景图，模糊无效，看起来透明；动画结束后才恢复毛玻璃。
- 处理方案：
  - 「＋」去掉毛玻璃，始终保持虚线框 + 浅色透明底，与毛玻璃展开按钮区分，也少一个模糊开销。
- 涉及文件：
  - `public/styles.css`

### 2026-10-27 - 展开/收起：上方不动、图标提前加载、去掉闪烁
- 现象：
  - 有时收起后整个上半部分跟着移动，右侧按钮位置也变了，并伴随「闪一下」。
  - 展开后才开始加载图标。
- 根因：
  - 页面滚到靠下时收起，页面高度变短，浏览器把滚动位置强制收回到新的最大值，屏幕上所有内容（包括点的这一行）瞬间位移（复现：190px）。
  - 上一轮把标签图标改为懒加载，折叠行里的图标要等露出来才下载。
  - 收起动画结束时，裁切动画先结束、清理稍后执行，可能有一帧露出被隐藏的标签。
- 处理方案：
  - 滚动预留：收起前在标签区下方放一个不可见占位，保持页面高度，避免滚动位置被收回；用户往上滚时逐步归还，占位始终在视口下方，可见内容不移动（复现场景位移 190px → 0）。
  - 图标：可见图标仍优先加载，折叠行的图标在浏览器空闲时立即补齐（约 1.5 秒内）；展开时该行图标立即加载。
  - 收起裁切动画 `fill: forwards`，与清理同时移除，无空白帧。
- 涉及文件：
  - `public/js/tag-board.js`

### 2026-10-27 - 展开/收起去掉淡入淡出，改为抽屉式裁切
- 现象：
  - 展开时新标签淡入并依次错开出现，最后一个约半秒后才完全显示；收起时标签淡出，并短暂与下方滑上来的行重叠。
- 根因：
  - 淡入淡出延迟了用户主动请求的内容，也表达不了「这一行被拉开」的空间关系；半透明期间标签已可点击，看得见与点得着不一致。
- 处理方案：
  - 标签全程不透明：展开时这一行的裁切边缘（`clip-path`）从原高度打开到完整高度，收起时从完整高度收回；与下方各行的平移使用同一时长与缓动，边缘始终贴着下一行（实测全程间距恒定 24px）。
  - 收起期间保留溢出绘制，由裁切负责遮住；动画结束或被再次点击打断时清理。
- 涉及文件：
  - `public/js/tag-board.js`

### 2026-10-27 - 展开分类掉帧（靠上的分类更明显，线上比本地明显）
- 现象：
  - 本地展开流畅；部署后展开掉帧，且展开越靠上的分类越卡，靠下的流畅。
- 根因：
  - 展开动画是对 `max-height` 做过渡：每一帧下方所有分类行都会移动，浏览器每帧都要重排并重绘它们。靠上的分类下面行数多，所以更卡。
  - 实测每帧重排只有约 0.1ms，真正的开销是重绘：移动的行要重绘，压在其上的毛玻璃也要重新模糊。
  - 线上仍是旧版本（GitHub 停在 `c8291de`），带有全屏 `backdrop-filter`：行在移动时整屏（约 200 万像素）每帧重新模糊。本地是新版本（全屏模糊已改为预渲染），所以本地流畅。
- 处理方案：
  - 展开 / 收起改为 FLIP：布局只变化一次，下方各行用 `transform` 从原位置滑到新位置（合成线程，不重排不重绘）；展开时新露出的标签淡入并轻微错开，收起时多余标签在下方行滑上来的同时淡出。
  - 删除 `max-height` 过渡；连续快速点击会取消上一次动画，不会残留位移。
  - 需要部署最新代码才能在线上生效。
- 涉及文件：
  - `public/js/tag-board.js`
  - `public/styles.css`

### 2026-10-27 - 展开按钮改为箭头 + 使用流畅度优化
- 展开 / 收起：
  - 右侧「＋ / −」改为向下箭头，展开后旋转 180° 朝上（与首页「＋」添加卡片区分）；无可展开内容时仍显示小圆点；尺寸按 `--tile-size` 比例。
- 流畅度（问题与处理）：
  - 背景遮罩使用全屏 `backdrop-filter: blur(8px)`，浏览器在任何内容变化时都要重算整屏模糊 → 改为在静态图层上用 `filter: blur()` 渲染背景的模糊副本（只栅格化一次），「背景清晰度」设置效果不变。
  - 每个标签、网格、图标都有 `transform: translateZ(0)`，强制生成数百个合成层 → 删除。
  - 任何状态变化（如切换搜索引擎）都会重建整个标签区 → 只有分类数据或标签搜索词变化时才重建（切换引擎 1.2ms，不再重建）。
  - 标签名自适应每缩小 1px 就强制一次重排 → 改为批量测量、按比例一次算出字号（187 个标签 384ms → 13ms，结果一致）。
  - 标签图标改为 `loading="lazy"`：折叠行和首屏以下的图标不再在启动时抢网络（测试面板 179 个图标首屏只请求约 60 个）；图标发现跳过尚未开始加载的图标。
- 涉及文件：
  - `public/styles.css`
  - `public/js/tag-board.js`
  - `public/js/store.js`
  - `public/js/icons.js`

### 2026-10-26 - 标签区几何统一按比例缩放（以最大尺寸为准）+ 手机一行 4 个
- 现象：
  - 不同尺寸下圆角比例不一致（各断点写死 26 / 22 / 18 / 16px 等），图标形状与最大尺寸有差距。
  - 手机一行只能放 3 个标签，图标偏大。
- 根因：
  - 每个断点各自写死尺寸、圆角、内边距、字号，比例随断点漂移。
- 处理方案：
  - 以最大尺寸（92px 标签）为基准测出比例，所有形状改为 `--tile-size` 的倍数：标签圆角 0.283、图标 0.370（圆角 0.412，悬停 0.0217）、分类名/展开按钮 0.783（圆角 0.278）、间距、侧栏、「＋」卡片、展开图标线条等。
  - 断点只改 `--tile-size`（手机再改列数），删除所有断点里的尺寸/圆角覆盖。
  - 手机：侧栏与间距也按比例，标签尺寸由屏幕宽度解出（宽度 = 列数·t + 2·侧栏·t + 2·侧间距·t + (列数−1)·间距·t），侧栏比例收紧到 0.8；360px 以上一行 4 个，350px 以下 3 个；页边距 12px。
  - 文字：标签名与分类名从比例字号开始，放不下时由 JS 缩小（不换行），最小 10px。
  - 拖动浮层与淡出副本在分类行外，显式传入 `--tile-size` 保持比例。
  - 验证（1600 / 1024 / 768 / 600 / 414 / 375 / 360 / 320）：各比例与最大尺寸一致；无横向溢出；分类名都能放下。
- 涉及文件：
  - `public/styles.css`
  - `public/js/drag.js`
  - `public/js/tag-board.js`

### 2026-10-26 - 备份拆分：自动备份 + 手动备份
- 需求：
  - 改动后自动备份；频繁改动有 30 秒冷却，30 秒内没有新改动时一并提交；备份页第一行固定显示自动备份。
- 处理方案：
  - 后端：`user_backups` 新增 `kind` 列（迁移老数据为 `manual`）；新增 `PUT /api/backups/auto` 覆盖写入每个用户唯一的自动备份；手动备份的列表、上限清理、重命名、删除只作用于 `manual`；列表接口返回 `autoBackup`。
  - 前端：`markSyncDirty()` 触发 30 秒防抖计时；请求期间的新改动会再提交一次；切后台 / 关闭页面用 `keepalive` 立即提交，退出登录前先提交；失败 60 秒后重试；重新打开页面时继续未完成的自动备份。
  - 状态按钮增加「待自动备份」「正在自动备份…」「已自动备份 · 时间」；备份页第一行固定自动备份（只能恢复），手动计数显示为「手动 N / 10」。
  - 验证：三次改动（0 / 8 / 16 秒）只在 46 秒时提交一次且内容为最新；隐藏页面立即提交；11 条手动备份只保留 10 条且自动备份不受影响；自动备份不可重命名 / 删除、可恢复；用本地库副本验证迁移。
- 涉及文件：
  - `server.js`
  - `public/js/backup.js`
  - `public/js/state.js`
  - `public/js/main.js`
  - `public/js/auth.js`
  - `public/index.html`
  - `public/settings-themes.css`
  - `docs/API.md`
  - `docs/DEVELOPER_GUIDE.md`

### 2026-10-26 - 小尺寸下标签悬浮上移被裁掉（彻底修复）
- 现象：
  - 最大尺寸正常；其余尺寸下鼠标悬停时标签上移 4px，顶部被切掉一截。
- 根因（多层补丁互相抵消）：
  - 折叠分类用 `max-height` + 裁切隐藏多余行，同时裁掉了上移的部分。
  - 桌面端的补丁是「折叠行加 8px 顶部内边距 + 分类名和展开按钮下移 8px 对齐」，导致折叠行与普通行布局不一致。
  - 小尺寸为了对齐又把内边距清零，裁切问题回来了。
- 处理方案：
  - 所有分类行统一在裁切框内预留 `--lift-room`（8px 顶部内边距），并用等量负外边距抵消：标签位置在折叠/非折叠、所有断点下完全一致，上移始终有空间。
  - 删除 `--category-hover-safe-top` 下移补丁和小尺寸里的覆盖规则。
  - 验证（1600 / 1280 / 1024 / 768 / 600 / 414 / 320）：上移后的标签顶部都在裁切框内；折叠行与普通行标签偏移均为 0；分类名与首行标签居中对齐；隐藏行不会露出；展开时首行不位移。
- 涉及文件：
  - `public/styles.css`

### 2026-10-26 - 有图标的网站显示「:]」占位图
- 现象：
  - 部分网站明明有图标，标签却显示一个「:]」笑脸，且一直不更新。
- 根因（环环相扣）：
  - 「:]」是 unavatar.io 的 logo：它对不认识的网站返回 200 的占位图；icon.horse 同理（按域名生成占位图）。
  - 浏览器把这张 200 图片当成成功结果缓存；服务端「共享图标」又把它存进全站缓存，所有用户都拿到占位图。
  - 缓存里已有图标，页面图标发现就不再重试；失败记录还会阻止 7 天内重试。
  - 服务端按响应头/扩展名判断图片类型：`.ico` 常以 `octet-stream` / `text/plain` 返回，`favicon.ico?v=2` 这类地址也识别失败。
- 处理方案：
  - 前端图标链移除 icon.horse、unavatar；校验函数把这两个来源及 unavatar logo 视为「无图标」，已缓存的会被自动清掉。
  - 服务端：按文件字节识别图片类型；拒绝 unavatar 占位图（取图、共享、发现三处）；启动时清理共享缓存里已有的占位图。
  - 图标发现增加 Web App Manifest 图标与根路径兜底（`/apple-touch-icon.png`、`/favicon.svg`、`/favicon.ico`、`/favicon.png`），页面本身拒绝访问时也会尝试；请求使用浏览器 UA。
  - 失败记录 key 升级为 `mx_icon_discover_v2`，之前失败的网站会重新尝试。
  - 验证：12 个国内常见网站（小红书、千问、元宝、微信读书、中科大测速、智慧教育平台等）全部识别成功；占位图启动清理生效。
- 涉及文件：
  - `server.js`
  - `public/js/icons.js`
  - `public/js/state.js`

### 2026-10-21 - 拆分 app.js 为按功能的脚本
- 现象：
  - `public/app.js` 5832 行，所有功能混在一个文件里，难以定位和维护。
- 根因 / 取舍：
  - 原计划用原生 ES 模块，但约 150 个顶层共享变量被多处直接重新赋值（如 `appState = …`），改成 `import/export` 需要重写大部分代码，在没有自动化测试的情况下风险过高。
- 处理方案：
  - 用脚本把 247 个函数按功能机械拆分到 `public/js/` 下 14 个普通脚本（共享全局作用域），代码本身不改；校验每一行原代码恰好出现一次（0 缺失 / 0 多余）。
  - 加载顺序：功能文件（只有函数声明）→ `state.js`（DOM 引用、常量、状态）→ `main.js`（`boot()`）。
  - 删除拖动重写后遗留的无用常量 `CATEGORY_DROP_*`。
  - 回归：247 个函数全部存在、控制台无脚本错误；登录用户冒烟测试覆盖设置保存、备份、快速添加、标签/整行拖动、联想词、搜索提交。
- 涉及文件：
  - `public/js/*.js`（新增）、`public/app.js`（删除）
  - `public/index.html`
  - `docs/DEVELOPER_GUIDE.md`
  - `README.md`

### 2026-10-21 - 静态资源内容哈希版本号 + 长期缓存
- 现象：
  - JS / CSS 没有缓存策略：要么每次都下载，要么部署后浏览器仍用旧文件。
- 处理方案：
  - 服务端渲染 `index.html` 时把本地资源引用改写为 `?v=<sha256 前 10 位>`，无需构建工具或改文件名。
  - 带版本号的资源一年 `immutable` 缓存；`index.html` 与未带版本号的文件 `no-cache` + ETag 校验。
  - 哈希按文件 mtime/size 缓存，改文件即刻换新哈希；`/` 与前端路由的兜底路由共用同一渲染逻辑。
  - 路径限制在 `public/` 内；`../` 之类的请求只会落到兜底路由返回首页。
- 涉及文件：
  - `server.js`
  - `docs/DEVELOPER_GUIDE.md`

### 2026-10-21 - 首页「＋」快速添加标签
- 现象：
  - 添加标签必须进入设置页，步骤多。
- 处理方案：
  - 每个分类网格末尾渲染「＋」卡片（`.tag-add-card`，尺寸与标签一致，随断点变化；标签搜索过滤时不显示）。
  - 点击打开主题弹窗（手机为底部抽屉）：粘贴网址后防抖 450ms 调 `POST /api/site-meta` 识别名称与图标，名称可修改；支持 `github.com` 这类省略协议的输入。
  - 校验无效网址、同分类重复网址；按回车时若名称未识别完成，最多等待 3 秒。
  - 添加后：若该分类折叠且新标签在隐藏行，自动展开；新标签弹入动画；标记为未备份改动。
  - 「＋」不参与拖动，但计入折叠行数、参与让位动画；拖入其他分类时落在「＋」之前。
  - 后端把图标发现拆为 `fetchPageDocument` + `resolvePageIconAsDataUrl`，`discover` 与 `site-meta` 共享。
- 涉及文件：
  - `server.js`
  - `public/app.js`
  - `public/index.html`
  - `public/styles.css`
  - `public/settings-themes.css`
  - `docs/API.md`

### 2026-10-21 - 搜索联想 + 下拉键盘导航
- 现象：
  - 输入时只能看到本地历史，没有搜索引擎联想词；下拉列表不支持键盘选择。
- 处理方案：
  - 新增 `GET /api/suggest` 后端代理（CSP 只允许同源）：按当前引擎选择 Google / Bing / 百度 / DuckDuckGo，失败回退，服务端缓存 10 分钟，按 IP 每分钟 120 次。
  - 下拉面板：有输入时显示最多 4 条匹配历史 + 联想词；已输入部分常规、补全部分加粗；与输入完全相同的联想词过滤掉。
  - 联想行：点击直接搜索；右侧 ↖ 填入输入框并继续联想。
  - 新结果返回前保留上一轮仍匹配的联想词，避免面板闪烁；过期响应丢弃，输入防抖 140ms。
  - ↑/↓ 在历史与联想之间移动并在输入框预览，Esc 恢复原输入并关闭。
  - 设置「04 搜索历史」新增「搜索联想」开关（`settings.searchSuggestions`，默认开启，随设置同步）。
- 涉及文件：
  - `server.js`
  - `public/app.js`
  - `public/index.html`
  - `public/styles.css`
  - `public/settings-themes.css`
  - `docs/API.md`

### 2026-10-21 - 安全响应头与内容安全策略（CSP）
- 现象：
  - 响应没有任何安全头；页面大量拼接 HTML，一旦出现注入没有兜底。
- 根因：
  - 首屏背景预载是内联 `<script>`；图标 `<img>` 使用内联 `onload` / `onerror`，这两者都会阻止启用严格 CSP。
- 处理方案：
  - 内联脚本外置为 `public/boot.js`（仍在 `<head>` 同步加载，首屏行为不变）。
  - 图标加载/失败改为 `document` 捕获阶段统一监听（`data-icon-managed` 标记）。
  - 新增 `setSecurityHeaders`：CSP（`script-src 'self'`、`object-src 'none'`、`frame-ancestors 'none'` 等）、`nosniff`、`X-Frame-Options`、`Referrer-Policy`、`Permissions-Policy`、`COOP`，HTTPS 下加 HSTS。
  - 验证：首页、设置页各分区、登录/备份弹窗均无 CSP 违规；图标加载与失败回退链正常。
- 涉及文件：
  - `server.js`
  - `public/boot.js`
  - `public/index.html`
  - `public/app.js`
  - `docs/DEVELOPER_GUIDE.md`

### 2026-10-21 - 登录防暴力破解 + 启动失败静默退出修复
- 现象：
  - `/api/auth/login` 可无限次尝试密码。
  - 不存在的账号几乎立即返回，真实账号要等待 scrypt，可通过耗时探测账号是否存在。
  - 端口被占用时日志仍打印「running」，随后进程以 0 静默退出。
- 根因：
  - 登录接口没有任何限流；Express 未配置 `trust proxy`，nginx 后面所有请求的 `req.ip` 都是代理地址。
  - Express 5 把 listen 错误传给 `app.listen` 回调，原代码忽略了该参数。
- 处理方案：
  - 按 IP 与账号双维度限流：15 分钟窗口，第 5 次失败起等待时间翻倍，第 10 次锁定至窗口结束；返回 429 + `Retry-After`。
  - 新增 `TRUST_PROXY`（默认 `loopback, uniquelocal`），只信任本机/内网代理的 `X-Forwarded-For`。
  - 不存在的账号执行一次假哈希校验，统一响应耗时。
  - `app.listen` 回调处理错误，打印原因并以 1 退出。
- 涉及文件：
  - `server.js`
  - `docs/API.md`
  - `README.md`

### 2026-10-21 - 分类整行拖动改为指针拖动（iOS 风格）
- 现象：
  - 分类拖动使用浏览器原生拖拽，只有一张静态拖影和一条蓝色插入线，没有整行移动动画。
- 根因：
  - HTML5 Drag & Drop 无法自定义跟随元素和让位动画。
- 处理方案：
  - 改为指针事件实现：整行（分类名 + 标签 + 展开按钮）抬起放大并跟随指针，锁定纵向；其他行用 FLIP 平滑让位；松手落位后保存，Esc 取消。
  - 触屏长按约 0.26 秒开始拖动；标签搜索过滤时禁用整行拖动。
  - 删除原生拖拽的落点计算、指示线及相关样式。
- 涉及文件：
  - `public/app.js`
  - `public/styles.css`

### 2026-10-21 - 搜索框细节：清空按钮、历史面板对齐与「搜索」按钮
- 现象：
  - 清空按钮不是正圆；历史面板总是刚好显示 8 条；面板左右与搜索框不对齐；「使用」文字无交互。
- 根因：
  - 清空按钮是 flex 子项，默认 `flex-shrink: 1` 被输入框挤压。
  - 面板高度按 66px/行计算，实际行高约 80px，恰好显示整数行。
  - 面板右边距写死 `84px`，搜索框高度改变后就错位；展开动画横向缩放也会让边缘内缩。
- 处理方案：
  - 清空按钮改为谷歌风格纯 × 图标（固定尺寸、不收缩、无底色/旋转）。
  - 行高固定 64px，面板显示 7.5 行，提示可滚动。
  - 右边距改为 `calc(var(--search-height) + 16px)`；展开动画只做纵向缩放。
  - 「使用」改为「搜索」按钮：灰色竖线分隔，悬停显示灰色圆角矩形轮廓，点击直接用当前引擎搜索；点击行其他位置仍为填入输入框。
- 涉及文件：
  - `public/app.js`
  - `public/index.html`
  - `public/styles.css`

### 2026-10-21 - 标签滚动淡出改为原生滚动驱动动画
- 现象：
  - 快速滑动时标签会先越过搜索框再消失，像是强制实现的。
- 根因：
  - 原方案在 `scroll` 事件后用 JS 逐个 `getBoundingClientRect` 并写透明度，主线程总比合成线程滚动慢至少一帧。
  - 折叠分类行使用 `overflow: hidden`，会把该行变成滚动容器。
- 处理方案：
  - 改用 CSS `animation-timeline: view()`，由浏览器在合成线程上与滚动同步淡出；不支持的浏览器自动回退到原 JS 方案。
  - 折叠行改用 `overflow: clip`（裁切效果相同，但不是滚动容器）。
- 涉及文件：
  - `public/styles.css`
  - `public/app.js`

### 2026-10-21 - 云端备份页重做 + 弹窗统一主题
- 现象：
  - 备份页仍是旧的深色 UI，信息单薄。
- 处理方案：
  - 备份页改为：状态卡（未备份改动 / 已最新 + 立即备份）、备份记录列表（最新标记、相对时间、内容摘要、大小、恢复/删除/重命名）、加载骨架屏、空状态、手机底部抽屉。
  - 登录、确认弹窗跟随设置主题色；删除类确认按钮为红色。
  - `GET /api/backups` 增加 `summary` 与 `backupLimit`。
- 涉及文件：
  - `public/index.html`
  - `public/app.js`
  - `public/settings-themes.css`
  - `server.js`
  - `docs/API.md`

### 2026-10-21 - 搜索框动效
- 现象：
  - 搜索框状态切换生硬，没有过渡。
- 根因：
  - `.search-bar` 未设置任何 `transition`。
- 处理方案：
  - 聚焦上浮 + 强调色边框与光晕、图标变色；下拉面板展开动画；切换引擎时图标弹入；尊重系统「减少动态效果」。
- 涉及文件：
  - `public/styles.css`
  - `public/app.js`

### 2026-04-06 - 同分类拖拽换位临界回归修复
- 现象：
  - 前面的标签拖到后面的标签上，会落到“后面标签的前一个位置”。
  - `1` 拖到 `2` 时会回到原位，看起来没有变化。
- 根因：
  - 同分类拖拽时，目标索引在删除源项后再计算，导致前->后场景索引偏移。
- 处理方案：
  - 先计算目标索引，再执行删除与插入，统一同分类前后拖拽规则。
- 涉及文件：
  - `public/app.js`

### 2026-04-06 - 标签浮动导致顶部裁切修复（保留浮动）
- 现象：
  - 标签 hover 上浮时顶部被裁切，图标上沿会被截掉。
- 根因：
  - 分类容器在折叠状态使用了 `overflow: hidden`，而卡片 hover 使用负向位移。
- 处理方案：
  - 默认容器改为 `overflow: visible`。
  - 仅在折叠且可展开时启用裁切，并增加 2px 顶部安全空间与对应高度补偿。
- 涉及文件：
  - `public/styles.css`

### 2026-04-06 - 新增标签透明度设置（可同步）
- 现象：
  - 用户需要可调标签透明度，满足不同背景图下的视觉偏好。
- 根因：
  - 原有配置仅有背景透明度和搜索框高度，没有标签层透明度控制。
- 处理方案：
  - 新增 `tagOpacity` 设置项（35-100）。
  - 前端设置页新增滑动条，实时预览。
  - 后端新增字段默认值与校验，保证多设备同步一致。
- 涉及文件：
  - `public/index.html`
  - `public/app.js`
  - `public/styles.css`
  - `server.js`

### 2026-04-06 - 标签名自适应缩字号
- 现象：
  - 长标签名会溢出卡片或显示效果不稳定。
- 根因：
  - 统一固定字号无法兼容不同字符宽度与多语言长度。
- 处理方案：
  - 渲染后按卡片可用宽度逐级缩小字号（每次 1px），直到不溢出。
  - 仅在发生溢出时缩小，确保“在不溢出的前提下字号尽量大”。
  - 窗口尺寸变化后自动重算。
- 涉及文件：
  - `public/app.js`

### 2026-04-06 - 搜索框点击输入判定范围扩大
- 现象：
  - 搜索框可点击进入输入态的区域偏窄，用户容易点空。
- 根因：
  - 仅原生 input 命中才触发聚焦，容器空白区未接管交互。
- 处理方案：
  - 对搜索框容器增加 `pointerdown` 代理，点击容器空白即聚焦到输入框末尾。
- 涉及文件：
  - `public/app.js`
  - `public/styles.css`

### 2026-04-06 - 标签拖动动画增强
- 现象：
  - 拖动标签时视觉反馈弱，看起来“没动画”。
- 根因：
  - 拖拽态仅有静态样式，缺少拖拽阶段的过渡与目标提示动画。
- 处理方案：
  - 增加拖拽态类名与卡片过渡。
  - 为目标卡片增加脉冲动画，提升拖拽过程可感知性。
- 涉及文件：
  - `public/app.js`
  - `public/styles.css`

### 2026-04-06 - 分类上下拖拽重排
- 现象：
  - 仅支持分类内标签重排，不支持分类整体顺序调整。
- 根因：
  - 缺少分类级拖拽状态与插入规则。
- 处理方案：
  - 左侧分类块支持拖拽作为手柄。
  - 增加分类前/后插入提示线与临界索引处理，避免前后拖拽错位。
- 涉及文件：
  - `public/app.js`
  - `public/styles.css`

### 2026-04-06 - 注册页用户数量提示移除
- 现象：
  - 注册弹窗展示“已注册用户 x/50”，不符合产品预期。
- 根因：
  - 客户端默认把后台用户数量回显在注册弹窗。
- 处理方案：
  - 隐藏并清空该提示区域，仅保留必要的注册结果提示。
- 涉及文件：
  - `public/app.js`
  - `public/index.html`

### 2026-04-06 - 设置页引擎/标签编辑左右对齐优化
- 现象：
  - 设置里引擎和标签编辑区左右列存在轻微不齐。
- 根因：
  - 网格项纵向对齐策略与字段标签高度不统一。
- 处理方案：
  - 统一网格项纵向对齐方式，统一字段标签区高度与按钮最小宽度。
- 涉及文件：
  - `public/styles.css`

### 2026-04-06 - 搜索框输入命中范围体验优化（二次）
- 现象：
  - 点击搜索框时，只有较窄区域能进入输入态。
- 根因：
  - 搜索容器未统一接管空白区域点击焦点。
- 处理方案：
  - 搜索容器监听 `pointerdown`，点击非按钮区域自动聚焦并把光标移动到末尾。
- 涉及文件：
  - `public/app.js`

### 2026-04-06 - 同分类标签拖拽临界判断回归修复（二次）
- 现象：
  - 同分类拖拽前后交换在部分路径再次出现“落到前一位”问题。
- 根因：
  - 删除源项后的插入索引做了多余的方向修正。
- 处理方案：
  - 同分类按目标原始索引插入，不再做重复偏移修正。
- 涉及文件：
  - `public/app.js`

### 2026-04-06 - 分类上下拖拽排序功能
- 现象：
  - 需要通过左侧分类块拖拽调整整类顺序。
- 根因：
  - 缺少分类级拖拽状态机和 before/after 落点规则。
- 处理方案：
  - 左侧分类块作为拖拽手柄。
  - 根据目标行上下半区判定 before/after，插入索引统一修正并增加可视化落点线。
- 涉及文件：
  - `public/app.js`
  - `public/styles.css`

### 2026-04-06 - 拖拽动画降级为静态反馈
- 现象：
  - 拖拽时浮动、抓起、脉冲动画视觉过强。
- 根因：
  - 拖拽阶段加入了位移与脉冲 keyframes，和当前审美偏好不一致。
- 处理方案：
  - 去除拖拽浮动、抓起旋转、目标脉冲动画。
  - 保留最小化拖拽反馈（透明度与边框高亮）。
- 涉及文件：
  - `public/styles.css`

### 2026-04-06 - Search Bar Sticky-On-Scroll (Bing-like)
- Symptom:
  - Search bar kept moving out of viewport while scrolling down, making quick search inconvenient.
- Root cause:
  - Search area used normal flow layout without a sticky stop point.
- Fix:
  - Changed `.search-panel` to `position: sticky` with top offset.
  - Search bar now moves up at first and stops at the top once reached.
  - Added small vertical safe spacing for visual comfort.
- Files:
  - `public/styles.css`

### 2026-04-06 - Sticky Reliability Recheck (Crash Recovery Patch)
- Symptom:
  - After refresh/scroll, the search bar could still disappear, and first-row tags could be pushed to the top edge.
- Root cause:
  - Scroll container and sticky target were split (`.layout` scrolling with sticky stage offset), which made sticky behavior unstable in this layout.
- Fix:
  - Switched page scrolling back to `body` (`overflow-y: auto`).
  - Removed inner scrolling from `.layout` (`overflow: visible`).
  - Kept search area sticky and increased bottom safety spacing to avoid visual clipping while scrolling.
- Files:
  - `public/styles.css`

### 2026-04-06 - Sticky Safe Gap + History Scroll + Settings Quick Slider
- Symptom:
  - Search area could enter top status region while scrolling.
  - Tags visually overlapped right under the search box.
  - History list only rendered first 8 records, making saved local history hard to reuse.
  - Settings panel lacked a designed quick-scroll control on the right side.
- Root cause:
  - Sticky top offset did not reserve a fixed safe gap under the top bar.
  - No transition mask between sticky search area and tag grid.
  - History rendering hard-limited to 8 items in JS.
  - Settings relied on plain container scrolling only.
- Fix:
  - Introduced top bar sticky height and search safe-gap variables; search now stops below top bar.
  - Added a gradient mask under the sticky search area to remove hard overlap and create fade-out transition.
  - Removed JS 8-item render slice; history panel now supports internal scroll while keeping 8-row visible height.
  - Added a custom right-side draggable quick-scroll rail for settings.
- Files:
  - `public/styles.css`
  - `public/app.js`
  - `public/index.html`

### 2026-04-06 - Tag Fade Logic Switched To Position-Based Targets
- Symptom:
  - First visible row looked faded even before scrolling.
  - Fade was applied by category row, not by each visible tile position.
- Root cause:
  - Opacity calculation used `.category-row` top position and a wide early fade range.
- Fix:
  - Switched fade calculation to per-element targets (`.tag-card`, category name block, expand button).
  - Anchored fade line to actual search bar bottom.
  - Narrowed fade range and reduced hidden offset to avoid early wash-out on first row.
- Files:
  - `public/app.js`

### 2026-04-06 - Settings Layer Elevated To Top
- Symptom:
  - Settings modal could be visually overlapped by top/header layer in some scroll states.
- Root cause:
  - Global layering used relatively low z-index values for settings modal and scrim.
- Fix:
  - Raised settings drawer to highest UI layer.
  - Raised scrim above page content, and kept auth modal above settings when needed.
- Files:
  - `public/styles.css`

### 2026-04-06 - Icon Reliability + Engine Switch Flicker + Hover Float Restore
- Symptom:
  - 部分书签图标偶发加载失败，出现空白图标位。
  - 切换搜索引擎时右侧图标会出现闪一下的观感。
  - 标签 hover 上浮效果缺失。
  - 恢复上浮后需要避免折叠行顶部被裁切。
- Root cause:
  - 图标源链覆盖不足，且无最终兜底图标。
  - 引擎按钮图标未提前预热，首次切换可能触发重新加载。
  - 卡片 hover transform 被关闭。
  - 折叠态容器顶部安全间距不足，浮动时易被裁切。
- Fix:
  - 增强 favicon 源链（native ico/png + duckduckgo + google s2 + icon.horse + unavatar）。
  - 新增宽松 URL 解析（无协议时自动尝试 `https://`）。
  - 无可用源时使用内置 SVG 默认图标，避免空白。
  - 增加引擎按钮图标预热缓存，降低切换闪动。
  - 恢复标签 hover 上浮与阴影，并增加折叠态顶部安全空间避免溢出。
- Files:
  - `public/app.js`
  - `public/styles.css`

### 2026-04-06 - Category Row Drop Logic Refined
- Symptom:
  - Dropping a category onto the middle of another category icon could place it after the target row when dragging downward.
  - The center drop zone was too broad because it only checked vertical position, not whether the pointer was actually over the category icon.
  - Center drop feedback used a horizontal line, which made the reorder hint look inconsistent with before/after insertion lines.
- Root cause:
  - `center` drop mapped to a direction-dependent insert index instead of consistently taking the target row slot.
  - Hit testing for `center` ignored pointer X position.
  - Center feedback reused line-based affordance instead of target-row highlighting.
- Fix:
  - Made `center` drop always insert into the hovered row position.
  - Limited `center` activation to the actual category icon center zone.
  - Switched center feedback from a full-width line to category icon highlighting, keeping before/after as single insertion lines.
- Files:
  - `public/app.js`
  - `public/styles.css`

### 2026-04-06 - Category Drag Insert Slots Reworked
- Symptom:
  - Reordering categories still felt inconsistent near row boundaries.
  - The gap between two rows could visually show duplicated insertion lines.
  - Hovering the category icon itself did not clearly behave as a forbidden drop zone.
- Root cause:
  - Drop feedback still depended on per-row pseudo-elements instead of a single shared insertion slot.
  - Valid drop zones were inferred from row areas, not from explicit row-gap slots.
  - Pointer blocking on category icons was not aligned with the intended product interaction.
- Fix:
  - Reworked category drag detection around explicit inter-row insertion slots.
  - Added a single shared drop indicator centered in the gap, with thicker styling.
  - Blocked drops when the pointer is on a category icon, so the browser can show a forbidden cursor there.
  - Limited valid drop feedback to true gap zones and kept a single line per gap to avoid double-line artifacts.
- Files:
  - `public/app.js`
  - `public/styles.css`

### 2026-04-06 - Category Drag Outer Slot Range Expanded
- Symptom:
  - Dropping before the first row or after the last row could still fail when the pointer moved slightly beyond the original narrow edge capture zone.
- Root cause:
  - Outer insertion zones reused a relatively tight boundary compared with normal row-gap movement, so release events near the page edge could fall outside the valid slot.
- Fix:
  - Added a larger dedicated outer capture range for the first-row top slot and last-row bottom slot.
  - Expanded the stored-target fallback area to match the wider outer slots.
- Files:
  - `public/app.js`

### 2026-04-06 - Category Side Blocks Vertically Centered
- Symptom:
  - Left category labels and right action blocks were visually aligned to the top instead of centered against the full height of the tag grid.
- Root cause:
  - `.category-row` used `align-items: start`, so side columns did not center within taller multi-row content blocks.
- Fix:
  - Changed category row grid alignment to vertical centering so side blocks track the full row height.
- Files:
  - `public/styles.css`

### 2026-04-06 - Category Side Center Offset Compensated For Hover Safe Space
- Symptom:
  - On collapsed overflow rows, left category labels and right action blocks still looked slightly too high after vertical centering.
- Root cause:
  - The tag area reserved extra top-safe space for hover lift, so centering against the full row box biased the side columns upward relative to the visible tiles.
- Fix:
  - Added a row-level hover-safe-space variable for overflow rows.
  - Shifted left and right side columns down by half of that reserved top space, so their visual center matches the tile block center.
- Files:
  - `public/styles.css`

### 2026-04-06 - Category Side Blocks Anchored To First Row
- Symptom:
  - Left category labels and right-side action buttons moved vertically when a category expanded to multiple rows.
- Root cause:
  - Side columns still participated in full-row alignment, so expanding the middle content changed their vertical position.
- Fix:
  - Anchored side columns to the top of the row instead of centering against total expanded height.
  - Kept the hover-safe-space offset compensation so collapsed rows still look visually centered.
- Files:
  - `public/styles.css`

### 2026-04-06 - Category Side Offset Uses Full Hover Safe Space
- Symptom:
  - Side blocks still looked slightly too high because they were only shifted by half of the reserved top hover-safe space.
- Root cause:
  - Side columns are anchored to the first row, so the correct visual compensation is the full reserved top space, not half.
- Fix:
  - Changed left and right side block offset to use the full `--category-hover-safe-top` value.
- Files:
  - `public/styles.css`

### 2026-04-06 - Picsum Custom Seed Row Hidden By Default
- Symptom:
  - The custom seed input row was always visible in Picsum mode, even when a built-in seed preset was selected.
- Root cause:
  - Field visibility only depended on the background provider and did not distinguish preset mode from custom mode.
- Fix:
  - Show the preset selector for Picsum by default.
  - Only reveal the custom seed input row when the current seed does not match any built-in preset, including when the user selects the custom option.
- Files:
  - `public/app.js`

### 2026-04-06 - Removed Picsum Custom Placeholder Option
- Symptom:
  - The preset selector still showed a custom placeholder option, which made the control look redundant after hiding the custom input row by default.
- Root cause:
  - Preset rendering still injected an explicit custom option at the top of the list.
- Fix:
  - Removed the custom placeholder option from the preset selector.
  - Kept the custom seed input row behavior for non-preset seed values.
- Files:
  - `public/app.js`

- 2026-04-06: favicon source priority updated so page-level icons are tried before root-level favicons; added path-level favicon support and full-page Google s2 fallback to fix sites like matrix.tencent.com/ai-detect and aliyun.com.

- 2026-04-06: new user defaults now seed from app_state for every account, and the current synced user_state was promoted into app_state so future registrations inherit the cached icons, layout, and settings template.

- 2026-04-06: added shared server-side icon seed cache with query/promote APIs, preseeded current default engines and tags into app_icon_cache as data URLs, merged server icon seeds into localStorage on login/load, and made icon rendering prefer resolved local cache to stop repeated engine-menu reload flicker.

- 2026-04-07: fixed probabilistic icon reloads by rejecting HTML/error pages masquerading as image/x-icon in both server cache and localStorage cache, then reseeded previously poisoned hosts (douyin.com, chatglm.cn, qianwen.com, coze.com).

- 2026-04-07: rounded the active search-engine icon inside the search button without changing the outer button geometry.

- 2026-04-07: optimized applyState so background refresh and rotation only rerun when the background config changes, and added remote icon-source cooldowns to stop repeated retry flicker after transient favicon failures.

- 2026-04-07: fixed refresh-time background mismatch by removing the hard-coded CSS default remote image, bootstrapping the last persisted background URL in head before CSS paint, and persisting every resolved runtime background URL to localStorage.

- 2026-04-07: changed background persistence from raw URL-only storage to a URL+background-key snapshot so manual background switches survive refresh when the background config is unchanged, while scheduled rotation still resumes normally.

- 2026-04-07: added local authenticated state snapshots plus head-time UI variable bootstrap (search height, tag opacity, overlay opacity, last background) so refreshes render from cached settings/layout first and then reconcile with the server without search-bar size flicker.

- 2026-04-07: removed automatic polling sync, turned the top-right sync pill into a manual sync button, and updated save/status copy to reflect explicit cloud pulls instead of background auto-sync.
