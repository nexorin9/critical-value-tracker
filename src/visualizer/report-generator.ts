/**
 * 统计报表生成器
 * 支持生成日报表、周报表、月报表和自定义时间范围报表
 */

import * as fs from 'fs';
import * as path from 'path';
import * as XLSX from 'xlsx';
import dayjs from 'dayjs';
import isoWeek from 'dayjs/plugin/isoWeek';
import { Timeline, Statistics } from '../types';
import {
  TimelineAnalyzer,
  NodeDurationStats,
  Bottleneck,
  TrendAnalysis,
} from '../timeline/analyzer';
import { formatDuration } from '../utils';

// 启用 ISO 周插件
dayjs.extend(isoWeek);

/**
 * 报表类型
 */
export type ReportType = 'daily' | 'weekly' | 'monthly' | 'custom';

/**
 * 报表配置接口
 */
export interface ReportConfig {
  /** 报表标题 */
  title?: string;
  /** 输出目录 */
  outputDir?: string;
  /** 报表格式 */
  format?: 'json' | 'csv' | 'xlsx' | 'html';
  /** 是否包含趋势分析 */
  includeTrends?: boolean;
  /** 是否包含瓶颈分析 */
  includeBottlenecks?: boolean;
  /** 是否包含科室排名 */
  includeDepartmentRanking?: boolean;
  /** 瓶颈阈值（占总时间比例） */
  bottleneckThreshold?: number;
  /** 趋势分析粒度 */
  trendGranularity?: 'hour' | 'day' | 'week' | 'month';
}

/**
 * 报表数据接口
 */
export interface ReportData {
  /** 报表标题 */
  title: string;
  /** 报表类型 */
  type: ReportType;
  /** 时间范围 */
  timeRange: {
    start: Date;
    end: Date;
  };
  /** 生成时间 */
  generatedAt: Date;
  /** 基础统计 */
  statistics: Statistics;
  /** 各环节耗时统计 */
  nodeDurationStats: NodeDurationStats[];
  /** 瓶颈分析 */
  bottlenecks: Bottleneck[];
  /** 趋势分析 */
  trends: TrendAnalysis | null;
  /** 科室排名 */
  departmentRanking: DepartmentRanking[];
  /** 超时分布 */
  timeoutDistribution: TimeoutDistribution[];
  /** 时段分布（按小时） */
  hourlyDistribution: HourlyDistribution[];
}

/**
 * 科室排名接口
 */
export interface DepartmentRanking {
  /** 排名 */
  rank: number;
  /** 科室代码 */
  departmentCode: string;
  /** 科室名称 */
  departmentName: string;
  /** 危急值数量 */
  count: number;
  /** 平均流转时间 */
  avgDuration: number;
  /** 超时数量 */
  timeoutCount: number;
  /** 超时率 */
  timeoutRate: number;
  /** 评分（综合指标） */
  score: number;
}

/**
 * 超时分布接口
 */
export interface TimeoutDistribution {
  /** 超时时长范围 */
  range: string;
  /** 数量 */
  count: number;
  /** 占比 */
  percentage: number;
}

/**
 * 时段分布接口
 */
export interface HourlyDistribution {
  /** 小时（0-23） */
  hour: number;
  /** 时段标签 */
  label: string;
  /** 危急值数量 */
  count: number;
  /** 超时数量 */
  timeoutCount: number;
  /** 超时率 */
  timeoutRate: number;
}

/**
 * 报表生成结果接口
 */
export interface ReportResult {
  /** 是否成功 */
  success: boolean;
  /** 输出文件路径 */
  outputPath: string;
  /** 报表类型 */
  reportType: ReportType;
  /** 时间范围 */
  timeRange: {
    start: Date;
    end: Date;
  };
  /** 错误信息 */
  error?: string;
}

/**
 * 统计报表生成器类
 */
export class ReportGenerator {
  private analyzer: TimelineAnalyzer;
  private config: Required<ReportConfig>;

  constructor(config: ReportConfig = {}) {
    this.config = {
      title: config.title || '检验危急值流转统计报表',
      outputDir: config.outputDir || './reports',
      format: config.format || 'xlsx',
      includeTrends: config.includeTrends ?? true,
      includeBottlenecks: config.includeBottlenecks ?? true,
      includeDepartmentRanking: config.includeDepartmentRanking ?? true,
      bottleneckThreshold: config.bottleneckThreshold ?? 0.3,
      trendGranularity: config.trendGranularity ?? 'hour',
    };

    this.analyzer = new TimelineAnalyzer({
      bottleneckThreshold: this.config.bottleneckThreshold,
      trendGranularity: this.config.trendGranularity,
    });
  }

  /**
   * 生成日报表
   * @param timelines 时间轴列表
   * @param date 日期（默认今天）
   * @returns 报表生成结果
   */
  generateDailyReport(timelines: Timeline[], date?: Date): ReportResult {
    const targetDate = date ? dayjs(date) : dayjs();
    const start = targetDate.startOf('day').toDate();
    const end = targetDate.endOf('day').toDate();

    const filteredTimelines = this.filterByTimeRange(timelines, start, end);
    const reportData = this.buildReportData(
      filteredTimelines,
      'daily',
      `日报表 - ${targetDate.format('YYYY-MM-DD')}`,
      start,
      end
    );

    return this.saveReport(reportData, `daily_${targetDate.format('YYYY-MM-DD')}`);
  }

  /**
   * 生成周报表
   * @param timelines 时间轴列表
   * @param date 日期（默认本周）
   * @returns 报表生成结果
   */
  generateWeeklyReport(timelines: Timeline[], date?: Date): ReportResult {
    const targetDate = date ? dayjs(date) : dayjs();
    const start = targetDate.startOf('isoWeek').toDate();
    const end = targetDate.endOf('isoWeek').toDate();

    const filteredTimelines = this.filterByTimeRange(timelines, start, end);
    const reportData = this.buildReportData(
      filteredTimelines,
      'weekly',
      `周报表 - ${targetDate.format('YYYY')}年第${targetDate.isoWeek()}周`,
      start,
      end
    );

    return this.saveReport(
      reportData,
      `weekly_${targetDate.format('YYYY')}_W${targetDate.isoWeek()}`
    );
  }

  /**
   * 生成月报表
   * @param timelines 时间轴列表
   * @param date 日期（默认本月）
   * @returns 报表生成结果
   */
  generateMonthlyReport(timelines: Timeline[], date?: Date): ReportResult {
    const targetDate = date ? dayjs(date) : dayjs();
    const start = targetDate.startOf('month').toDate();
    const end = targetDate.endOf('month').toDate();

    const filteredTimelines = this.filterByTimeRange(timelines, start, end);
    const reportData = this.buildReportData(
      filteredTimelines,
      'monthly',
      `月报表 - ${targetDate.format('YYYY年MM月')}`,
      start,
      end
    );

    return this.saveReport(reportData, `monthly_${targetDate.format('YYYY-MM')}`);
  }

  /**
   * 生成自定义时间范围报表
   * @param timelines 时间轴列表
   * @param start 开始时间
   * @param end 结束时间
   * @param title 报表标题
   * @returns 报表生成结果
   */
  generateCustomReport(
    timelines: Timeline[],
    start: Date,
    end: Date,
    title?: string
  ): ReportResult {
    const filteredTimelines = this.filterByTimeRange(timelines, start, end);
    const reportTitle =
      title ||
      `自定义报表 - ${dayjs(start).format('YYYY-MM-DD')} 至 ${dayjs(end).format('YYYY-MM-DD')}`;

    const reportData = this.buildReportData(filteredTimelines, 'custom', reportTitle, start, end);

    return this.saveReport(
      reportData,
      `custom_${dayjs(start).format('YYYYMMDD')}_${dayjs(end).format('YYYYMMDD')}`
    );
  }

  /**
   * 构建报表数据
   */
  private buildReportData(
    timelines: Timeline[],
    type: ReportType,
    title: string,
    start: Date,
    end: Date
  ): ReportData {
    // 基础统计
    const statistics = this.analyzer.analyze(timelines);

    // 各环节耗时统计
    const nodeDurationStats = this.analyzer.calculateNodeDurationStats(timelines);

    // 瓶颈分析
    const bottlenecks = this.config.includeBottlenecks
      ? this.analyzer.identifyBottlenecks(timelines)
      : [];

    // 趋势分析
    const trends =
      this.config.includeTrends && timelines.length > 0
        ? this.analyzer.analyzeTrends(timelines)
        : null;

    // 科室排名
    const departmentRanking = this.config.includeDepartmentRanking
      ? this.calculateDepartmentRanking(timelines)
      : [];

    // 超时分布
    const timeoutDistribution = this.calculateTimeoutDistribution(timelines);

    // 时段分布
    const hourlyDistribution = this.calculateHourlyDistribution(timelines);

    return {
      title,
      type,
      timeRange: { start, end },
      generatedAt: new Date(),
      statistics,
      nodeDurationStats,
      bottlenecks,
      trends,
      departmentRanking,
      timeoutDistribution,
      hourlyDistribution,
    };
  }

  /**
   * 按时间范围过滤时间轴
   */
  private filterByTimeRange(timelines: Timeline[], start: Date, end: Date): Timeline[] {
    return timelines.filter(t => {
      const createdAt = t.createdAt instanceof Date ? t.createdAt : new Date(t.createdAt);
      return createdAt >= start && createdAt <= end;
    });
  }

  /**
   * 计算科室排名
   */
  private calculateDepartmentRanking(timelines: Timeline[]): DepartmentRanking[] {
    const deptMap = new Map<string, Timeline[]>();

    for (const timeline of timelines) {
      const dept = timeline.department || '未知科室';
      const existing = deptMap.get(dept) || [];
      existing.push(timeline);
      deptMap.set(dept, existing);
    }

    const rankings: DepartmentRanking[] = [];
    let rank = 1;

    // 计算各科室指标并排序
    const deptStats = Array.from(deptMap.entries()).map(([deptName, deptTimelines]) => {
      const count = deptTimelines.length;
      const durations = deptTimelines.map(t => t.totalDuration).filter(d => d > 0);
      const avgDuration =
        durations.length > 0 ? durations.reduce((sum, d) => sum + d, 0) / durations.length : 0;
      const timeoutCount = deptTimelines.filter(t => t.hasTimeout).length;
      const timeoutRate = count > 0 ? timeoutCount / count : 0;

      // 综合评分：数量权重 0.4 + 超时率权重 0.4 + 效率权重 0.2
      // 超时率越低越好，效率越高越好
      const score =
        count * 0.4 +
        (1 - timeoutRate) * 100 * 0.4 +
        (avgDuration > 0 ? (1 / (avgDuration / 60000)) * 100 * 0.2 : 0);

      return {
        departmentCode: deptName,
        departmentName: deptName,
        count,
        avgDuration,
        timeoutCount,
        timeoutRate,
        score,
      };
    });

    // 按评分降序排序
    deptStats.sort((a, b) => b.score - a.score);

    for (const stat of deptStats) {
      rankings.push({
        rank: rank++,
        ...stat,
      });
    }

    return rankings;
  }

  /**
   * 计算超时分布
   */
  private calculateTimeoutDistribution(timelines: Timeline[]): TimeoutDistribution[] {
    const ranges = [
      { label: '0-5分钟', min: 0, max: 5 * 60 * 1000 },
      { label: '5-10分钟', min: 5 * 60 * 1000, max: 10 * 60 * 1000 },
      { label: '10-30分钟', min: 10 * 60 * 1000, max: 30 * 60 * 1000 },
      { label: '30-60分钟', min: 30 * 60 * 1000, max: 60 * 60 * 1000 },
      { label: '60分钟以上', min: 60 * 60 * 1000, max: Infinity },
    ];

    const timeoutDurations: number[] = [];

    for (const timeline of timelines) {
      for (const node of timeline.timeoutNodes) {
        if (node.duration) {
          timeoutDurations.push(node.duration);
        }
      }
    }

    const total = timeoutDurations.length;
    const distribution: TimeoutDistribution[] = [];

    for (const range of ranges) {
      const count = timeoutDurations.filter(d => d >= range.min && d < range.max).length;
      distribution.push({
        range: range.label,
        count,
        percentage: total > 0 ? count / total : 0,
      });
    }

    return distribution;
  }

  /**
   * 计算时段分布
   */
  private calculateHourlyDistribution(timelines: Timeline[]): HourlyDistribution[] {
    const hourMap = new Map<number, { count: number; timeoutCount: number }>();

    // 初始化所有时段
    for (let i = 0; i < 24; i++) {
      hourMap.set(i, { count: 0, timeoutCount: 0 });
    }

    for (const timeline of timelines) {
      const firstNode = timeline.nodes[0];
      if (firstNode) {
        const timestamp =
          firstNode.timestamp instanceof Date ? firstNode.timestamp : new Date(firstNode.timestamp);
        const hour = timestamp.getHours();

        const stat = hourMap.get(hour) || { count: 0, timeoutCount: 0 };
        stat.count++;
        if (timeline.hasTimeout) {
          stat.timeoutCount++;
        }
        hourMap.set(hour, stat);
      }
    }

    const distribution: HourlyDistribution[] = [];

    for (let i = 0; i < 24; i++) {
      const stat = hourMap.get(i) || { count: 0, timeoutCount: 0 };
      distribution.push({
        hour: i,
        label: `${String(i).padStart(2, '0')}:00-${String(i).padStart(2, '0')}:59`,
        count: stat.count,
        timeoutCount: stat.timeoutCount,
        timeoutRate: stat.count > 0 ? stat.timeoutCount / stat.count : 0,
      });
    }

    return distribution;
  }

  /**
   * 保存报表
   */
  private saveReport(reportData: ReportData, filename: string): ReportResult {
    // 确保输出目录存在
    if (!fs.existsSync(this.config.outputDir)) {
      fs.mkdirSync(this.config.outputDir, { recursive: true });
    }

    const ext =
      this.config.format === 'xlsx'
        ? 'xlsx'
        : this.config.format === 'csv'
          ? 'csv'
          : this.config.format === 'html'
            ? 'html'
            : 'json';

    const outputPath = path.join(this.config.outputDir, `${filename}.${ext}`);

    try {
      switch (this.config.format) {
        case 'json':
          this.saveAsJson(reportData, outputPath);
          break;
        case 'csv':
          this.saveAsCsv(reportData, outputPath);
          break;
        case 'xlsx':
          this.saveAsExcel(reportData, outputPath);
          break;
        case 'html':
          this.saveAsHtml(reportData, outputPath);
          break;
      }

      return {
        success: true,
        outputPath,
        reportType: reportData.type,
        timeRange: reportData.timeRange,
      };
    } catch (err) {
      return {
        success: false,
        outputPath,
        reportType: reportData.type,
        timeRange: reportData.timeRange,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  /**
   * 保存为 JSON 格式
   */
  private saveAsJson(reportData: ReportData, outputPath: string): void {
    const content = JSON.stringify(reportData, null, 2);
    fs.writeFileSync(outputPath, content, 'utf-8');
  }

  /**
   * 保存为 CSV 格式
   */
  private saveAsCsv(reportData: ReportData, outputPath: string): void {
    const lines: string[] = [];

    // 标题和基本信息
    lines.push(`报表标题,${reportData.title}`);
    lines.push(`生成时间,${this.formatDate(reportData.generatedAt)}`);
    lines.push(
      `统计时间范围,${this.formatDate(reportData.timeRange.start)} 至 ${this.formatDate(reportData.timeRange.end)}`
    );
    lines.push('');

    // 基础统计
    lines.push('=== 基础统计 ===');
    lines.push('统计项目,数值');
    lines.push(`总危急值数,${reportData.statistics.totalCriticalValues}`);
    lines.push(`平均流转时间,${formatDuration(reportData.statistics.avgDuration)}`);
    lines.push(`超时数量,${reportData.statistics.timeoutCount}`);
    lines.push(`超时率,${(reportData.statistics.timeoutRate * 100).toFixed(2)}%`);
    lines.push('');

    // 各状态数量
    lines.push('=== 各状态数量 ===');
    lines.push('状态,数量');
    for (const [status, count] of Object.entries(reportData.statistics.statusCounts)) {
      lines.push(`${status},${count}`);
    }
    lines.push('');

    // 各环节耗时
    lines.push('=== 各环节耗时统计 ===');
    lines.push('环节,平均耗时,最大耗时,最小耗时,中位数,样本数,超时数,超时率');
    for (const stat of reportData.nodeDurationStats) {
      lines.push(
        `${stat.nodeName},${formatDuration(stat.avgDuration)},${formatDuration(stat.maxDuration)},${formatDuration(stat.minDuration)},${formatDuration(stat.medianDuration)},${stat.count},${stat.timeoutCount},${(stat.timeoutRate * 100).toFixed(2)}%`
      );
    }
    lines.push('');

    // 瓶颈分析
    if (reportData.bottlenecks.length > 0) {
      lines.push('=== 瓶颈分析 ===');
      lines.push('环节,平均耗时,占比,超时数,是否瓶颈,原因');
      for (const bn of reportData.bottlenecks) {
        lines.push(
          `${bn.stage},${formatDuration(bn.avgDuration)},${(bn.percentage * 100).toFixed(2)}%,${bn.timeoutCount},${bn.isBottleneck ? '是' : '否'},${bn.reason || ''}`
        );
      }
      lines.push('');
    }

    // 科室排名
    if (reportData.departmentRanking.length > 0) {
      lines.push('=== 科室排名 ===');
      lines.push('排名,科室,危急值数,平均流转时间,超时数,超时率');
      for (const dept of reportData.departmentRanking) {
        lines.push(
          `${dept.rank},${dept.departmentName},${dept.count},${formatDuration(dept.avgDuration)},${dept.timeoutCount},${(dept.timeoutRate * 100).toFixed(2)}%`
        );
      }
      lines.push('');
    }

    // 超时分布
    lines.push('=== 超时分布 ===');
    lines.push('时长范围,数量,占比');
    for (const dist of reportData.timeoutDistribution) {
      lines.push(`${dist.range},${dist.count},${(dist.percentage * 100).toFixed(2)}%`);
    }
    lines.push('');

    // 时段分布
    lines.push('=== 时段分布 ===');
    lines.push('时段,危急值数,超时数,超时率');
    for (const hd of reportData.hourlyDistribution) {
      lines.push(
        `${hd.label},${hd.count},${hd.timeoutCount},${(hd.timeoutRate * 100).toFixed(2)}%`
      );
    }

    fs.writeFileSync(outputPath, lines.join('\n'), 'utf-8');
  }

  /**
   * 保存为 Excel 格式
   */
  private saveAsExcel(reportData: ReportData, outputPath: string): void {
    const workbook = XLSX.utils.book_new();

    // 概览工作表
    const overviewData = [
      { 项目: '报表标题', 内容: reportData.title },
      { 项目: '生成时间', 内容: this.formatDate(reportData.generatedAt) },
      { 项目: '统计开始时间', 内容: this.formatDate(reportData.timeRange.start) },
      { 项目: '统计结束时间', 内容: this.formatDate(reportData.timeRange.end) },
      { 项目: '总危急值数', 内容: reportData.statistics.totalCriticalValues },
      { 项目: '平均流转时间', 内容: formatDuration(reportData.statistics.avgDuration) },
      { 项目: '超时数量', 内容: reportData.statistics.timeoutCount },
      { 项目: '超时率', 内容: `${(reportData.statistics.timeoutRate * 100).toFixed(2)}%` },
    ];
    const overviewSheet = XLSX.utils.json_to_sheet(overviewData);
    XLSX.utils.book_append_sheet(workbook, overviewSheet, '概览');

    // 状态统计工作表
    const statusData = Object.entries(reportData.statistics.statusCounts).map(
      ([status, count]) => ({
        状态: status,
        数量: count,
      })
    );
    const statusSheet = XLSX.utils.json_to_sheet(statusData);
    XLSX.utils.book_append_sheet(workbook, statusSheet, '状态统计');

    // 环节耗时工作表
    const durationData = reportData.nodeDurationStats.map(stat => ({
      环节: stat.nodeName,
      平均耗时: formatDuration(stat.avgDuration),
      最大耗时: formatDuration(stat.maxDuration),
      最小耗时: formatDuration(stat.minDuration),
      中位数: formatDuration(stat.medianDuration),
      样本数: stat.count,
      超时数: stat.timeoutCount,
      超时率: `${(stat.timeoutRate * 100).toFixed(2)}%`,
    }));
    const durationSheet = XLSX.utils.json_to_sheet(durationData);
    XLSX.utils.book_append_sheet(workbook, durationSheet, '环节耗时');

    // 瓶颈分析工作表
    if (reportData.bottlenecks.length > 0) {
      const bottleneckData = reportData.bottlenecks.map(bn => ({
        环节: bn.stage,
        平均耗时: formatDuration(bn.avgDuration),
        占比: `${(bn.percentage * 100).toFixed(2)}%`,
        超时数: bn.timeoutCount,
        是否瓶颈: bn.isBottleneck ? '是' : '否',
        原因: bn.reason || '',
      }));
      const bottleneckSheet = XLSX.utils.json_to_sheet(bottleneckData);
      XLSX.utils.book_append_sheet(workbook, bottleneckSheet, '瓶颈分析');
    }

    // 科室排名工作表
    if (reportData.departmentRanking.length > 0) {
      const deptData = reportData.departmentRanking.map(dept => ({
        排名: dept.rank,
        科室: dept.departmentName,
        危急值数: dept.count,
        平均流转时间: formatDuration(dept.avgDuration),
        超时数: dept.timeoutCount,
        超时率: `${(dept.timeoutRate * 100).toFixed(2)}%`,
      }));
      const deptSheet = XLSX.utils.json_to_sheet(deptData);
      XLSX.utils.book_append_sheet(workbook, deptSheet, '科室排名');
    }

    // 超时分布工作表
    const timeoutData = reportData.timeoutDistribution.map(dist => ({
      时长范围: dist.range,
      数量: dist.count,
      占比: `${(dist.percentage * 100).toFixed(2)}%`,
    }));
    const timeoutSheet = XLSX.utils.json_to_sheet(timeoutData);
    XLSX.utils.book_append_sheet(workbook, timeoutSheet, '超时分布');

    // 时段分布工作表
    const hourlyData = reportData.hourlyDistribution.map(hd => ({
      时段: hd.label,
      危急值数: hd.count,
      超时数: hd.timeoutCount,
      超时率: `${(hd.timeoutRate * 100).toFixed(2)}%`,
    }));
    const hourlySheet = XLSX.utils.json_to_sheet(hourlyData);
    XLSX.utils.book_append_sheet(workbook, hourlySheet, '时段分布');

    // 趋势数据工作表
    if (reportData.trends && reportData.trends.dataPoints.length > 0) {
      const trendData = reportData.trends.dataPoints.map(dp => ({
        时间: this.formatDate(dp.date),
        危急值数: dp.count,
        平均流转时间: formatDuration(dp.avgDuration),
        超时数: dp.timeoutCount,
        超时率: `${(dp.timeoutRate * 100).toFixed(2)}%`,
      }));
      const trendSheet = XLSX.utils.json_to_sheet(trendData);
      XLSX.utils.book_append_sheet(workbook, trendSheet, '趋势数据');
    }

    XLSX.writeFile(workbook, outputPath);
  }

  /**
   * 保存为 HTML 格式
   */
  private saveAsHtml(reportData: ReportData, outputPath: string): void {
    const html = this.generateHtmlReport(reportData);
    fs.writeFileSync(outputPath, html, 'utf-8');
  }

  /**
   * 生成 HTML 报表
   */
  private generateHtmlReport(reportData: ReportData): string {
    const sections: string[] = [];

    // 标题
    sections.push(`
      <header class="report-header">
        <h1>${reportData.title}</h1>
        <p class="report-meta">
          生成时间：${this.formatDate(reportData.generatedAt)} |
          统计范围：${this.formatDate(reportData.timeRange.start)} 至 ${this.formatDate(reportData.timeRange.end)}
        </p>
      </header>
    `);

    // 概览卡片
    sections.push(`
      <section class="overview-section">
        <h2>概览</h2>
        <div class="stats-cards">
          <div class="stat-card">
            <div class="stat-value">${reportData.statistics.totalCriticalValues}</div>
            <div class="stat-label">总危急值数</div>
          </div>
          <div class="stat-card">
            <div class="stat-value">${formatDuration(reportData.statistics.avgDuration)}</div>
            <div class="stat-label">平均流转时间</div>
          </div>
          <div class="stat-card ${reportData.statistics.timeoutCount > 0 ? 'warning' : ''}">
            <div class="stat-value">${reportData.statistics.timeoutCount}</div>
            <div class="stat-label">超时数量</div>
          </div>
          <div class="stat-card ${reportData.statistics.timeoutRate > 0.1 ? 'danger' : reportData.statistics.timeoutRate > 0.05 ? 'warning' : ''}">
            <div class="stat-value">${(reportData.statistics.timeoutRate * 100).toFixed(1)}%</div>
            <div class="stat-label">超时率</div>
          </div>
        </div>
      </section>
    `);

    // 环节耗时
    sections.push(`
      <section class="duration-section">
        <h2>各环节耗时统计</h2>
        <table class="data-table">
          <thead>
            <tr>
              <th>环节</th>
              <th>平均耗时</th>
              <th>最大耗时</th>
              <th>最小耗时</th>
              <th>样本数</th>
              <th>超时率</th>
            </tr>
          </thead>
          <tbody>
            ${reportData.nodeDurationStats
              .map(
                stat => `
              <tr>
                <td>${stat.nodeName}</td>
                <td>${formatDuration(stat.avgDuration)}</td>
                <td>${formatDuration(stat.maxDuration)}</td>
                <td>${formatDuration(stat.minDuration)}</td>
                <td>${stat.count}</td>
                <td class="${stat.timeoutRate > 0.1 ? 'text-danger' : ''}">${(stat.timeoutRate * 100).toFixed(1)}%</td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </section>
    `);

    // 瓶颈分析
    if (reportData.bottlenecks.length > 0) {
      const bottleneckList = reportData.bottlenecks.filter(bn => bn.isBottleneck);
      sections.push(`
        <section class="bottleneck-section">
          <h2>瓶颈分析 ${bottleneckList.length > 0 ? `<span class="badge badge-warning">${bottleneckList.length} 个瓶颈</span>` : ''}</h2>
          <table class="data-table">
            <thead>
              <tr>
                <th>环节</th>
                <th>平均耗时</th>
                <th>占比</th>
                <th>超时数</th>
                <th>是否瓶颈</th>
                <th>建议</th>
              </tr>
            </thead>
            <tbody>
              ${reportData.bottlenecks
                .map(
                  bn => `
                <tr class="${bn.isBottleneck ? 'row-warning' : ''}">
                  <td>${bn.stage}</td>
                  <td>${formatDuration(bn.avgDuration)}</td>
                  <td>${(bn.percentage * 100).toFixed(1)}%</td>
                  <td>${bn.timeoutCount}</td>
                  <td>${bn.isBottleneck ? '<span class="badge badge-danger">是</span>' : '否'}</td>
                  <td>${bn.reason || '-'}</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </section>
      `);
    }

    // 科室排名
    if (reportData.departmentRanking.length > 0) {
      sections.push(`
        <section class="department-section">
          <h2>科室排名</h2>
          <table class="data-table">
            <thead>
              <tr>
                <th>排名</th>
                <th>科室</th>
                <th>危急值数</th>
                <th>平均流转时间</th>
                <th>超时数</th>
                <th>超时率</th>
              </tr>
            </thead>
            <tbody>
              ${reportData.departmentRanking
                .slice(0, 10)
                .map(
                  dept => `
                <tr>
                  <td>${dept.rank <= 3 ? `<span class="rank-badge rank-${dept.rank}">${dept.rank}</span>` : dept.rank}</td>
                  <td>${dept.departmentName}</td>
                  <td>${dept.count}</td>
                  <td>${formatDuration(dept.avgDuration)}</td>
                  <td>${dept.timeoutCount}</td>
                  <td class="${dept.timeoutRate > 0.1 ? 'text-danger' : ''}">${(dept.timeoutRate * 100).toFixed(1)}%</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </section>
      `);
    }

    // 超时分布
    sections.push(`
      <section class="timeout-dist-section">
        <h2>超时分布</h2>
        <table class="data-table">
          <thead>
            <tr>
              <th>时长范围</th>
              <th>数量</th>
              <th>占比</th>
            </tr>
          </thead>
          <tbody>
            ${reportData.timeoutDistribution
              .map(
                dist => `
              <tr>
                <td>${dist.range}</td>
                <td>${dist.count}</td>
                <td>${(dist.percentage * 100).toFixed(1)}%</td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </section>
    `);

    // 时段分布
    const peakHours = reportData.hourlyDistribution
      .filter(hd => hd.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 3);

    sections.push(`
      <section class="hourly-dist-section">
        <h2>时段分布 ${peakHours.length > 0 ? `<span class="text-muted">高峰时段：${peakHours.map(h => h.label).join('、')}</span>` : ''}</h2>
        <div class="hourly-chart">
          ${reportData.hourlyDistribution
            .map(
              hd => `
            <div class="hourly-bar-container">
              <div class="hourly-bar" style="height: ${Math.max((hd.count / Math.max(...reportData.hourlyDistribution.map(h => h.count))) * 100, 0)}%; background-color: ${hd.timeoutRate > 0.1 ? '#e74c3c' : hd.timeoutRate > 0.05 ? '#f39c12' : '#3498db'};"></div>
              <div class="hourly-label">${hd.hour}</div>
              <div class="hourly-count">${hd.count > 0 ? hd.count : ''}</div>
            </div>
          `
            )
            .join('')}
        </div>
      </section>
    `);

    return `
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${reportData.title}</title>
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
      background-color: #f5f5f5;
      color: #333;
      line-height: 1.6;
    }
    .container {
      max-width: 1200px;
      margin: 0 auto;
      padding: 20px;
    }
    .report-header {
      text-align: center;
      padding: 30px 0;
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      color: white;
      margin-bottom: 30px;
      border-radius: 8px;
    }
    .report-header h1 {
      font-size: 28px;
      margin-bottom: 10px;
    }
    .report-meta {
      opacity: 0.9;
      font-size: 14px;
    }
    section {
      background: white;
      border-radius: 8px;
      padding: 20px;
      margin-bottom: 20px;
      box-shadow: 0 2px 4px rgba(0,0,0,0.1);
    }
    section h2 {
      font-size: 18px;
      margin-bottom: 15px;
      padding-bottom: 10px;
      border-bottom: 2px solid #eee;
    }
    .stats-cards {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 15px;
    }
    .stat-card {
      background: #f8f9fa;
      border-radius: 8px;
      padding: 20px;
      text-align: center;
    }
    .stat-card.warning {
      background: #fff3cd;
    }
    .stat-card.danger {
      background: #f8d7da;
    }
    .stat-value {
      font-size: 32px;
      font-weight: bold;
      color: #333;
    }
    .stat-label {
      font-size: 14px;
      color: #666;
      margin-top: 5px;
    }
    .data-table {
      width: 100%;
      border-collapse: collapse;
    }
    .data-table th,
    .data-table td {
      padding: 12px;
      text-align: left;
      border-bottom: 1px solid #eee;
    }
    .data-table th {
      background: #f8f9fa;
      font-weight: 600;
    }
    .data-table tr:hover {
      background: #f8f9fa;
    }
    .row-warning {
      background: #fff3cd !important;
    }
    .text-danger {
      color: #e74c3c;
      font-weight: bold;
    }
    .text-muted {
      font-size: 14px;
      color: #666;
      font-weight: normal;
      margin-left: 10px;
    }
    .badge {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 4px;
      font-size: 12px;
      font-weight: bold;
    }
    .badge-warning {
      background: #f39c12;
      color: white;
    }
    .badge-danger {
      background: #e74c3c;
      color: white;
    }
    .rank-badge {
      display: inline-block;
      width: 24px;
      height: 24px;
      line-height: 24px;
      text-align: center;
      border-radius: 50%;
      font-weight: bold;
      color: white;
    }
    .rank-1 {
      background: #ffd700;
    }
    .rank-2 {
      background: #c0c0c0;
    }
    .rank-3 {
      background: #cd7f32;
    }
    .hourly-chart {
      display: flex;
      align-items: flex-end;
      height: 200px;
      gap: 2px;
      padding: 10px 0;
    }
    .hourly-bar-container {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      height: 100%;
    }
    .hourly-bar {
      width: 100%;
      max-width: 30px;
      border-radius: 2px 2px 0 0;
      transition: height 0.3s;
    }
    .hourly-label {
      font-size: 10px;
      color: #666;
      margin-top: 5px;
    }
    .hourly-count {
      font-size: 10px;
      color: #333;
      position: relative;
      top: -5px;
    }
    @media print {
      body {
        background: white;
      }
      section {
        box-shadow: none;
        break-inside: avoid;
      }
    }
  </style>
</head>
<body>
  <div class="container">
    ${sections.join('')}
  </div>
</body>
</html>
    `;
  }

  /**
   * 格式化日期
   */
  private formatDate(date: Date | string): string {
    if (!date) return '';
    const d = date instanceof Date ? date : new Date(date);
    if (isNaN(d.getTime())) return String(date);
    return dayjs(d).format('YYYY-MM-DD HH:mm:ss');
  }
}

/**
 * 创建报表生成器实例
 * @param config 配置选项
 * @returns 报表生成器实例
 */
export function createReportGenerator(config?: ReportConfig): ReportGenerator {
  return new ReportGenerator(config);
}

/**
 * 快捷函数：生成日报表
 * @param timelines 时间轴列表
 * @param config 配置选项
 * @param date 日期
 * @returns 报表生成结果
 */
export function generateDailyReport(
  timelines: Timeline[],
  config?: ReportConfig,
  date?: Date
): ReportResult {
  const generator = new ReportGenerator(config);
  return generator.generateDailyReport(timelines, date);
}

/**
 * 快捷函数：生成周报表
 * @param timelines 时间轴列表
 * @param config 配置选项
 * @param date 日期
 * @returns 报表生成结果
 */
export function generateWeeklyReport(
  timelines: Timeline[],
  config?: ReportConfig,
  date?: Date
): ReportResult {
  const generator = new ReportGenerator(config);
  return generator.generateWeeklyReport(timelines, date);
}

/**
 * 快捷函数：生成月报表
 * @param timelines 时间轴列表
 * @param config 配置选项
 * @param date 日期
 * @returns 报表生成结果
 */
export function generateMonthlyReport(
  timelines: Timeline[],
  config?: ReportConfig,
  date?: Date
): ReportResult {
  const generator = new ReportGenerator(config);
  return generator.generateMonthlyReport(timelines, date);
}

/**
 * 快捷函数：生成自定义报表
 * @param timelines 时间轴列表
 * @param start 开始时间
 * @param end 结束时间
 * @param config 配置选项
 * @param title 报表标题
 * @returns 报表生成结果
 */
export function generateCustomReport(
  timelines: Timeline[],
  start: Date,
  end: Date,
  config?: ReportConfig,
  title?: string
): ReportResult {
  const generator = new ReportGenerator(config);
  return generator.generateCustomReport(timelines, start, end, title);
}
