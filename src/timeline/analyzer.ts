/**
 * 时间轴分析器
 * 实现时间轴统计分析功能
 */

import {
  Timeline,
  TimelineNodeType,
  Statistics,
  DepartmentStatistics,
  CriticalValueStatus,
} from '../types';
import { formatDuration, calculateTimeDiff } from '../utils';

/**
 * 环节耗时统计接口
 */
export interface NodeDurationStats {
  /** 节点类型 */
  nodeType: TimelineNodeType;
  /** 节点名称 */
  nodeName: string;
  /** 平均耗时（毫秒） */
  avgDuration: number;
  /** 最大耗时（毫秒） */
  maxDuration: number;
  /** 最小耗时（毫秒） */
  minDuration: number;
  /** 中位数耗时（毫秒） */
  medianDuration: number;
  /** 样本数量 */
  count: number;
  /** 超时数量 */
  timeoutCount: number;
  /** 超时率 */
  timeoutRate: number;
}

/**
 * 瓶颈分析结果接口
 */
export interface Bottleneck {
  /** 环节名称 */
  stage: string;
  /** 起始节点类型 */
  fromNodeType: TimelineNodeType;
  /** 结束节点类型 */
  toNodeType: TimelineNodeType;
  /** 平均耗时（毫秒） */
  avgDuration: number;
  /** 占总时间比例 */
  percentage: number;
  /** 超时数量 */
  timeoutCount: number;
  /** 是否为瓶颈 */
  isBottleneck: boolean;
  /** 瓶颈原因 */
  reason?: string;
}

/**
 * 趋势数据点接口
 */
export interface TrendDataPoint {
  /** 时间点 */
  date: Date;
  /** 危急值数量 */
  count: number;
  /** 平均流转时间 */
  avgDuration: number;
  /** 超时数量 */
  timeoutCount: number;
  /** 超时率 */
  timeoutRate: number;
}

/**
 * 趋势分析结果接口
 */
export interface TrendAnalysis {
  /** 时间粒度 */
  granularity: 'hour' | 'day' | 'week' | 'month';
  /** 数据点列表 */
  dataPoints: TrendDataPoint[];
  /** 趋势方向 */
  trend: 'increasing' | 'decreasing' | 'stable';
  /** 变化率 */
  changeRate: number;
}

/**
 * 分析器配置接口
 */
export interface AnalyzerConfig {
  /** 瓶颈阈值（占总时间比例） */
  bottleneckThreshold?: number;
  /** 趋势分析粒度 */
  trendGranularity?: 'hour' | 'day' | 'week' | 'month';
}

/**
 * 节点类型与名称映射
 */
const NODE_TYPE_NAMES: Record<TimelineNodeType, string> = {
  [TimelineNodeType.ISSUE]: 'LIS发出',
  [TimelineNodeType.RECEIVE]: '护士站接收',
  [TimelineNodeType.VIEW]: '医生查看',
  [TimelineNodeType.CONFIRM]: '医生确认',
  [TimelineNodeType.HANDLE]: '处理完成',
  [TimelineNodeType.CLOSE]: '关闭',
};

/**
 * 环节定义（相邻节点之间的流转）
 */
const STAGES = [
  { from: TimelineNodeType.ISSUE, to: TimelineNodeType.RECEIVE, name: 'LIS发出→护士站接收' },
  { from: TimelineNodeType.RECEIVE, to: TimelineNodeType.VIEW, name: '护士站接收→医生查看' },
  { from: TimelineNodeType.VIEW, to: TimelineNodeType.CONFIRM, name: '医生查看→医生确认' },
  { from: TimelineNodeType.CONFIRM, to: TimelineNodeType.HANDLE, name: '医生确认→处理完成' },
  { from: TimelineNodeType.HANDLE, to: TimelineNodeType.CLOSE, name: '处理完成→关闭' },
];

/**
 * 时间轴分析器类
 */
export class TimelineAnalyzer {
  private bottleneckThreshold: number;
  private trendGranularity: 'hour' | 'day' | 'week' | 'month';

  constructor(config: AnalyzerConfig = {}) {
    this.bottleneckThreshold = config.bottleneckThreshold ?? 0.3; // 默认30%
    this.trendGranularity = config.trendGranularity ?? 'day';
  }

  /**
   * 分析多个时间轴，生成统计报告
   * @param timelines 时间轴列表
   * @returns 统计结果
   */
  analyze(timelines: Timeline[]): Statistics {
    if (timelines.length === 0) {
      return this.getEmptyStatistics();
    }

    const timeRange = this.getTimeRange(timelines);
    const totalCriticalValues = timelines.length;
    const statusCounts = this.countStatuses(timelines);
    const avgDuration = this.calculateAvgDuration(timelines);
    const avgDurationsByNode = this.calculateAvgDurationsByNode(timelines);
    const timeoutCount = this.countTimeouts(timelines);
    const timeoutRate = timeoutCount / totalCriticalValues;
    const departmentStats = this.calculateDepartmentStats(timelines);

    return {
      timeRange,
      totalCriticalValues,
      statusCounts,
      avgDuration,
      avgDurationsByNode,
      timeoutCount,
      timeoutRate,
      departmentStats,
    };
  }

  /**
   * 计算各环节耗时统计
   * @param timelines 时间轴列表
   * @returns 各环节耗时统计
   */
  calculateNodeDurationStats(timelines: Timeline[]): NodeDurationStats[] {
    const stats: NodeDurationStats[] = [];

    for (const stage of STAGES) {
      const durations: number[] = [];
      let timeoutCount = 0;

      for (const timeline of timelines) {
        const fromNode = timeline.nodes.find(n => n.type === stage.from);
        const toNode = timeline.nodes.find(n => n.type === stage.to);

        if (fromNode && toNode) {
          const duration = calculateTimeDiff(fromNode.timestamp, toNode.timestamp);
          if (duration !== null) {
            durations.push(duration);
            if (toNode.isTimeout) {
              timeoutCount++;
            }
          }
        }
      }

      if (durations.length > 0) {
        stats.push({
          nodeType: stage.to,
          nodeName: NODE_TYPE_NAMES[stage.to],
          avgDuration: this.average(durations),
          maxDuration: Math.max(...durations),
          minDuration: Math.min(...durations),
          medianDuration: this.median(durations),
          count: durations.length,
          timeoutCount,
          timeoutRate: timeoutCount / durations.length,
        });
      }
    }

    return stats;
  }

  /**
   * 识别瓶颈环节
   * @param timelines 时间轴列表
   * @returns 瓶颈列表
   */
  identifyBottlenecks(timelines: Timeline[]): Bottleneck[] {
    const bottlenecks: Bottleneck[] = [];
    const totalAvgDuration = this.calculateAvgDuration(timelines);

    if (totalAvgDuration === 0) {
      return bottlenecks;
    }

    for (const stage of STAGES) {
      const durations: number[] = [];
      let timeoutCount = 0;

      for (const timeline of timelines) {
        const fromNode = timeline.nodes.find(n => n.type === stage.from);
        const toNode = timeline.nodes.find(n => n.type === stage.to);

        if (fromNode && toNode) {
          const duration = calculateTimeDiff(fromNode.timestamp, toNode.timestamp);
          if (duration !== null) {
            durations.push(duration);
            if (toNode.isTimeout) {
              timeoutCount++;
            }
          }
        }
      }

      if (durations.length > 0) {
        const avgDuration = this.average(durations);
        const percentage = avgDuration / totalAvgDuration;
        const isBottleneck = percentage >= this.bottleneckThreshold;

        bottlenecks.push({
          stage: stage.name,
          fromNodeType: stage.from,
          toNodeType: stage.to,
          avgDuration,
          percentage,
          timeoutCount,
          isBottleneck,
          reason: isBottleneck
            ? this.getBottleneckReason(stage, avgDuration, timeoutCount, durations.length)
            : undefined,
        });
      }
    }

    // 按耗时占比降序排序
    return bottlenecks.sort((a, b) => b.percentage - a.percentage);
  }

  /**
   * 分析趋势
   * @param timelines 时间轴列表
   * @returns 趋势分析结果
   */
  analyzeTrends(timelines: Timeline[]): TrendAnalysis {
    const dataPoints = this.groupByTimeGranularity(timelines, this.trendGranularity);

    if (dataPoints.length < 2) {
      return {
        granularity: this.trendGranularity,
        dataPoints,
        trend: 'stable',
        changeRate: 0,
      };
    }

    // 计算趋势方向和变化率
    const trend = this.calculateTrendDirection(dataPoints);
    const changeRate = this.calculateChangeRate(dataPoints);

    return {
      granularity: this.trendGranularity,
      dataPoints,
      trend,
      changeRate,
    };
  }

  /**
   * 获取时间范围
   */
  private getTimeRange(timelines: Timeline[]): { start: Date; end: Date } {
    let minDate = new Date('9999-12-31');
    let maxDate = new Date('1970-01-01');

    for (const timeline of timelines) {
      for (const node of timeline.nodes) {
        const timestamp =
          node.timestamp instanceof Date ? node.timestamp : new Date(node.timestamp);
        if (timestamp < minDate) minDate = timestamp;
        if (timestamp > maxDate) maxDate = timestamp;
      }
    }

    return { start: minDate, end: maxDate };
  }

  /**
   * 统计各状态数量
   */
  private countStatuses(timelines: Timeline[]): Record<CriticalValueStatus, number> {
    const counts: Record<CriticalValueStatus, number> = {
      [CriticalValueStatus.ISSUED]: 0,
      [CriticalValueStatus.RECEIVED]: 0,
      [CriticalValueStatus.VIEWED]: 0,
      [CriticalValueStatus.CONFIRMED]: 0,
      [CriticalValueStatus.HANDLED]: 0,
      [CriticalValueStatus.CLOSED]: 0,
    };

    for (const timeline of timelines) {
      // 根据最后一个节点判断状态
      const lastNode = timeline.nodes[timeline.nodes.length - 1];
      if (lastNode) {
        const status = this.nodeTypeToStatus(lastNode.type);
        if (status) {
          counts[status]++;
        }
      }
    }

    return counts;
  }

  /**
   * 节点类型转状态
   */
  private nodeTypeToStatus(type: TimelineNodeType): CriticalValueStatus | null {
    const mapping: Record<TimelineNodeType, CriticalValueStatus> = {
      [TimelineNodeType.ISSUE]: CriticalValueStatus.ISSUED,
      [TimelineNodeType.RECEIVE]: CriticalValueStatus.RECEIVED,
      [TimelineNodeType.VIEW]: CriticalValueStatus.VIEWED,
      [TimelineNodeType.CONFIRM]: CriticalValueStatus.CONFIRMED,
      [TimelineNodeType.HANDLE]: CriticalValueStatus.HANDLED,
      [TimelineNodeType.CLOSE]: CriticalValueStatus.CLOSED,
    };
    return mapping[type] || null;
  }

  /**
   * 计算平均流转时间
   */
  private calculateAvgDuration(timelines: Timeline[]): number {
    const durations = timelines.map(t => t.totalDuration).filter(d => d > 0);

    return durations.length > 0 ? this.average(durations) : 0;
  }

  /**
   * 计算各环节平均耗时
   */
  private calculateAvgDurationsByNode(timelines: Timeline[]): Record<string, number> {
    const result: Record<string, number> = {};
    const nodeStats = this.calculateNodeDurationStats(timelines);

    for (const stat of nodeStats) {
      result[stat.nodeName] = stat.avgDuration;
    }

    return result;
  }

  /**
   * 统计超时数量
   */
  private countTimeouts(timelines: Timeline[]): number {
    return timelines.filter(t => t.hasTimeout).length;
  }

  /**
   * 计算科室统计
   */
  private calculateDepartmentStats(timelines: Timeline[]): DepartmentStatistics[] {
    const deptMap = new Map<string, Timeline[]>();

    for (const timeline of timelines) {
      const dept = timeline.department || '未知科室';
      const existing = deptMap.get(dept) || [];
      existing.push(timeline);
      deptMap.set(dept, existing);
    }

    const stats: DepartmentStatistics[] = [];

    for (const [deptName, deptTimelines] of deptMap) {
      const count = deptTimelines.length;
      const durations = deptTimelines.map(t => t.totalDuration).filter(d => d > 0);
      const avgDuration = durations.length > 0 ? this.average(durations) : 0;
      const timeoutCount = deptTimelines.filter(t => t.hasTimeout).length;
      const timeoutRate = timeoutCount / count;

      stats.push({
        departmentCode: deptName,
        departmentName: deptName,
        count,
        avgDuration,
        timeoutCount,
        timeoutRate,
      });
    }

    // 按危急值数量降序排序
    return stats.sort((a, b) => b.count - a.count);
  }

  /**
   * 按时间粒度分组
   */
  private groupByTimeGranularity(
    timelines: Timeline[],
    granularity: 'hour' | 'day' | 'week' | 'month'
  ): TrendDataPoint[] {
    const groups = new Map<string, Timeline[]>();

    for (const timeline of timelines) {
      const firstNode = timeline.nodes[0];
      if (!firstNode) continue;

      const timestamp =
        firstNode.timestamp instanceof Date ? firstNode.timestamp : new Date(firstNode.timestamp);

      const key = this.getTimeKey(timestamp, granularity);
      const existing = groups.get(key) || [];
      existing.push(timeline);
      groups.set(key, existing);
    }

    const dataPoints: TrendDataPoint[] = [];
    const sortedKeys = Array.from(groups.keys()).sort();

    for (const key of sortedKeys) {
      const groupTimelines = groups.get(key)!;
      const count = groupTimelines.length;
      const durations = groupTimelines.map(t => t.totalDuration).filter(d => d > 0);
      const avgDuration = durations.length > 0 ? this.average(durations) : 0;
      const timeoutCount = groupTimelines.filter(t => t.hasTimeout).length;
      const timeoutRate = timeoutCount / count;

      dataPoints.push({
        date: this.parseTimeKey(key, granularity),
        count,
        avgDuration,
        timeoutCount,
        timeoutRate,
      });
    }

    return dataPoints;
  }

  /**
   * 获取时间键
   */
  private getTimeKey(date: Date, granularity: 'hour' | 'day' | 'week' | 'month'): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hour = String(date.getHours()).padStart(2, '0');

    switch (granularity) {
      case 'hour':
        return `${year}-${month}-${day}-${hour}`;
      case 'day':
        return `${year}-${month}-${day}`;
      case 'week': {
        const weekNum = this.getWeekNumber(date);
        return `${year}-W${String(weekNum).padStart(2, '0')}`;
      }
      case 'month':
        return `${year}-${month}`;
      default:
        return `${year}-${month}-${day}`;
    }
  }

  /**
   * 解析时间键
   */
  private parseTimeKey(key: string, granularity: 'hour' | 'day' | 'week' | 'month'): Date {
    switch (granularity) {
      case 'hour': {
        const [yearH, monthH, dayH, hourH] = key.split('-');
        return new Date(parseInt(yearH), parseInt(monthH) - 1, parseInt(dayH), parseInt(hourH));
      }
      case 'day': {
        const [yearD, monthD, dayD] = key.split('-');
        return new Date(parseInt(yearD), parseInt(monthD) - 1, parseInt(dayD));
      }
      case 'week': {
        const [yearW, weekW] = key.split('-W');
        return this.getDateFromWeek(parseInt(yearW), parseInt(weekW));
      }
      case 'month': {
        const [yearM, monthM] = key.split('-');
        return new Date(parseInt(yearM), parseInt(monthM) - 1, 1);
      }
      default:
        return new Date(key);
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
   * 从周数获取日期
   */
  private getDateFromWeek(year: number, week: number): Date {
    const simple = new Date(year, 0, 1 + (week - 1) * 7);
    const dow = simple.getDay();
    const ISOweekStart = simple;
    if (dow <= 4) {
      ISOweekStart.setDate(simple.getDate() - simple.getDay() + 1);
    } else {
      ISOweekStart.setDate(simple.getDate() + 8 - simple.getDay());
    }
    return ISOweekStart;
  }

  /**
   * 计算趋势方向
   */
  private calculateTrendDirection(
    dataPoints: TrendDataPoint[]
  ): 'increasing' | 'decreasing' | 'stable' {
    if (dataPoints.length < 2) return 'stable';

    const values = dataPoints.map(p => p.avgDuration);
    const firstHalf = values.slice(0, Math.floor(values.length / 2));
    const secondHalf = values.slice(Math.floor(values.length / 2));

    const firstAvg = this.average(firstHalf);
    const secondAvg = this.average(secondHalf);

    const diff = secondAvg - firstAvg;
    const threshold = firstAvg * 0.1; // 10% 变化阈值

    if (diff > threshold) return 'increasing';
    if (diff < -threshold) return 'decreasing';
    return 'stable';
  }

  /**
   * 计算变化率
   */
  private calculateChangeRate(dataPoints: TrendDataPoint[]): number {
    if (dataPoints.length < 2) return 0;

    const values = dataPoints.map(p => p.avgDuration);
    const first = values[0];
    const last = values[values.length - 1];

    if (first === 0) return 0;

    return (last - first) / first;
  }

  /**
   * 获取瓶颈原因
   */
  private getBottleneckReason(
    stage: { from: TimelineNodeType; to: TimelineNodeType; name: string },
    avgDuration: number,
    timeoutCount: number,
    totalCount: number
  ): string {
    const timeoutRate = totalCount > 0 ? (timeoutCount / totalCount) * 100 : 0;
    const durationStr = formatDuration(avgDuration);

    const reasons: string[] = [];

    if (timeoutRate > 50) {
      reasons.push(`超时率高达${timeoutRate.toFixed(1)}%`);
    } else if (timeoutRate > 30) {
      reasons.push(`超时率为${timeoutRate.toFixed(1)}%`);
    }

    reasons.push(`平均耗时${durationStr}`);

    // 根据环节给出具体建议
    if (stage.from === TimelineNodeType.ISSUE && stage.to === TimelineNodeType.RECEIVE) {
      reasons.push('建议检查护士站接收提醒是否及时');
    } else if (stage.from === TimelineNodeType.RECEIVE && stage.to === TimelineNodeType.VIEW) {
      reasons.push('建议优化护士站到医生的通知流程');
    } else if (stage.from === TimelineNodeType.VIEW && stage.to === TimelineNodeType.CONFIRM) {
      reasons.push('建议检查医生确认流程是否存在阻碍');
    }

    return reasons.join('，');
  }

  /**
   * 计算平均值
   */
  private average(values: number[]): number {
    if (values.length === 0) return 0;
    return values.reduce((sum, v) => sum + v, 0) / values.length;
  }

  /**
   * 计算中位数
   */
  private median(values: number[]): number {
    if (values.length === 0) return 0;

    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);

    if (sorted.length % 2 === 0) {
      return (sorted[mid - 1] + sorted[mid]) / 2;
    }
    return sorted[mid];
  }

  /**
   * 获取空统计结果
   */
  private getEmptyStatistics(): Statistics {
    const now = new Date();
    return {
      timeRange: { start: now, end: now },
      totalCriticalValues: 0,
      statusCounts: {
        [CriticalValueStatus.ISSUED]: 0,
        [CriticalValueStatus.RECEIVED]: 0,
        [CriticalValueStatus.VIEWED]: 0,
        [CriticalValueStatus.CONFIRMED]: 0,
        [CriticalValueStatus.HANDLED]: 0,
        [CriticalValueStatus.CLOSED]: 0,
      },
      avgDuration: 0,
      avgDurationsByNode: {},
      timeoutCount: 0,
      timeoutRate: 0,
      departmentStats: [],
    };
  }
}

/**
 * 创建时间轴分析器实例
 * @param config 配置选项
 * @returns 时间轴分析器实例
 */
export function createTimelineAnalyzer(config?: AnalyzerConfig): TimelineAnalyzer {
  return new TimelineAnalyzer(config);
}

/**
 * 快捷函数：分析时间轴列表
 * @param timelines 时间轴列表
 * @param config 配置选项
 * @returns 统计结果
 */
export function analyzeTimelines(timelines: Timeline[], config?: AnalyzerConfig): Statistics {
  const analyzer = new TimelineAnalyzer(config);
  return analyzer.analyze(timelines);
}

/**
 * 快捷函数：识别瓶颈
 * @param timelines 时间轴列表
 * @param threshold 瓶颈阈值
 * @returns 瓶颈列表
 */
export function identifyBottlenecks(timelines: Timeline[], threshold?: number): Bottleneck[] {
  const analyzer = new TimelineAnalyzer({ bottleneckThreshold: threshold });
  return analyzer.identifyBottlenecks(timelines);
}

/**
 * 快捷函数：分析趋势
 * @param timelines 时间轴列表
 * @param granularity 时间粒度
 * @returns 趋势分析结果
 */
export function analyzeTrends(
  timelines: Timeline[],
  granularity?: 'hour' | 'day' | 'week' | 'month'
): TrendAnalysis {
  const analyzer = new TimelineAnalyzer({ trendGranularity: granularity });
  return analyzer.analyzeTrends(timelines);
}
