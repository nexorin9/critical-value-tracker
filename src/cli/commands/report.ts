/**
 * report 子命令 - 生成统计报表
 */

import { readFileSync, existsSync, mkdirSync } from 'fs';
import { join } from 'path';
import { TimelineBuilder } from '../../timeline/builder.js';
import { TimelineAnalyzer } from '../../timeline/analyzer.js';
import { TimelineExporter } from '../../timeline/exporter.js';
import { ReportGenerator } from '../../visualizer/report-generator.js';

interface ReportOptions {
  output: string;
  type: string;
  start?: string;
  end?: string;
  format: string;
  template?: string;
}

/**
 * 执行 report 命令
 */
export async function action(file: string, options: ReportOptions): Promise<void> {
  console.log(`正在生成报表: ${options.type}`);
  console.log(`输入文件: ${file}`);

  // 读取数据
  const content = readFileSync(file, 'utf-8');
  const data = JSON.parse(content);
  const records = data.data || data;

  console.log(`读取 ${records.length} 条记录`);

  // 构建时间轴
  const builder = new TimelineBuilder({ calculateTimeout: true });
  const timelines = builder.buildFromCriticalValues(records);
  console.log(`构建 ${timelines.length} 个时间轴`);

  // 分析
  const analyzer = new TimelineAnalyzer();
  const stats = analyzer.analyze(timelines);

  // 确定时间范围
  let startDate: Date | undefined;
  let endDate: Date | undefined;

  if (options.start) {
    startDate = new Date(options.start);
  }
  if (options.end) {
    endDate = new Date(options.end);
  }

  // 根据报表类型确定时间范围
  const now = new Date();
  if (options.type === 'daily') {
    startDate = startDate || new Date(now.getFullYear(), now.getMonth(), now.getDate());
    endDate = endDate || now;
  } else if (options.type === 'weekly') {
    const weekStart = new Date(now);
    weekStart.setDate(now.getDate() - now.getDay());
    startDate = startDate || weekStart;
    endDate = endDate || now;
  } else if (options.type === 'monthly') {
    startDate = startDate || new Date(now.getFullYear(), now.getMonth(), 1);
    endDate = endDate || now;
  }

  // 创建输出目录
  if (!existsSync(options.output)) {
    mkdirSync(options.output, { recursive: true });
  }

  // 生成报表文件名
  const timestamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const baseName = `report-${options.type}-${timestamp}`;

  // 根据格式生成报表
  if (options.format === 'html') {
    const generator = new ReportGenerator({ format: 'html', outputDir: options.output });

    // 直接调用 generateDailyReport 等方法生成 HTML
    const result = generator.generateDailyReport(timelines);
    console.log(`\n报表已生成: ${result.outputPath}`);
  } else if (options.format === 'json') {
    const outputPath = join(options.output, `${baseName}.json`);
    const exporter = new TimelineExporter();

    exporter.exportStatistics(stats, outputPath, 'json');

    console.log(`\n报表已生成: ${outputPath}`);
  } else if (options.format === 'csv') {
    const outputPath = join(options.output, `${baseName}.csv`);
    const exporter = new TimelineExporter();

    exporter.exportStatistics(stats, outputPath, 'csv');

    console.log(`\n报表已生成: ${outputPath}`);
  } else if (options.format === 'excel') {
    const outputPath = join(options.output, `${baseName}.xlsx`);
    const exporter = new TimelineExporter();

    exporter.exportStatistics(stats, outputPath, 'xlsx');

    console.log(`\n报表已生成: ${outputPath}`);
  }

  // 显示摘要
  console.log('\n=== 报表摘要 ===');
  console.log(`报表类型: ${options.type}`);
  console.log(
    `时间范围: ${startDate?.toLocaleDateString() || '未知'} - ${endDate?.toLocaleDateString() || '未知'}`
  );
  console.log(`时间轴数: ${timelines.length}`);
  console.log(`平均耗时: ${(stats.avgDuration / 60000).toFixed(0)} 分钟`);
  console.log(`科室数: ${stats.departmentStats.length}`);
}
