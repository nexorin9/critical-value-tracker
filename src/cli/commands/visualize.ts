/**
 * visualize 子命令 - 生成可视化
 */

import { readFileSync, existsSync, mkdirSync } from 'fs';
import { dirname } from 'path';
import { TimelineBuilder } from '../../timeline/builder.js';
import { Visualizer } from '../../visualizer/generator.js';
import { TimelineAnalyzer } from '../../timeline/analyzer.js';

interface VisualizeOptions {
  output: string;
  template?: string;
  title: string;
  trend: boolean;
  department: boolean;
  open: boolean;
}

/**
 * 执行 visualize 命令
 */
export async function action(file: string, options: VisualizeOptions): Promise<void> {
  console.log(`正在生成可视化: ${file}`);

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
  const trends = analyzer.analyzeTrends(timelines);

  // 创建可视化生成器
  const visualizer = new Visualizer({
    templateDir: options.template ? dirname(options.template) : undefined,
  });

  // 确保输出目录存在
  const outputDir = dirname(options.output);
  if (outputDir && !existsSync(outputDir)) {
    mkdirSync(outputDir, { recursive: true });
  }

  // 生成 HTML
  const outputPath = visualizer.generateAndSave(timelines, stats, trends, options.output);

  console.log(`\n可视化已生成: ${outputPath}`);

  // 打开浏览器
  if (options.open) {
    console.log('提示: 请手动在浏览器中打开生成的 HTML 文件');
  }
}
