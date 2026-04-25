/**
 * 可视化生成器
 * 根据时间轴数据生成可视化 HTML
 */

import * as fs from 'fs';
import * as path from 'path';
import {
  Timeline,
  Statistics,
  TimelineNode,
  TimelineNodeType,
  CriticalValueStatus,
} from '../types';
import { TrendAnalysis } from '../timeline/analyzer';

/**
 * 可视化生成器配置
 */
export interface VisualizerConfig {
  /** 模板目录 */
  templateDir?: string;
  /** 输出目录 */
  outputDir?: string;
  /** 模板文件名 */
  templateFile?: string;
}

/**
 * 时间轴可视化数据
 */
export interface TimelineVisualizationData {
  /** 导出时间 */
  exportedAt: string;
  /** 时间范围 */
  timeRange?: {
    start: string;
    end: string;
  };
  /** 时间轴数量 */
  count: number;
  /** 时间轴列表 */
  timelines: TimelineDisplayData[];
  /** 统计信息 */
  statistics: StatisticsDisplayData;
  /** 趋势数据 */
  trend: TrendDisplayData;
}

/**
 * 时间轴显示数据
 */
export interface TimelineDisplayData {
  /** 时间轴ID */
  id: string;
  /** 患者ID */
  patientId: string;
  /** 患者姓名 */
  patientName: string;
  /** 检验项目名称 */
  testName: string;
  /** 科室 */
  department: string;
  /** 病区 */
  ward?: string;
  /** 床号 */
  bedNo?: string;
  /** 状态 */
  status: string;
  /** 节点列表 */
  nodes: NodeDisplayData[];
  /** 总流转时间 */
  totalDuration: number;
  /** 是否超时 */
  hasTimeout: boolean;
}

/**
 * 节点显示数据
 */
export interface NodeDisplayData {
  /** 节点类型 */
  type: string;
  /** 时间戳 */
  timestamp: string;
  /** 操作人姓名 */
  operatorName?: string;
  /** 科室 */
  department?: string;
  /** 耗时 */
  duration?: number;
  /** 是否超时 */
  isTimeout?: boolean;
}

/**
 * 统计信息显示数据
 */
export interface StatisticsDisplayData {
  /** 危急值总数 */
  totalCriticalValues: number;
  /** 正常完成数 */
  normalCount: number;
  /** 预警数 */
  warningCount: number;
  /** 严重超时数 */
  errorCount: number;
  /** 平均流转时间 */
  avgDuration: number;
  /** 超时率 */
  timeoutRate: number;
  /** 科室统计 */
  departmentStats: Array<{
    departmentName: string;
    count: number;
    avgDuration: number;
    timeoutCount: number;
    timeoutRate: number;
  }>;
}

/**
 * 趋势显示数据
 */
export interface TrendDisplayData {
  /** 标签列表 */
  labels: string[];
  /** 平均耗时列表（分钟） */
  avgDurations: number[];
  /** 数量列表 */
  counts: number[];
}

/**
 * 可视化生成器类
 */
export class Visualizer {
  private templateDir: string;
  private outputDir: string;
  private templateFile: string;
  private templateCache: string | null = null;

  constructor(config: VisualizerConfig = {}) {
    this.templateDir = config.templateDir || path.join(__dirname, '../../templates');
    this.outputDir = config.outputDir || path.join(__dirname, '../../output');
    this.templateFile = config.templateFile || 'timeline.html';
  }

  /**
   * 生成可视化 HTML
   * @param timelines 时间轴列表
   * @param statistics 统计信息
   * @param trend 趋势分析结果
   * @returns HTML 内容
   */
  generate(timelines: Timeline[], statistics: Statistics, trend: TrendAnalysis): string {
    const template = this.loadTemplate();
    const data = this.prepareVisualizationData(timelines, statistics, trend);

    // 替换数据占位符
    let html = template;
    html = html.replace(
      '{{DATA_PLACEHOLDER}}',
      JSON.stringify({
        exportedAt: data.exportedAt,
        timeRange: data.timeRange,
        count: data.count,
        timelines: data.timelines,
        trend: data.trend,
      })
    );

    html = html.replace('{{STATS_PLACEHOLDER}}', JSON.stringify(data.statistics));

    return html;
  }

  /**
   * 生成并保存可视化 HTML
   * @param timelines 时间轴列表
   * @param statistics 统计信息
   * @param trend 趋势分析结果
   * @param outputPath 输出路径（可选，默认使用配置的输出目录）
   * @returns 输出文件路径
   */
  generateAndSave(
    timelines: Timeline[],
    statistics: Statistics,
    trend: TrendAnalysis,
    outputPath?: string
  ): string {
    const html = this.generate(timelines, statistics, trend);

    // 确定输出路径
    const finalOutputPath =
      outputPath ||
      path.join(this.outputDir, `timeline_${this.formatDateForFilename(new Date())}.html`);

    // 确保输出目录存在
    const outputDir = path.dirname(finalOutputPath);
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    // 写入文件
    fs.writeFileSync(finalOutputPath, html, 'utf-8');

    return finalOutputPath;
  }

  /**
   * 加载模板
   */
  private loadTemplate(): string {
    if (this.templateCache) {
      return this.templateCache;
    }

    const templatePath = path.join(this.templateDir, this.templateFile);

    if (!fs.existsSync(templatePath)) {
      throw new Error(`模板文件不存在: ${templatePath}`);
    }

    this.templateCache = fs.readFileSync(templatePath, 'utf-8');
    return this.templateCache;
  }

  /**
   * 准备可视化数据
   */
  private prepareVisualizationData(
    timelines: Timeline[],
    statistics: Statistics,
    trend: TrendAnalysis
  ): TimelineVisualizationData {
    return {
      exportedAt: new Date().toISOString(),
      timeRange: statistics.timeRange
        ? {
            start: statistics.timeRange.start.toISOString(),
            end: statistics.timeRange.end.toISOString(),
          }
        : undefined,
      count: timelines.length,
      timelines: timelines.map(t => this.prepareTimelineData(t)),
      statistics: this.prepareStatisticsData(statistics),
      trend: this.prepareTrendData(trend),
    };
  }

  /**
   * 准备时间轴显示数据
   */
  private prepareTimelineData(timeline: Timeline): TimelineDisplayData {
    return {
      id: timeline.id,
      patientId: timeline.patientId,
      patientName: timeline.patientName,
      testName: timeline.testName,
      department: timeline.department,
      ward: timeline.ward,
      bedNo: timeline.bedNo,
      status: this.getTimelineStatus(timeline),
      nodes: timeline.nodes.map(n => this.prepareNodeData(n)),
      totalDuration: timeline.totalDuration,
      hasTimeout: timeline.hasTimeout,
    };
  }

  /**
   * 准备节点显示数据
   */
  private prepareNodeData(node: TimelineNode): NodeDisplayData {
    return {
      type: node.type,
      timestamp: this.formatTimestamp(node.timestamp),
      operatorName: node.operatorName,
      department: node.department,
      duration: node.duration,
      isTimeout: node.isTimeout,
    };
  }

  /**
   * 准备统计信息显示数据
   */
  private prepareStatisticsData(statistics: Statistics): StatisticsDisplayData {
    const statusCounts = statistics.statusCounts;

    // 计算正常完成数（已关闭 + 已处理）
    const normalCount =
      (statusCounts[CriticalValueStatus.CLOSED] || 0) +
      (statusCounts[CriticalValueStatus.HANDLED] || 0);

    // 计算预警数（已确认 + 已查看，流转中）
    const warningCount =
      (statusCounts[CriticalValueStatus.CONFIRMED] || 0) +
      (statusCounts[CriticalValueStatus.VIEWED] || 0);

    // 计算严重超时数（已接收 + 已发出，流转时间较长）
    const errorCount =
      (statusCounts[CriticalValueStatus.RECEIVED] || 0) +
      (statusCounts[CriticalValueStatus.ISSUED] || 0);

    return {
      totalCriticalValues: statistics.totalCriticalValues,
      normalCount,
      warningCount,
      errorCount,
      avgDuration: statistics.avgDuration,
      timeoutRate: statistics.timeoutRate,
      departmentStats: statistics.departmentStats.map(ds => ({
        departmentName: ds.departmentName,
        count: ds.count,
        avgDuration: ds.avgDuration,
        timeoutCount: ds.timeoutCount,
        timeoutRate: ds.timeoutRate,
      })),
    };
  }

  /**
   * 准备趋势显示数据
   */
  private prepareTrendData(trend: TrendAnalysis): TrendDisplayData {
    const labels: string[] = [];
    const avgDurations: number[] = [];
    const counts: number[] = [];

    for (const point of trend.dataPoints) {
      labels.push(this.formatTrendLabel(point.date, trend.granularity));
      // 转换为分钟
      avgDurations.push(point.avgDuration / 60000);
      counts.push(point.count);
    }

    return { labels, avgDurations, counts };
  }

  /**
   * 获取时间轴状态
   */
  private getTimelineStatus(timeline: Timeline): string {
    if (timeline.nodes.length === 0) {
      return CriticalValueStatus.ISSUED;
    }
    const lastNode = timeline.nodes[timeline.nodes.length - 1];
    return this.nodeTypeToStatus(lastNode.type);
  }

  /**
   * 节点类型转状态
   */
  private nodeTypeToStatus(type: TimelineNodeType): string {
    const mapping: Record<TimelineNodeType, string> = {
      [TimelineNodeType.ISSUE]: CriticalValueStatus.ISSUED,
      [TimelineNodeType.RECEIVE]: CriticalValueStatus.RECEIVED,
      [TimelineNodeType.VIEW]: CriticalValueStatus.VIEWED,
      [TimelineNodeType.CONFIRM]: CriticalValueStatus.CONFIRMED,
      [TimelineNodeType.HANDLE]: CriticalValueStatus.HANDLED,
      [TimelineNodeType.CLOSE]: CriticalValueStatus.CLOSED,
    };
    return mapping[type] || CriticalValueStatus.ISSUED;
  }

  /**
   * 格式化时间戳
   */
  private formatTimestamp(timestamp: Date | string): string {
    const date = timestamp instanceof Date ? timestamp : new Date(timestamp);
    return date.toISOString();
  }

  /**
   * 格式化趋势标签
   */
  private formatTrendLabel(date: Date, granularity: 'hour' | 'day' | 'week' | 'month'): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hour = String(date.getHours()).padStart(2, '0');

    switch (granularity) {
      case 'hour':
        return `${month}-${day} ${hour}:00`;
      case 'day':
        return `${month}-${day}`;
      case 'week':
        return `${year}-W${this.getWeekNumber(date)}`;
      case 'month':
        return `${year}-${month}`;
      default:
        return `${month}-${day}`;
    }
  }

  /**
   * 获取周数
   */
  private getWeekNumber(date: Date): number {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  }

  /**
   * 格式化日期用于文件名
   */
  private formatDateForFilename(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hour = String(date.getHours()).padStart(2, '0');
    const minute = String(date.getMinutes()).padStart(2, '0');
    const second = String(date.getSeconds()).padStart(2, '0');
    return `${year}${month}${day}_${hour}${minute}${second}`;
  }

  /**
   * 清除模板缓存
   */
  clearCache(): void {
    this.templateCache = null;
  }
}

/**
 * 创建可视化生成器实例
 * @param config 配置选项
 * @returns 可视化生成器实例
 */
export function createVisualizer(config?: VisualizerConfig): Visualizer {
  return new Visualizer(config);
}

/**
 * 快捷函数：生成可视化 HTML
 * @param timelines 时间轴列表
 * @param statistics 统计信息
 * @param trend 趋势分析结果
 * @param config 配置选项
 * @returns HTML 内容
 */
export function generateVisualization(
  timelines: Timeline[],
  statistics: Statistics,
  trend: TrendAnalysis,
  config?: VisualizerConfig
): string {
  const visualizer = new Visualizer(config);
  return visualizer.generate(timelines, statistics, trend);
}

/**
 * 快捷函数：生成并保存可视化 HTML
 * @param timelines 时间轴列表
 * @param statistics 统计信息
 * @param trend 趋势分析结果
 * @param outputPath 输出路径
 * @param config 配置选项
 * @returns 输出文件路径
 */
export function generateAndSaveVisualization(
  timelines: Timeline[],
  statistics: Statistics,
  trend: TrendAnalysis,
  outputPath?: string,
  config?: VisualizerConfig
): string {
  const visualizer = new Visualizer(config);
  return visualizer.generateAndSave(timelines, statistics, trend, outputPath);
}
