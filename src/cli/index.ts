#!/usr/bin/env node

import { Command } from 'commander';
import { readFileSync } from 'fs';
import { join } from 'path';

// 子命令模块
import * as parseCmd from './commands/parse.js';
import * as analyzeCmd from './commands/analyze.js';
import * as monitorCmd from './commands/monitor.js';
import * as reportCmd from './commands/report.js';
import * as visualizeCmd from './commands/visualize.js';

/**
 * 创建 CLI 程序
 */
function createCLI(): Command {
  const program = new Command();

  // 读取 package.json 获取版本信息
  let version = '1.0.0';
  try {
    const packageJsonPath = join(__dirname, '../../package.json');
    const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf-8'));
    version = packageJson.version || '1.0.0';
  } catch {
    // 使用默认版本
  }

  // 基本配置
  program
    .name('cvt')
    .description('检验危急值流转时间轴追踪器 - 自动追踪危急值从 LIS 发出到临床确认的全流程')
    .version(version, '-v, --version', '显示版本信息')
    .option('-c, --config <path>', '配置文件路径', './config/default.yaml')
    .option('--debug', '启用调试模式', false)
    .option('--no-color', '禁用彩色输出')
    .hook('preAction', thisCommand => {
      // 设置调试模式
      const options = thisCommand.opts();
      if (options.debug) {
        process.env.DEBUG = 'true';
      }
    });

  // 注册子命令
  registerCommands(program);

  return program;
}

/**
 * 注册所有子命令
 */
function registerCommands(program: Command): void {
  // parse 子命令 - 解析日志文件
  program
    .command('parse')
    .description('解析 LIS 日志文件，提取危急值记录')
    .argument('<file>', '日志文件路径（支持 CSV、JSON 格式）')
    .option('-f, --format <format>', '文件格式（csv、json、auto）', 'auto')
    .option('-o, --output <path>', '输出文件路径')
    .option('--output-format <format>', '输出格式（json、csv）', 'json')
    .option('--field-mapping <path>', '字段映射配置文件路径')
    .option('--encoding <encoding>', '文件编码', 'utf-8')
    .option('--delimiter <char>', 'CSV 分隔符', ',')
    .option('--stats', '显示解析统计信息', false)
    .action(async (file, options) => {
      await parseCmd.action(file, options);
    });

  // analyze 子命令 - 分析时间轴
  program
    .command('analyze')
    .description('分析危急值流转时间轴，检测超时，生成统计报告')
    .argument('<file>', '输入文件路径（JSON 格式的危急值记录）')
    .option('-o, --output <path>', '输出文件路径')
    .option('--output-format <format>', '输出格式（json、csv、excel）', 'json')
    .option('--rules <path>', '超时规则配置文件路径')
    .option('--timeout', '检测超时', true)
    .option('--no-timeout', '不检测超时')
    .option('--bottleneck', '识别瓶颈环节', true)
    .option('--trend', '分析趋势', false)
    .option('--trend-granularity <granularity>', '趋势分析粒度（hour、day、week、month）', 'day')
    .option('--department', '按科室统计', true)
    .option('--stats', '显示统计信息', true)
    .action(async (file, options) => {
      await analyzeCmd.action(file, options);
    });

  // monitor 子命令 - 实时监控
  program
    .command('monitor')
    .description('实时监控 LIS 日志目录，自动检测超时并推送预警')
    .argument('<directory>', '监控目录路径')
    .option('-i, --interval <seconds>', '监控间隔（秒）', '60')
    .option('-p, --pattern <pattern>', '文件匹配模式', '*.csv')
    .option('--format <format>', '文件格式（csv、json、auto）', 'auto')
    .option('--rules <path>', '超时规则配置文件路径')
    .option('--push', '推送预警', false)
    .option('--push-channels <channels>', '推送渠道（wechat、email，逗号分隔）')
    .option('--output <path>', '输出目录路径')
    .option('--history <count>', '保留历史文件数量', '100')
    .action(async (directory, options) => {
      await monitorCmd.action(directory, options);
    });

  // report 子命令 - 生成报表
  program
    .command('report')
    .description('生成统计报表（日报、周报、月报）')
    .argument('<file>', '输入文件路径（JSON 格式的时间轴数据）')
    .option('-o, --output <path>', '输出目录路径', './reports')
    .option('-t, --type <type>', '报表类型（daily、weekly、monthly、custom）', 'daily')
    .option('--start <date>', '开始日期（YYYY-MM-DD）')
    .option('--end <date>', '结束日期（YYYY-MM-DD）')
    .option('--format <format>', '输出格式（html、json、csv、excel）', 'html')
    .option('--template <path>', '自定义模板路径')
    .action(async (file, options) => {
      await reportCmd.action(file, options);
    });

  // visualize 子命令 - 生成可视化
  program
    .command('visualize')
    .description('生成时间轴可视化 HTML 页面')
    .argument('<file>', '输入文件路径（JSON 格式的时间轴数据）')
    .option('-o, --output <path>', '输出文件路径', './timeline.html')
    .option('--template <path>', '自定义模板路径')
    .option('--title <title>', '页面标题', '危急值流转时间轴')
    .option('--trend', '显示趋势图表', true)
    .option('--no-trend', '不显示趋势图表')
    .option('--department', '显示科室统计', true)
    .option('--open', '生成后自动打开浏览器', false)
    .action(async (file, options) => {
      await visualizeCmd.action(file, options);
    });

  // config 子命令 - 配置管理
  program
    .command('config')
    .description('显示或管理配置')
    .option('--show', '显示当前配置')
    .option('--init', '初始化配置文件')
    .option('--validate', '验证配置文件')
    .action(async options => {
      await handleConfigCommand(options);
    });

  // stats 子命令 - 快速统计
  program
    .command('stats')
    .description('快速统计危急值数据')
    .argument('<file>', '输入文件路径')
    .option('-g, --group-by <field>', '分组字段（department、status、type）')
    .option('--top <n>', '显示前 N 条', '10')
    .action(async (file, options) => {
      await handleStatsCommand(file, options);
    });
}

/**
 * 处理 config 子命令
 */
async function handleConfigCommand(options: {
  show?: boolean;
  init?: boolean;
  validate?: boolean;
}): Promise<void> {
  const { loadConfig, validateConfig } = await import('../utils/index.js');
  const { existsSync, writeFileSync } = await import('fs');
  const configPath = './config/default.yaml';

  if (options.init) {
    // 初始化配置文件
    const defaultConfig = `# 检验危急值流转时间轴追踪器配置文件

# 解析器配置
parser:
  defaultType: auto
  encoding: utf-8
  csvDelimiter: ','
  fieldMapping: {}

# 超时规则配置
rules:
  lisToReceive: 30      # LIS 发出后多少分钟未接收视为超时
  receiveToView: 15     # 接收后多少分钟医生未查看视为超时
  viewToConfirm: 10     # 查看后多少分钟未确认视为超时
  confirmToProcess: 30  # 确认后多少分钟未处理视为超时
  processToClose: 60    # 处理后多少分钟未关闭视为超时

# 推送配置
push:
  enabled: false
  channels:
    - wechat
    - email

# 企业微信配置
wechatWork:
  enabled: false
  webhookUrl: ''

# 邮件配置
email:
  enabled: false
  host: ''
  port: 587
  secure: false
  user: ''
  pass: ''
  from: ''
  to: []

# 可视化配置
visualizer:
  templateDir: ./templates
  outputDir: ./output

# 监控配置
monitor:
  interval: 60
  pattern: '*.csv'
  historyCount: 100
`;
    writeFileSync(configPath, defaultConfig, 'utf-8');
    console.log(`配置文件已创建: ${configPath}`);
    return;
  }

  if (options.validate) {
    // 验证配置文件
    if (!existsSync(configPath)) {
      console.error(`配置文件不存在: ${configPath}`);
      process.exit(1);
    }
    try {
      const config = await loadConfig(configPath);
      const result = validateConfig(config);
      if (result.valid) {
        console.log('配置文件验证通过');
      } else {
        console.error('配置文件验证失败:');
        result.errors.forEach(err => console.error(`  - ${err}`));
        process.exit(1);
      }
    } catch (error) {
      console.error(`配置文件加载失败: ${error}`);
      process.exit(1);
    }
    return;
  }

  if (options.show) {
    // 显示当前配置
    if (!existsSync(configPath)) {
      console.error(`配置文件不存在: ${configPath}`);
      process.exit(1);
    }
    try {
      const config = await loadConfig(configPath);
      console.log(JSON.stringify(config, null, 2));
    } catch (error) {
      console.error(`配置文件加载失败: ${error}`);
      process.exit(1);
    }
    return;
  }

  // 默认显示帮助
  console.log('用法: cvt config [选项]');
  console.log('');
  console.log('选项:');
  console.log('  --show      显示当前配置');
  console.log('  --init      初始化配置文件');
  console.log('  --validate  验证配置文件');
}

/**
 * 处理 stats 子命令
 */
async function handleStatsCommand(
  file: string,
  options: { groupBy?: string; top?: string }
): Promise<void> {
  const { parseFile } = await import('../parsers/index.js');
  const { TimelineBuilder } = await import('../timeline/builder.js');
  const { TimelineAnalyzer } = await import('../timeline/analyzer.js');
  type NodeDurationStats = import('../timeline/analyzer.js').NodeDurationStats;

  console.log(`正在解析文件: ${file}`);

  // 解析文件
  const result = await parseFile(file);
  if (result.errors.length > 0) {
    console.error('解析错误:');
    result.errors.forEach(err => console.error(`  - ${err}`));
  }

  console.log(`解析成功: ${result.data.length} 条记录`);

  // 构建时间轴
  const builder = new TimelineBuilder();
  const timelines = builder.buildFromCriticalValues(result.data);
  console.log(`构建时间轴: ${timelines.length} 个`);

  // 分析
  const analyzer = new TimelineAnalyzer();
  const stats = analyzer.analyze(timelines);
  const nodeStats = analyzer.calculateNodeDurationStats(timelines);

  const topN = parseInt(options.top || '10', 10);

  if (options.groupBy === 'department') {
    const deptStats = stats.departmentStats;
    console.log('\n按科室统计:');
    deptStats.slice(0, topN).forEach((dept, i) => {
      console.log(
        `  ${i + 1}. ${dept.departmentName}: ${dept.count} 条, 平均耗时 ${(dept.avgDuration / 60000).toFixed(0)} 分钟`
      );
    });
  } else {
    console.log('\n各环节耗时统计:');
    nodeStats.forEach((stat: NodeDurationStats) => {
      console.log(`  ${stat.nodeName}:`);
      console.log(`    平均: ${(stat.avgDuration / 60000).toFixed(0)} 分钟`);
      console.log(`    最大: ${(stat.maxDuration / 60000).toFixed(0)} 分钟`);
      console.log(`    最小: ${(stat.minDuration / 60000).toFixed(0)} 分钟`);
      console.log(`    超时: ${stat.timeoutCount} (${(stat.timeoutRate * 100).toFixed(1)}%)`);
    });
  }
}

/**
 * 显示欢迎信息
 */
function showWelcome(): void {
  console.log('');
  console.log('╔═══════════════════════════════════════════════════════════╗');
  console.log('║     检验危急值流转时间轴追踪器                              ║');
  console.log('║     Critical Value Timeline Tracker                        ║');
  console.log('╚═══════════════════════════════════════════════════════════╝');
  console.log('');
}

/**
 * 主入口
 */
async function main(): Promise<void> {
  try {
    const program = createCLI();

    // 如果没有参数，显示欢迎信息和帮助
    if (process.argv.length <= 2) {
      showWelcome();
      program.outputHelp();
      process.exit(0);
    }

    await program.parseAsync(process.argv);
  } catch (error) {
    console.error('错误:', error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

// 导出
export { createCLI, main };

// 直接运行
if (require.main === module) {
  main();
}
