/**
 * Copper function manifest used by the block generator.
 *
 * The list mirrors the current Copper runtime:
 * - 105 global builtins from runtime/copper-wasm/src/builtins.rs
 * - 36 methods on string / list / dict
 * - 120 namespaced stdlib functions from runtime/copper-wasm/src/stdlib.rs
 *
 * Each entry becomes one reporter block. `label` is the visible block text;
 * every %N placeholder maps to one input. `paramTypes` controls the shadow
 * dropped into that input (number / text / boolean / list / dict).
 */

const paramsFor = arity => Array.from({length: arity}, (_, index) => `参数${index + 1}`);
const numberTypes = arity => Array.from({length: arity}, () => 'number');
const METHOD_GROUPS = {string: 'text_methods', list: 'list_methods', dict: 'dict_methods'};

const b = (name, arity, group, label, paramTypes = numberTypes(arity), extra = {}) => ({
    name,
    arity,
    group,
    label,
    category: 'copper',
    call: name,
    params: paramsFor(arity),
    paramTypes,
    ...extra
});

const m = (owner, ownerType, name, arity, label, paramTypes = []) => ({
    name,
    arity: arity + 1,
    group: METHOD_GROUPS[owner] || `${owner}_methods`,
    label,
    category: 'copper',
    call: `${owner}.${name}`,
    owner,
    method: name,
    params: paramsFor(arity + 1),
    paramTypes: [ownerType, ...paramTypes],
    type: `copper_method_${owner}_${name}`
});

const std = (ns, name, arity, group, label, paramTypes = ['text']) => ({
    name: `${ns}.${name}`,
    arity,
    group,
    label: label || `${ns}.${name}(${Array.from({length: arity}, (_, index) => `%${index + 1}`).join(', ')})`,
    category: 'stdlib',
    call: `${ns}.${name}`,
    params: paramsFor(arity),
    paramTypes: Array.from({length: arity}, (_, index) => paramTypes[index] || 'text'),
    type: `copper_stdlib_${ns}_${name}`
});

export const COPPER_FUNCTION_GROUPS = [
    {id: 'math', label: '数学'},
    {id: 'logic', label: '逻辑与比较'},
    {id: 'text', label: '文本'},
    {id: 'text_methods', label: '文本方法'},
    {id: 'collection', label: '列表与集合'},
    {id: 'list_methods', label: '列表方法'},
    {id: 'dict', label: '字典'},
    {id: 'dict_methods', label: '字典方法'},
    {id: 'memory', label: '内存'},
    {id: 'convert', label: '类型转换'},
    {id: 'system', label: '文件、系统与网络'}
];

export const STDLIB_FUNCTION_GROUPS = [
    {id: 'os', label: 'os 文件与操作系统'},
    {id: 'data', label: 'data 数据处理'},
    {id: 'json', label: 'json'},
    {id: 'time', label: 'time 时间'},
    {id: 'random', label: 'random 随机'},
    {id: 'ui', label: 'ui 终端界面'},
    {id: 're', label: 're 正则'},
    {id: 'net', label: 'net 网络'}
];

const builtins = [
    // 数学
    b('abs', 1, 'math', '%1 的绝对值'),
    b('floor', 1, 'math', '向下取整 %1'),
    b('ceil', 1, 'math', '向上取整 %1'),
    b('round', 1, 'math', '四舍五入 %1'),
    b('sqrt', 1, 'math', '%1 的平方根'),
    b('sqrt2', 1, 'math', '%1 的平方根 sqrt2'),
    b('pow', 2, 'math', '%1 的 %2 次方'),
    b('mod', 2, 'math', '%1 除以 %2 的余数'),
    b('min', 2, 'math', '%1 和 %2 的较小值'),
    b('max', 2, 'math', '%1 和 %2 的较大值'),
    b('idiv', 2, 'math', '%1 除以 %2 的整数商'),
    b('random', 0, 'math', '随机小数'),
    b('rand', 2, 'math', '%1 到 %2 的随机整数'),
    b('sin', 1, 'math', '%1 的正弦'),
    b('cos', 1, 'math', '%1 的余弦'),
    b('tan', 1, 'math', '%1 的正切'),
    b('asin', 1, 'math', '%1 的反正弦'),
    b('acos', 1, 'math', '%1 的反余弦'),
    b('atan', 1, 'math', '%1 的反正切'),
    b('atan2', 2, 'math', '%1 和 %2 的反正切'),
    b('log', 1, 'math', '%1 的对数'),
    b('log2', 1, 'math', '%1 的二进制对数'),
    b('log10', 1, 'math', '%1 的十进制对数'),
    b('log1p', 1, 'math', '%1 加 1 后的对数'),
    b('exp', 1, 'math', '%1 的指数'),
    b('expm1', 1, 'math', '%1 的指数减 1'),
    b('hypot', 2, 'math', '%1 和 %2 的斜边'),
    b('trunc', 1, 'math', '截断小数 %1'),
    b('sign', 1, 'math', '%1 的符号'),
    b('gcd', 2, 'math', '%1 和 %2 的最大公约数'),
    b('lcm', 2, 'math', '%1 和 %2 的最小公倍数'),
    b('factorial', 1, 'math', '%1 的阶乘'),
    b('comb', 2, 'math', '从 %1 中取 %2 个的组合数'),
    b('perm', 2, 'math', '从 %1 中取 %2 个的排列数'),
    b('isqrt', 1, 'math', '%1 的整数平方根'),
    b('isfinite', 1, 'math', '%1 是有限数'),
    b('isinf', 1, 'math', '%1 是无穷'),
    b('isnan', 1, 'math', '%1 不是数字'),
    b('near', 2, 'math', '%1 和 %2 近似相等'),
    b('degrees', 1, 'math', '把弧度 %1 转成角度'),
    b('radians', 1, 'math', '把角度 %1 转成弧度'),
    b('pi', 0, 'math', '圆周率 π'),
    b('e', 0, 'math', '自然常数 e'),
    b('tau', 0, 'math', '圆周常数 τ'),
    b('inf', 0, 'math', '无穷大'),
    b('nan', 0, 'math', '非数字 NaN'),
    b('add', 2, 'math', '%1 加 %2'),
    b('sub', 2, 'math', '%1 减 %2'),
    b('mul', 2, 'math', '%1 乘 %2'),
    b('div', 2, 'math', '%1 除以 %2'),

    // 逻辑与比较
    b('eq', 2, 'logic', '%1 等于 %2', ['any', 'any']),
    b('lt', 2, 'logic', '%1 小于 %2', ['any', 'any']),
    b('gt', 2, 'logic', '%1 大于 %2', ['any', 'any']),
    b('not', 1, 'logic', '不是 %1', ['boolean']),
    b('and', 2, 'logic', '%1 且 %2', ['boolean', 'boolean']),
    b('or', 2, 'logic', '%1 或 %2', ['boolean', 'boolean']),

    // 文本
    b('str', 1, 'text', '把 %1 转成文本', ['any']),
    b('join', 2, 'text', '连接 %1 和 %2', ['text', 'text']),
    b('upper', 1, 'text', '%1 转大写', ['text']),
    b('lower', 1, 'text', '%1 转小写', ['text']),
    b('trim', 1, 'text', '去掉 %1 首尾空格', ['text']),
    b('split', 2, 'text', '把 %1 按 %2 拆分', ['text', 'text']),
    b('substr', 3, 'text', '%1 从 %2 开始取 %3 个字符', ['text', 'number', 'number']),
    b('strlen', 1, 'text', '%1 的字符数', ['text']),
    b('contain', 2, 'text', '%1 包含 %2', ['text', 'text']),
    b('indexof', 2, 'text', '%2 在 %1 中的位置', ['text', 'text']),
    b('char', 2, 'text', '%1 的第 %2 个字符', ['text', 'number']),
    b('charcode', 2, 'text', '%1 第 %2 个字符的编码', ['text', 'number']),
    b('charfrom', 1, 'text', '编码 %1 对应的字符'),
    b('strfind', 2, 'text', '在 %1 中查找 %2', ['text', 'text']),

    // 集合
    b('len', 1, 'collection', '%1 的长度', ['any']),
    b('sorted', 1, 'collection', '把 %1 排序', ['list']),
    b('range', 2, 'collection', '%1 到 %2 的范围', ['number', 'number']),
    b('listin', 2, 'collection', '%1 是否在 %2 中', ['any', 'list']),

    // 字典
    b('dictallkey', 1, 'dict', '%1 的所有键', ['dict']),
    b('dictallval', 1, 'dict', '%1 的所有值', ['dict']),
    b('dictin', 2, 'dict', '字典 %2 是否包含键 %1', ['any', 'dict']),

    // 内存
    b('alloc', 1, 'memory', '分配 %1 个格子'),
    b('free', 1, 'memory', '释放内存 %1', ['any']),

    // 类型转换
    b('int', 1, 'convert', '转整数 %1', ['any']),
    b('float', 1, 'convert', '转小数 %1', ['any']),
    b('bool', 1, 'convert', '转布尔 %1', ['any']),
    b('type', 1, 'convert', '%1 的类型', ['any']),

    // 文件、系统与网络
    b('readfile', 1, 'system', '读取文件 %1', ['text']),
    b('writefile', 2, 'system', '写入文件 %1，内容 %2', ['text', 'text']),
    b('appendfile', 2, 'system', '追加文件 %1，内容 %2', ['text', 'text']),
    b('hasfile', 1, 'system', '文件 %1 是否存在', ['text']),
    b('now', 0, 'system', '当前时间戳'),
    b('fetch', 1, 'system', '获取网页 %1', ['text']),
    b('post', 2, 'system', '向 %1 提交 %2', ['text', 'text']),
    b('cwd', 0, 'system', '当前目录'),
    b('chdir', 1, 'system', '切换目录 %1', ['text']),
    b('listdir', 1, 'system', '列出目录 %1', ['text']),
    b('makedir', 1, 'system', '创建目录 %1', ['text']),
    b('removedir', 1, 'system', '删除目录 %1', ['text']),
    b('removefile', 1, 'system', '删除文件 %1', ['text']),
    b('renamefile', 2, 'system', '重命名 %1 为 %2', ['text', 'text']),
    b('exists', 1, 'system', '路径 %1 是否存在', ['text']),
    b('isfile', 1, 'system', '路径 %1 是文件', ['text']),
    b('isdir', 1, 'system', '路径 %1 是目录', ['text']),
    b('filesize', 1, 'system', '文件 %1 的大小', ['text']),
    b('getenv', 1, 'system', '环境变量 %1', ['text']),
    b('pathjoin', 2, 'system', '拼接路径 %1 和 %2', ['text', 'text']),
    b('runcmd', 1, 'system', '运行命令 %1', ['text']),
    b('osname', 0, 'system', '系统名称')
];

const methods = [
    // 文本方法
    m('string', 'text', 'upper', 0, '%1 转大写'),
    m('string', 'text', 'lower', 0, '%1 转小写'),
    m('string', 'text', 'trim', 0, '去掉 %1 首尾空格'),
    m('string', 'text', 'split', 1, '把 %1 按 %2 拆分', ['text']),
    m('string', 'text', 'replace', 2, '把 %1 中的 %2 换成 %3', ['text', 'text']),
    m('string', 'text', 'find', 1, '%2 在 %1 中的位置', ['text']),
    m('string', 'text', 'contains', 1, '%1 包含 %2', ['text']),
    m('string', 'text', 'starts_with', 1, '%1 以 %2 开头', ['text']),
    m('string', 'text', 'ends_with', 1, '%1 以 %2 结尾', ['text']),
    m('string', 'text', 'substr', 2, '%1 从 %2 开始取 %3 个字符', ['number', 'number']),
    m('string', 'text', 'repeat', 1, '把 %1 重复 %2 次', ['number']),
    m('string', 'text', 'chars', 0, '%1 的每个字符'),
    m('string', 'text', 'to_int', 0, '%1 转整数'),
    m('string', 'text', 'to_float', 0, '%1 转小数'),
    m('string', 'text', 'len', 0, '%1 的长度'),

    // 列表方法
    m('list', 'list', 'push', 1, '把 %1 加入 %2', ['any']),
    m('list', 'list', 'pop', 0, '%1 的末项'),
    m('list', 'list', 'insert', 2, '把 %1 插入 %2 的第 %3 项', ['number', 'any']),
    m('list', 'list', 'remove', 1, '删除 %1 的第 %2 项', ['number']),
    m('list', 'list', 'index_of', 1, '%2 在 %1 中的位置', ['any']),
    m('list', 'list', 'contains', 1, '%1 包含 %2', ['any']),
    m('list', 'list', 'join', 1, '把 %1 用 %2 连接', ['text']),
    m('list', 'list', 'sort', 0, '把 %1 排序'),
    m('list', 'list', 'reverse', 0, '把 %1 倒序'),
    m('list', 'list', 'slice', 2, '取 %1 的第 %2 到 %3 项', ['number', 'number']),
    m('list', 'list', 'sum', 0, '%1 的总和'),
    m('list', 'list', 'clear', 0, '清空 %1'),
    m('list', 'list', 'len', 0, '%1 的长度'),

    // 字典方法
    m('dict', 'dict', 'keys', 0, '%1 的所有键'),
    m('dict', 'dict', 'values', 0, '%1 的所有值'),
    m('dict', 'dict', 'items', 0, '%1 的所有键值'),
    m('dict', 'dict', 'has', 1, '字典 %1 包含键 %2', ['text']),
    m('dict', 'dict', 'remove', 1, '删除字典 %1 的键 %2', ['text']),
    m('dict', 'dict', 'get', 1, '读取字典 %1 的键 %2', ['text']),
    m('dict', 'dict', 'set', 2, '把字典 %1 的 %2 设为 %3', ['text', 'any']),
    m('dict', 'dict', 'len', 0, '%1 的长度')
];

const stdlib = [
    // os
    std('os', 'readfile', 1, 'os', '读取文件 %1'),
    std('os', 'writefile', 2, 'os', '写入文件 %1，内容 %2'),
    std('os', 'appendfile', 2, 'os', '追加文件 %1，内容 %2'),
    std('os', 'hasfile', 1, 'os', '文件 %1 是否存在'),
    std('os', 'exists', 1, 'os', '路径 %1 是否存在'),
    std('os', 'isfile', 1, 'os', '路径 %1 是文件'),
    std('os', 'isdir', 1, 'os', '路径 %1 是目录'),
    std('os', 'filesize', 1, 'os', '文件 %1 的大小'),
    std('os', 'listdir', 1, 'os', '列出目录 %1'),
    std('os', 'makedir', 1, 'os', '创建目录 %1'),
    std('os', 'removedir', 1, 'os', '删除目录 %1'),
    std('os', 'removefile', 1, 'os', '删除文件 %1'),
    std('os', 'renamefile', 2, 'os', '重命名 %1 为 %2'),
    std('os', 'cwd', 0, 'os', '当前目录'),
    std('os', 'chdir', 1, 'os', '切换目录 %1'),
    std('os', 'getenv', 1, 'os', '环境变量 %1'),
    std('os', 'pathjoin', 2, 'os', '拼接路径 %1 和 %2'),
    std('os', 'runcmd', 1, 'os', '运行命令 %1'),
    std('os', 'basename', 1, 'os', '路径 %1 的文件名'),
    std('os', 'dirname', 1, 'os', '路径 %1 的目录名'),
    std('os', 'extname', 1, 'os', '路径 %1 的扩展名'),
    std('os', 'abspath', 1, 'os', '路径 %1 的绝对路径'),
    std('os', 'tempdir', 0, 'os', '临时目录'),
    std('os', 'homedir', 0, 'os', '用户目录'),
    std('os', 'copyfile', 2, 'os', '复制文件 %1 到 %2'),
    std('os', 'mtime', 1, 'os', '文件 %1 的修改时间'),
    std('os', 'setenv', 2, 'os', '设置环境变量 %1 为 %2'),
    std('os', 'args', 0, 'os', '命令行参数'),
    std('os', 'pid', 0, 'os', '进程号'),
    std('os', 'exit', 1, 'os', '退出码 %1', ['number']),
    std('os', 'platform', 0, 'os', '平台名称'),
    std('os', 'sleep', 1, 'os', '等待 %1 秒', ['number']),

    // data
    std('data', 'sort', 1, 'data', '把 %1 排序', ['list']),
    std('data', 'sort_by', 2, 'data', '按 %2 排序 %1', ['list', 'function']),
    std('data', 'max', 1, 'data', '%1 的最大值', ['list']),
    std('data', 'min', 1, 'data', '%1 的最小值', ['list']),
    std('data', 'sum', 1, 'data', '%1 的总和', ['list']),
    std('data', 'avg', 1, 'data', '%1 的平均值', ['list']),
    std('data', 'median', 1, 'data', '%1 的中位数', ['list']),
    std('data', 'stdev', 1, 'data', '%1 的标准差', ['list']),
    std('data', 'count', 2, 'data', '%1 中 %2 的个数', ['list', 'any']),
    std('data', 'freq', 1, 'data', '%1 的频率表', ['list']),
    std('data', 'unique', 1, 'data', '%1 去重', ['list']),
    std('data', 'flatten', 1, 'data', '展平 %1', ['list']),
    std('data', 'chunk', 2, 'data', '把 %1 按 %2 个一组切分', ['list', 'number']),
    std('data', 'zip', 2, 'data', '合并 %1 和 %2', ['list', 'list']),
    std('data', 'enumerate', 1, 'data', '给 %1 编号', ['list']),
    std('data', 'reverse', 1, 'data', '反转 %1', ['list']),
    std('data', 'slice', 3, 'data', '取 %1 的第 %2 到第 %3 项', ['list', 'number', 'number']),
    std('data', 'is_empty', 1, 'data', '%1 是否为空', ['list']),
    std('data', 'keys', 1, 'data', '%1 的所有键', ['dict']),
    std('data', 'values', 1, 'data', '%1 的所有值', ['dict']),
    std('data', 'entries', 1, 'data', '%1 的所有键值', ['dict']),
    std('data', 'merge', 2, 'data', '合并 %1 和 %2', ['dict', 'dict']),
    std('data', 'pick', 2, 'data', '从 %1 中挑出 %2', ['dict', 'any']),
    std('data', 'omit', 2, 'data', '从 %1 中去掉 %2', ['dict', 'any']),
    std('data', 'get', 2, 'data', '从 %1 中读取 %2', ['dict', 'text']),
    std('data', 'require', 2, 'data', '从 %1 中取出必有的 %2', ['dict', 'text']),
    std('data', 'tally', 1, 'data', '统计 %1', ['list']),
    std('data', 'map', 2, 'data', '对 %1 的每一项执行 %2', ['list', 'function']),
    std('data', 'filter', 2, 'data', '用 %2 过滤 %1', ['list', 'function']),
    std('data', 'reduce', 2, 'data', '用 %2 汇总 %1', ['list', 'function']),
    std('data', 'groupby', 2, 'data', '按 %2 分组 %1', ['list', 'function']),
    std('data', 'index_by', 2, 'data', '按 %2 给 %1 建索引', ['list', 'function']),
    std('data', 'any', 2, 'data', '%1 中有任意项满足 %2', ['list', 'function']),
    std('data', 'all', 2, 'data', '%1 中所有项都满足 %2', ['list', 'function']),
    std('data', 'find', 2, 'data', '在 %1 中查找 %2', ['list', 'function']),
    std('data', 'find_index', 2, 'data', '在 %1 中查找 %2 的下标', ['list', 'function']),

    // json
    std('json', 'parse', 1, 'json', '解析 JSON %1', ['text']),
    std('json', 'stringify', 1, 'json', '转成 JSON %1', ['any']),
    std('json', 'pretty', 1, 'json', '格式化 JSON %1', ['any']),
    std('json', 'valid', 1, 'json', 'JSON %1 是否合法', ['text']),
    std('json', 'try_parse', 1, 'json', '尝试解析 JSON %1', ['text']),

    // time
    std('time', 'now', 0, 'time', '当前时间'),
    std('time', 'timestamp', 0, 'time', '时间戳'),
    std('time', 'millis', 0, 'time', '当前毫秒'),
    std('time', 'sleep', 1, 'time', '等待 %1 秒', ['number']),
    std('time', 'mark', 0, 'time', '标记时间'),
    std('time', 'since', 1, 'time', '距离标记 %1 的时长', ['any']),
    std('time', 'format', 2, 'time', '把 %1 格式化为 %2', ['any', 'text']),
    std('time', 'parse', 2, 'time', '把 %1 按 %2 解析', ['text', 'text']),
    std('time', 'parts', 1, 'time', '拆分时间 %1', ['any']),
    std('time', 'add', 2, 'time', '把 %1 加 %2 秒', ['any', 'number']),
    std('time', 'diff', 2, 'time', '%1 和 %2 的时间差', ['any', 'any']),
    std('time', 'iso', 1, 'time', 'ISO 时间 %1', ['any']),

    // random
    std('random', 'rand', 2, 'random', '%1 到 %2 的随机整数', ['number', 'number']),
    std('random', 'float', 2, 'random', '%1 到 %2 的随机小数', ['number', 'number']),
    std('random', 'choice', 1, 'random', '从 %1 中随机选一个', ['list']),
    std('random', 'shuffle', 1, 'random', '打乱 %1', ['list']),
    std('random', 'sample', 2, 'random', '从 %1 中随机取 %2 个', ['list', 'number']),
    std('random', 'seed', 1, 'random', '随机种子 %1', ['number']),
    std('random', 'gauss', 2, 'random', '均值 %1 标准差 %2 的正态随机数', ['number', 'number']),
    std('random', 'weighted', 2, 'random', '按权重 %2 从 %1 中随机选', ['list', 'list']),

    // ui
    std('ui', 'clear', 0, 'ui', '清空终端'),
    std('ui', 'clear_line', 0, 'ui', '清除当前行'),
    std('ui', 'color', 2, 'ui', '用颜色 %1 输出 %2', ['text', 'text']),
    std('ui', 'progress', 2, 'ui', '显示进度 %1 / %2', ['number', 'number']),
    std('ui', 'menu', 2, 'ui', '显示菜单 %1，选项 %2', ['text', 'list']),
    std('ui', 'input', 1, 'ui', '输入提示 %1', ['text']),
    std('ui', 'table', 2, 'ui', '显示表格 %1，标题 %2', ['list', 'list']),
    std('ui', 'bar', 2, 'ui', '显示进度条 %1 / %2', ['number', 'number']),
    std('ui', 'title', 1, 'ui', '显示标题 %1', ['text']),
    std('ui', 'spinner', 1, 'ui', '加载动画 %1', ['text']),

    // re
    std('re', 'findall', 2, 're', '在 %1 中查找所有 %2', ['text', 'text']),
    std('re', 'match', 2, 're', '从 %1 开头匹配 %2', ['text', 'text']),
    std('re', 'search', 2, 're', '在 %1 中搜索 %2', ['text', 'text']),
    std('re', 'test', 2, 're', '%1 是否匹配 %2', ['text', 'text']),
    std('re', 'replace', 3, 're', '把 %1 中匹配 %2 的部分换成 %3', ['text', 'text', 'text']),
    std('re', 'split', 2, 're', '按正则 %2 拆分 %1', ['text', 'text']),
    std('re', 'escape', 1, 're', '转义正则文本 %1', ['text']),

    // net
    std('net', 'fetch', 1, 'net', '获取网页 %1', ['text']),
    std('net', 'post', 2, 'net', '向 %1 提交 %2', ['text', 'text']),
    std('net', 'request', 2, 'net', '请求 %1，方法 %2', ['text', 'text']),
    std('net', 'download', 2, 'net', '下载 %1 到 %2', ['text', 'text']),
    std('net', 'encode', 1, 'net', 'URL 编码 %1', ['text']),
    std('net', 'decode', 1, 'net', 'URL 解码 %1', ['text']),
    std('net', 'query', 1, 'net', '解析查询串 %1', ['text']),
    std('net', 'listen', 1, 'net', '监听端口 %1', ['number']),
    std('net', 'server_close', 1, 'net', '关闭服务器 %1', ['any']),
    std('net', 'ip', 0, 'net', '本机 IP')
];

export const COPPER_FUNCTIONS = [...builtins, ...methods, ...stdlib];
