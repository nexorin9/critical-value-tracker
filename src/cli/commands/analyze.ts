/**
 * analyze 子命令 - 分析时间轴
 */

import { TimelineBuilder } from '../../timeline/builder.js';
import { TimelineAnalyzer, NodeDurationStats, Bottleneck } from '../../timeline/analyzer.js';
import { TimelineExporter } from '../../timeline/exporter.js';
import { readFileSync, existsSync, mkdirSync } from 'fs';
import { dirname } from 'path';
import { ExportOptions } from '../../types';

interface AnalyzeOptions {
  output?: string;
  outputFormat: string;
  rules?: string;
  timeout: boolean;
  bottleneck: boolean;
  trend: boolean;
  trendGranularity: string;
  department: boolean;
  stats: boolean;
}

/**
 * 执行 analyze 命令
 */
export async function action(file: string, options: AnalyzeOptions): Promise<void> {
  console.log(`正在分析文件: ${file}`);

  // 读取数据
  const content = readFileSync(file, 'utf-8');
  const data = JSON.parse(content);
  const records = data.data || data;

  console.log(`读取 ${records.length} 条记录`);

  // 构建时间轴
  const builder = new TimelineBuilder({ calculateTimeout: options.timeout });
  const timelines = builder.buildFromCriticalValues(records);

  console.log(`构建 ${timelines.length} 个时间轴`);

  // 分析
  const analyzer = new TimelineAnalyzer();

  // 统计信息
  if (options.stats) {
    const stats = analyzer.analyze(timelines);
    const nodeStats = analyzer.calculateNodeDurationStats(timelines);

    console.log('\n=== 统计信息 ===');
    console.log(`平均流转时间: ${(stats.avgDuration / 60000).toFixed(0)} 分钟`);

    console.log('\n各环节耗时统计:');
    nodeStats.forEach((stat: NodeDurationStats) => {
      console.log(`  ${stat.nodeName}:`);
      console.log(`    平均: ${(stat.avgDuration / 60000).toFixed(0)} 分钟`);
      console.log(`    最大: ${(stat.maxDuration / 60000).toFixed(0)} 分钟`);
      console.log(`    超时: ${stat.timeoutCount} (${(stat.timeoutRate * 100).toFixed(1)}%)`);
    });
  }

  // 瓶颈识别
  if (options.bottleneck) {
    const bottlenecks = analyzer.identifyBottlenecks(timelines);
    if (bottlenecks.length > 0) {
      console.log('\n=== 瓶颈环节 ===');
      bottlenecks.forEach((b: Bottleneck, i: number) => {
        console.log(
          `${i + 1}. ${b.stage}: ${(b.percentage * 100).toFixed(1)}% (${b.reason || ''})`
        );
      });
    }
  }

  // 趋势分析
  if (options.trend) {
    const trends = analyzer.analyzeTrends(timelines);
    console.log('\n=== 趋势分析 ===');
    console.log(`趋势方向: ${trends.trend}`);
    console.log(`时间点数: ${trends.dataPoints.length}`);
  }

  // 科室统计
  if (options.department) {
    const stats = analyzer.analyze(timelines);
    const deptStats = stats.departmentStats;
    if (deptStats.length > 0) {
      console.log('\n=== 科室统计 (前 10) ===');
      deptStats.slice(0, 10).forEach((dept, i) => {
        console.log(
          `${i + 1}. ${dept.departmentName}: ${dept.count} 条, 平均耗时 ${(dept.avgDuration / 60000).toFixed(0)} 分钟`
        );
      });
    }
  }

  // 输出结果
  if (options.output) {
    const outputDir = dirname(options.output);
    if (!existsSync(outputDir)) {
      mkdirSync(outputDir, { recursive: true });
    }

    const exporter = new TimelineExporter();
    const exportOptions: ExportOptions = {
      format:
        options.outputFormat === 'excel'
          ? 'xlsx'
          : (options.outputFormat as 'json' | 'csv' | 'xlsx'),
      outputPath: options.output,
    };

    const result = exporter.export(timelines, exportOptions);
    if (result.success) {
      console.log(`\n结果已保存到: ${options.output}`);
    } else {
      console.error(`导出失败: ${result.error}`);
    }
  }
}
