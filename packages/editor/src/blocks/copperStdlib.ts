/**
 * Copper 标准库 + COGame / COGL / CMO 的积木目录。
 *
 * 一份数据同时驱动三处：
 *   1. copperBlocks.ts 注册 Blockly 积木；
 *   2. copperToolbox.ts 生成积木栏分类；
 *   3. copper/compile.ts 把积木编译成 `库.函数(参数…)`。
 */
import {EXTRA_ROWS} from './copperStdlibExtra';

export interface StdArg {
    /** 积木上显示的参数名 */
    label: string;
    /** 没有接值时的 Copper 默认表达式 */
    fallback: string;
}

export interface StdSpec {
    ns: string;
    fn: string;
    /** 中文短名 */
    zh: string;
    /** 参数表（省略 = 无参数函数） */
    args?: Array<[string, string]>;
    /** statement：无返回值的动作积木；reporter：返回值积木 */
    stmt?: boolean;
    /** 积木栏分类 id */
    cat: string;
    color: string;
    /** 积木提示 */
    tip?: string;
}

export interface StdCategory {
    id: string;
    label: string;
    colour: string;
}

export const STDLIB_CATEGORIES: StdCategory[] = [
    {id: 'std-data', label: '数据', colour: '#D9820B'},
    {id: 'std-json', label: 'JSON', colour: '#0B8FD1'},
    {id: 'std-time', label: '时间', colour: '#5563EB'},
    {id: 'std-random', label: '随机', colour: '#D9488F'},
    {id: 'std-re', label: '正则', colour: '#9457E8'},
    {id: 'std-net', label: '网络', colour: '#0E9E8F'},
    {id: 'std-os', label: '文件与系统', colour: '#64748B'},
    {id: 'std-math', label: '数学库', colour: '#169C57'},
    {id: 'std-ui', label: '界面输出', colour: '#D9820B'},
    {id: 'cogame', label: 'COGame 综合', colour: '#0E9E6E'},
    {id: 'cogame2', label: 'COGame 2D', colour: '#17A356'},
    {id: 'cogame3', label: 'COGame 3D', colour: '#8E5CF0'},
    {id: 'cogl', label: 'COGL 图形底座', colour: '#0891B2'},
    {id: 'cmo', label: 'CMO 影音', colour: '#E0455F'}
];

const C: Record<string, string> = Object.fromEntries(STDLIB_CATEGORIES.map((c) => [c.id, c.colour]));

type Row = [ns: string, fn: string, zh: string, args?: Array<[string, string]>, mode?: 's' | 'r'];

const rows: Row[] = [
    // ── data ──
    ['data', 'sort', '排序', [['列表', '""']]],
    ['data', 'sort_by', '按字段排序', [['列表', '""'], ['键', '""']]],
    ['data', 'max', '最大值', [['列表', '""']]],
    ['data', 'min', '最小值', [['列表', '""']]],
    ['data', 'sum', '求和', [['列表', '""']]],
    ['data', 'avg', '平均值', [['列表', '""']]],
    ['data', 'median', '中位数', [['列表', '""']]],
    ['data', 'stdev', '标准差', [['列表', '""']]],
    ['data', 'count', '计数', [['列表', '""'], ['要找的值', '0']]],
    ['data', 'freq', '频率统计', [['列表', '""']]],
    ['data', 'unique', '去重', [['列表', '""']]],
    ['data', 'flatten', '拍平', [['嵌套列表', '""']]],
    ['data', 'chunk', '分块', [['列表', '""'], ['每块长度', '2']]],
    ['data', 'zip', '拉链合并', [['列表A', '""'], ['列表B', '""']]],
    ['data', 'enumerate', '带下标', [['列表', '""']]],
    ['data', 'reverse', '反转', [['列表', '""']]],
    ['data', 'slice', '切片', [['列表', '""'], ['起点', '0'], ['终点', '0']]],
    ['data', 'is_empty', '是否为空', [['值', '""']]],
    ['data', 'keys', '所有键', [['字典', '""']]],
    ['data', 'values', '所有值', [['字典', '""']]],
    ['data', 'entries', '键值对', [['字典', '""']]],
    ['data', 'merge', '合并字典', [['字典A', '""'], ['字典B', '""']]],
    ['data', 'pick', '挑出键', [['字典', '""'], ['键列表', '""']]],
    ['data', 'omit', '排除键', [['字典', '""'], ['键列表', '""']]],
    ['data', 'get', '取值', [['字典', '""'], ['键', '""'], ['默认值', '0']]],
    ['data', 'require', '必取值', [['字典', '""'], ['键', '""']]],
    ['data', 'tally', '按函数统计', [['列表', '""'], ['函数', '""']]],
    ['data', 'map', '映射', [['列表', '""'], ['函数', '""']]],
    ['data', 'filter', '筛选', [['列表', '""'], ['函数', '""']]],
    ['data', 'reduce', '归约', [['列表', '""'], ['函数', '""'], ['初值', '0']]],
    ['data', 'groupby', '分组', [['列表', '""'], ['函数', '""']]],
    ['data', 'index_by', '按函数建索引', [['列表', '""'], ['函数', '""']]],
    ['data', 'any', '任意满足', [['列表', '""'], ['函数', '""']]],
    ['data', 'all', '全部满足', [['列表', '""'], ['函数', '""']]],
    ['data', 'find', '查找首个', [['列表', '""'], ['函数', '""']]],
    ['data', 'find_index', '查找下标', [['列表', '""'], ['函数', '""']]],
    // ── json ──
    ['json', 'parse', '解析 JSON', [['文本', '""']]],
    ['json', 'stringify', '转 JSON 文本', [['值', '""']]],
    ['json', 'pretty', '美化 JSON', [['值', '""']]],
    ['json', 'valid', '是否合法 JSON', [['文本', '""']]],
    ['json', 'try_parse', '尝试解析', [['文本', '""'], ['失败默认值', '""']]],
    // ── time ──
    ['time', 'now', '当前时间文本'],
    ['time', 'timestamp', '当前秒时间戳'],
    ['time', 'millis', '当前毫秒'],
    ['time', 'mark', '记下毫秒'],
    ['time', 'since', '距现在多少秒', [['起始毫秒', '0']]],
    ['time', 'format', '格式化时间', [['时间戳', '0'], ['格式', 'YYYY-MM-DD HH:mm:ss']]],
    ['time', 'parse', '解析时间文本', [['时间文本', '2026-01-01 00:00:00']]],
    ['time', 'parts', '拆解时间', [['时间戳', '0']]],
    ['time', 'add', '时间加秒', [['时间戳', '0'], ['秒', '0']]],
    ['time', 'diff', '时间差秒', [['时间A', '0'], ['时间B', '0']]],
    ['time', 'iso', 'ISO 时间', [['时间戳', '0']]],
    ['time', 'sleep', '休眠秒', [['秒', '1']], 's'],
    // ── random ──
    ['random', 'rand', '随机整数', [['最小', '1'], ['最大', '100']]],
    ['random', 'float', '随机小数'],
    ['random', 'choice', '随机挑一个', [['列表', '""']]],
    ['random', 'shuffle', '打乱列表', [['列表', '""']]],
    ['random', 'sample', '抽若干个', [['列表', '""'], ['数量', '1']]],
    ['random', 'seed', '随机种子', [['种子', '1']], 's'],
    ['random', 'gauss', '高斯随机', [['均值', '0'], ['标准差', '1']]],
    ['random', 'weighted', '按权重挑', [['候选列表', '""'], ['权重列表', '""']]],
    // ── re ──
    ['re', 'test', '正则是否匹配', [['模式', '""'], ['文本', '""']]],
    ['re', 'findall', '正则找全部', [['模式', '""'], ['文本', '""']]],
    ['re', 'search', '正则搜索', [['模式', '""'], ['文本', '""']]],
    ['re', 'match', '正则匹配', [['模式', '""'], ['文本', '""']]],
    ['re', 'replace', '正则替换', [['模式', '""'], ['替换为', '""'], ['文本', '""']]],
    ['re', 'split', '正则分割', [['模式', '""'], ['文本', '""']]],
    ['re', 'escape', '转义正则', [['文本', '""']]],
    // ── net ──
    ['net', 'fetch', 'GET 文本', [['网址', '""']]],
    ['net', 'post', 'POST 文本', [['网址', '""'], ['内容', '""']]],
    ['net', 'request', '发请求', [['方法', 'GET'], ['网址', '""'], ['内容', '""']]],
    ['net', 'download', '下载到文件', [['网址', '""'], ['保存为', 'download.txt']], 's'],
    ['net', 'encode', 'URL 编码', [['文本', '""']]],
    ['net', 'decode', 'URL 解码', [['文本', '""']]],
    ['net', 'query', '解析查询参数', [['网址', '""']]],
    ['net', 'ip', '本机 IP'],
    // ── os ──
    ['os', 'readfile', '读文本文件', [['路径', 'data.txt']]],
    ['os', 'writefile', '写文本文件', [['路径', 'data.txt'], ['内容', '""']], 's'],
    ['os', 'appendfile', '追加文本文件', [['路径', 'data.txt'], ['内容', '""']], 's'],
    ['os', 'hasfile', '文件存在', [['路径', 'data.txt']]],
    ['os', 'exists', '路径存在', [['路径', 'data.txt']]],
    ['os', 'isfile', '是文件', [['路径', 'data.txt']]],
    ['os', 'isdir', '是文件夹', [['路径', 'data']]],
    ['os', 'filesize', '文件大小', [['路径', 'data.txt']]],
    ['os', 'listdir', '列出目录', [['目录', '/']]],
    ['os', 'makedir', '新建目录', [['路径', 'data']], 's'],
    ['os', 'removefile', '删除文件', [['路径', 'data.txt']], 's'],
    ['os', 'removedir', '删除目录', [['路径', 'data']], 's'],
    ['os', 'renamefile', '重命名', [['原路径', 'a.txt'], ['新路径', 'b.txt']], 's'],
    ['os', 'copyfile', '复制文件', [['原路径', 'a.txt'], ['新路径', 'b.txt']], 's'],
    ['os', 'basename', '文件名', [['路径', 'dir/a.txt']]],
    ['os', 'dirname', '所在目录', [['路径', 'dir/a.txt']]],
    ['os', 'extname', '扩展名', [['路径', 'dir/a.txt']]],
    ['os', 'pathjoin', '拼接路径', [['目录', 'dir'], ['名称', 'a.txt']]],
    ['os', 'abspath', '绝对路径', [['路径', 'a.txt']]],
    ['os', 'cwd', '当前目录'],
    ['os', 'getenv', '环境变量', [['名称', 'PATH']]],
    ['os', 'tempdir', '临时目录'],
    ['os', 'homedir', '用户目录'],
    ['os', 'platform', '系统名称'],
    ['os', 'mtime', '修改时间', [['路径', 'data.txt']]],
    // ── math ──
    ['math', 'sin', '正弦', [['弧度', '0']]],
    ['math', 'cos', '余弦', [['弧度', '0']]],
    ['math', 'tan', '正切', [['弧度', '0']]],
    ['math', 'asin', '反正弦', [['值', '0']]],
    ['math', 'acos', '反余弦', [['值', '0']]],
    ['math', 'atan', '反正切', [['值', '0']]],
    ['math', 'atan2', 'atan2', [['y', '0'], ['x', '0']]],
    ['math', 'sqrt', '平方根', [['值', '0']]],
    ['math', 'pow', '乘方', [['底数', '2'], ['指数', '2']]],
    ['math', 'exp', 'e 的幂', [['指数', '0']]],
    ['math', 'log', '自然对数', [['值', '1']]],
    ['math', 'log2', '以 2 为底对数', [['值', '1']]],
    ['math', 'log10', '以 10 为底对数', [['值', '1']]],
    ['math', 'hypot', '勾股斜边', [['a', '0'], ['b', '0']]],
    ['math', 'abs', '绝对值', [['值', '0']]],
    ['math', 'floor', '向下取整', [['值', '0']]],
    ['math', 'ceil', '向上取整', [['值', '0']]],
    ['math', 'round', '四舍五入', [['值', '0']]],
    ['math', 'trunc', '截断小数', [['值', '0']]],
    ['math', 'sign', '符号', [['值', '0']]],
    ['math', 'min', '较小值', [['a', '0'], ['b', '0']]],
    ['math', 'max', '较大值', [['a', '0'], ['b', '0']]],
    ['math', 'gcd', '最大公约数', [['a', '0'], ['b', '0']]],
    ['math', 'lcm', '最小公倍数', [['a', '1'], ['b', '1']]],
    ['math', 'factorial', '阶乘', [['n', '5']]],
    ['math', 'comb', '组合数', [['n', '5'], ['k', '2']]],
    ['math', 'perm', '排列数', [['n', '5'], ['k', '2']]],
    ['math', 'degrees', '弧度转角度', [['弧度', '0']]],
    ['math', 'radians', '角度转弧度', [['角度', '0']]],
    ['math', 'clamp', '夹在区间内', [['值', '0'], ['最小', '0'], ['最大', '1']]],
    ['math', 'lerp', '线性插值', [['起点', '0'], ['终点', '1'], ['t', '0.5']]],
    ['math', 'smoothstep', '平滑插值', [['边0', '0'], ['边1', '1'], ['x', '0.5']]],
    ['math', 'fract', '小数部分', [['值', '0']]],
    ['math', 'wrap', '环绕', [['值', '0'], ['最小', '0'], ['最大', '1']]],
    ['math', 'step', '阶跃', [['边', '0'], ['x', '0']]],
    ['math', 'near', '近似相等', [['a', '0'], ['b', '0'], ['误差', '1e-6']]],
    ['math', 'isnan', '是 NaN', [['值', '0']]],
    ['math', 'isinf', '是无穷', [['值', '0']]],
    ['math', 'isfinite', '是有限数', [['值', '0']]],
    ['math', 'pi', '圆周率 π'],
    ['math', 'e', '自然常数 e'],
    ['math', 'tau', '圆周 tau'],
    // ── ui ──
    ['ui', 'clear', '清空输出', undefined, 's'],
    ['ui', 'color', '彩色文本', [['颜色', 'cyan'], ['文本', '""']]],
    ['ui', 'bar', '进度条文本', [['当前', '0'], ['最大', '100']]],
    ['ui', 'table', '表格文本', [['行列表', '""']]],
    ['ui', 'title', '标题', [['文本', '""']]],
    ['ui', 'progress', '进度', [['当前', '0'], ['最大', '100']], 's'],

    // ── COGame 2D ──
    ['cogame2', 'open', '打开游戏窗口', [['宽', '960'], ['高', '540'], ['标题', 'COGame 2D']], 's'],
    ['cogame2', 'close', '关闭游戏窗口', undefined, 's'],
    ['cogame2', 'running', '游戏运行中'],
    ['cogame2', 'begin', '开始新帧', [['宽', '960'], ['高', '540']], 's'],
    ['cogame2', 'end', '提交这一帧', undefined, 's'],
    ['cogame2', 'clear', '清屏', [['颜色', '#0b1020']], 's'],
    ['cogame2', 'size', '画面尺寸'],
    ['cogame2', 'camera', '设置镜头', [['中心X', '480'], ['中心Y', '270'], ['缩放', '1']], 's'],
    ['cogame2', 'rect', '画矩形', [['x', '0'], ['y', '0'], ['宽', '100'], ['高', '60'], ['颜色', '#38bdf8']], 's'],
    ['cogame2', 'rect_line', '画矩形框', [['x', '0'], ['y', '0'], ['宽', '100'], ['高', '60'], ['线宽', '2'], ['颜色', '#ffffff']], 's'],
    ['cogame2', 'line', '画线', [['x1', '0'], ['y1', '0'], ['x2', '100'], ['y2', '100'], ['颜色', '#ffffff'], ['线宽', '2']], 's'],
    ['cogame2', 'circle', '画圆', [['x', '100'], ['y', '100'], ['半径', '30'], ['颜色', '#f472b6']], 's'],
    ['cogame2', 'ring', '画圆环', [['x', '100'], ['y', '100'], ['半径', '30'], ['线宽', '2'], ['颜色', '#ffffff']], 's'],
    ['cogame2', 'triangle', '画三角形', [['x1', '0'], ['y1', '0'], ['x2', '60'], ['y2', '0'], ['x3', '30'], ['y3', '50'], ['颜色', '#facc15']], 's'],
    ['cogame2', 'text', '画文字', [['文本', 'Hello'], ['x', '20'], ['y', '20'], ['字号', '24'], ['颜色', '#ffffff'], ['对齐', 'left']], 's'],
    ['cogame2', 'text_box', '画自动换行文字', [['文本', 'Hello'], ['x', '20'], ['y', '20'], ['宽', '200'], ['字号', '18'], ['颜色', '#ffffff']], 's'],
    ['cogame2', 'text_width', '文字宽度', [['文本', 'Hello'], ['字号', '16']]],
    ['cogame2', 'sprite', '画精灵', [['纹理', '1'], ['x', '0'], ['y', '0'], ['宽', '32'], ['高', '32']], 's'],
    ['cogame2', 'sprite_frame', '画图集帧', [['纹理', '1'], ['x', '0'], ['y', '0'], ['宽', '32'], ['高', '32'], ['帧', '0']], 's'],
    ['cogame2', 'sprite_rot', '旋转画精灵', [['纹理', '1'], ['x', '0'], ['y', '0'], ['宽', '32'], ['高', '32'], ['角度', '0']], 's'],
    ['cogame2', 'sprite_tint', '染色画精灵', [['纹理', '1'], ['x', '0'], ['y', '0'], ['宽', '32'], ['高', '32'], ['颜色', '#ffffff']], 's'],
    ['cogame2', 'key', '按键按住', [['键', 'a']]],
    ['cogame2', 'pressed', '按键刚按下', [['键', 'space']]],
    ['cogame2', 'mouse', '鼠标位置'],
    ['cogame2', 'mouse_down', '鼠标按住'],
    ['cogame2', 'click', '鼠标刚点击'],
    ['cogame2', 'mright', '右键按住'],
    ['cogame2', 'wheel', '滚轮滚动'],
    ['cogame2', 'aabb', '矩形碰撞', [['x1', '0'], ['y1', '0'], ['宽1', '10'], ['高1', '10'], ['x2', '0'], ['y2', '0'], ['宽2', '10'], ['高2', '10']]],
    ['cogame2', 'circle_hit', '圆形碰撞', [['x1', '0'], ['y1', '0'], ['半径1', '10'], ['x2', '0'], ['y2', '0'], ['半径2', '10']]],
    ['cogame2', 'point_in', '点在矩形内', [['x', '0'], ['y', '0'], ['矩形X', '0'], ['矩形Y', '0'], ['宽', '10'], ['高', '10']]],
    ['cogame2', 'particles', '新建粒子系统'],
    ['cogame2', 'p_emit', '发射粒子', [['系统', '1'], ['x', '0'], ['y', '0'], ['数量', '8'], ['速度', '80'], ['寿命', '0.8'], ['颜色', '#ffffff']], 's'],
    ['cogame2', 'p_update', '更新粒子', [['系统', '1'], ['时间', '0.016']], 's'],
    ['cogame2', 'sound', '播放音效', [['名称', 'beep']], 's'],
    ['cogame2', 'music', '播放音乐', [['名称', 'bgm']], 's'],
    ['cogame2', 'stop_sound', '停止声音', undefined, 's'],
    ['cogame2', 'stats', '游戏统计'],
    ['cogame2', 'snapshot', '截取游戏画面'],

    // ── COGame 3D ──
    ['cogame3', 'open', '打开 3D 窗口', [['宽', '1280'], ['高', '720'], ['标题', 'COGame 3D']], 's'],
    ['cogame3', 'close', '关闭 3D 窗口', undefined, 's'],
    ['cogame3', 'running', '3D 运行中'],
    ['cogame3', 'begin', '开始 3D 帧', [['宽', '1280'], ['高', '720']], 's'],
    ['cogame3', 'end', '提交 3D 帧', undefined, 's'],
    ['cogame3', 'clear', '3D 清屏', [['颜色', '#0b1020']], 's'],
    ['cogame3', 'size', '3D 画面尺寸'],
    ['cogame3', 'camera', '摆放相机', [['x', '4'], ['y', '3'], ['z', '5'], ['看X', '0'], ['看Y', '0'], ['看Z', '0']], 's'],
    ['cogame3', 'orbit', '环绕相机', [['水平角', '35'], ['俯仰角', '25'], ['距离', '7']], 's'],
    ['cogame3', 'look', '相机看向', [['x', '0'], ['y', '0'], ['z', '0']], 's'],
    ['cogame3', 'fov', '视野角度', [['角度', '60']], 's'],
    ['cogame3', 'cube', '立方体', [['x', '0'], ['y', '1'], ['z', '0'], ['宽', '2'], ['高', '2'], ['深', '2'], ['颜色', '#38bdf8'], ['旋转', '0']], 's'],
    ['cogame3', 'plane', '平面', [['x', '0'], ['y', '0'], ['z', '0'], ['宽', '10'], ['深', '10'], ['颜色', '#334155']], 's'],
    ['cogame3', 'sphere', '球体', [['x', '0'], ['y', '1'], ['z', '0'], ['半径', '1'], ['颜色', '#a78bfa']], 's'],
    ['cogame3', 'cylinder', '圆柱', [['x', '0'], ['y', '1'], ['z', '0'], ['半径', '1'], ['高', '2'], ['颜色', '#34d399']], 's'],
    ['cogame3', 'grid', '地面网格', [['显示', '1']], 's'],
    ['cogame3', 'light', '灯光方向', [['x', '0.3'], ['y', '1'], ['z', '-0.4'], ['环境光', '0.45']], 's'],
    ['cogame3', 'draw', '重绘 3D', undefined, 's'],
    ['cogame3', 'stats', '3D 统计'],
    ['cogame3', 'snapshot', '截取 3D 画面'],

    // ── COGL ──
    ['cogl', 'open', '打开 COGL 窗口', [['宽', '1280'], ['高', '720'], ['标题', 'COGL']], 's'],
    ['cogl', 'close', '关闭 COGL', undefined, 's'],
    ['cogl', 'running', 'COGL 运行中'],
    ['cogl', 'begin', 'COGL 开始帧', [['宽', '1280'], ['高', '720']], 's'],
    ['cogl', 'end', 'COGL 结束帧', undefined, 's'],
    ['cogl', 'clear', 'COGL 清屏', [['颜色', '#0b1020']], 's'],
    ['cogl', 'draw', 'COGL 重绘', undefined, 's'],
    ['cogl', 'cube', 'COGL 立方体', [['x', '0'], ['y', '1'], ['z', '0'], ['宽', '2'], ['高', '2'], ['深', '2'], ['颜色', '#38bdf8']], 's'],
    ['cogl', 'texture', '加载纹理', [['路径或网址', 'sprite.png']]],
    ['cogl', 'texture_solid', '纯色纹理', [['宽', '16'], ['高', '16'], ['颜色', '#ffffff']]],
    ['cogl', 'size', 'COGL 画面尺寸'],
    ['cogl', 'stats', 'COGL 统计'],
    ['cogl', 'snapshot', '截取 COGL 画面'],

    // ── CMO ──
    ['cmo', 'scene', '新建分镜', [['名称', 'scene1']], 's'],
    ['cmo', 'bg', '分镜背景', [['颜色', '#0f172a']], 's'],
    ['cmo', 'title', '标题字幕', [['文本', '标题'], ['时长', '2']], 's'],
    ['cmo', 'text', '正文', [['文本', '正文']], 's'],
    ['cmo', 'rect', '画矩形', [['x', '0'], ['y', '0'], ['宽', '100'], ['高', '60'], ['颜色', '#38bdf8']], 's'],
    ['cmo', 'line', '画线', [['x1', '0'], ['y1', '0'], ['x2', '100'], ['y2', '100'], ['颜色', '#ffffff']], 's'],
    ['cmo', 'circle', '画圆', [['x', '100'], ['y', '100'], ['半径', '30'], ['颜色', '#f472b6']], 's'],
    ['cmo', 'image', '放图片', [['路径', 'cover.png']], 's'],
    ['cmo', 'duration', '总时长'],
    ['cmo', 'frames', '总帧数'],
    ['cmo', 'render', '渲染分镜', [['分镜', '0']], 's']
];

const GAME_CATS = new Set(['cogame', 'cogame2', 'cogame3', 'cogl', 'cmo']);

const allRows: Row[] = [...rows, ...(EXTRA_ROWS as Row[])];

export const STDLIB_SPECS: StdSpec[] = allRows.map(([ns, fn, zh, args, mode]) => ({
    ns,
    fn,
    zh,
    args: args as Array<[string, string]> | undefined,
    stmt: mode === 's',
    cat: GAME_CATS.has(ns) ? ns : `std-${ns}`,
    color: C[GAME_CATS.has(ns) ? ns : `std-${ns}`] ?? '#64748b',
    tip: `Copper 标准库 ${ns}.${fn}：${zh}`
}));

export const STDLIB_BLOCK_PREFIX = 'copper_std_';

export const stdBlockType = (s: Pick<StdSpec, 'ns' | 'fn'>): string => `${STDLIB_BLOCK_PREFIX}${s.ns}_${s.fn}`;

/** 按 block type 反查规格，编译器和积木注册共用。 */
export const STDLIB_BY_TYPE: Record<string, StdSpec> = Object.fromEntries(
    STDLIB_SPECS.map((s) => [stdBlockType(s), s])
);

/** tooltip 里的参数提示 */
export const describeStd = (s: StdSpec): string => {
    const argText = (s.args ?? []).map(([label]) => label).join('，');
    return `${s.ns}.${s.fn}（${s.zh}）${argText ? `\n参数：${argText}` : ''}`;
};