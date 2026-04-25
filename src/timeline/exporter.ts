/**
 * 时间轴导出器
 * 支持将时间轴数据导出为 JSON、CSV、Excel 格式
 */

import * as fs from 'fs';
import * as path from 'path';
import * as XLSX from 'xlsx';
import { Timeline, TimelineNode, ExportOptions, Statistics } from '../types';
import { formatDuration, formatDurationShort } from '../utils';

/**
 * 导出器配置
 */
export interface ExporterConfig {
  /** 默认输出目录 */
  outputDir?: string;
  /** 是否格式化 JSON */
  prettyJson?: boolean;
  /** CSV 分隔符 */
  csvDelimiter?: string;
  /** 是否包含表头 */
  includeHeader?: boolean;
}

/**
 * 导出结果
 */
export interface ExportResult {
  /** 是否成功 */
  success: boolean;
  /** 输出文件路径 */
  outputPath: string;
  /** 导出记录数 */
  recordCount: number;
  /** 错误信息 */
  error?: string;
}

/**
 * 时间轴导出器类
 */
export class TimelineExporter {
  private config: Required<ExporterConfig>;

  constructor(config: ExporterConfig = {}) {
    this.config = {
      outputDir: config.outputDir || './output',
      prettyJson: config.prettyJson ?? true,
      csvDelimiter: config.csvDelimiter || ',',
      includeHeader: config.includeHeader ?? true,
    };
  }

  /**
   * 导出时间轴数据
   * @param timelines 时间轴列表
   * @param options 导出选项
   * @returns 导出结果
   */
  export(timelines: Timeline[], options: ExportOptions): ExportResult {
    const format = options.format;
    const outputPath = options.outputPath;

    // 确保输出目录存在
    const dir = path.dirname(outputPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    try {
      switch (format) {
        case 'json':
          return this.exportJson(timelines, outputPath, options);
        case 'csv':
          return this.exportCsv(timelines, outputPath, options);
        case 'xlsx':
          return this.exportExcel(timelines, outputPath, options);
        default:
          return {
            success: false,
            outputPath,
            recordCount: 0,
            error: `不支持的导出格式: ${format}`,
          };
      }
    } catch (err) {
      return {
        success: false,
        outputPath,
        recordCount: 0,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  /**
   * 导出为 JSON 格式
   */
  private exportJson(
    timelines: Timeline[],
    outputPath: string,
    options: ExportOptions
  ): ExportResult {
    // 过滤时间范围
    let filteredTimelines = this.filterByTimeRange(timelines, options.timeRange);

    // 移除原始数据（如果不需要）
    if (!options.includeRaw) {
      filteredTimelines = this.removeRawData(filteredTimelines);
    }

    // 默认包含统计信息（除非明确设为 false）
    const includeStats = options.includeStats !== false;

    const output = includeStats
      ? {
          exportedAt: new Date().toISOString(),
          count: filteredTimelines.length,
          timelines: filteredTimelines,
        }
      : filteredTimelines;

    const content = this.config.prettyJson
      ? JSON.stringify(output, null, 2)
      : JSON.stringify(output);

    fs.writeFileSync(outputPath, content, 'utf-8');

    return {
      success: true,
      outputPath,
      recordCount: filteredTimelines.length,
    };
  }

  /**
   * 导出为 CSV 格式
   */
  private exportCsv(
    timelines: Timeline[],
    outputPath: string,
    options: ExportOptions
  ): ExportResult {
    // 过滤时间范围
    const filteredTimelines = this.filterByTimeRange(timelines, options.timeRange);

    // 转换为扁平化记录
    const records = this.flattenTimelines(filteredTimelines, options.includeRaw);

    if (records.length === 0) {
      fs.writeFileSync(outputPath, '', 'utf-8');
      return {
        success: true,
        outputPath,
        recordCount: 0,
      };
    }

    // 生成 CSV 内容
    const headers = Object.keys(records[0]);
    const lines: string[] = [];

    // 添加表头
    if (this.config.includeHeader) {
      lines.push(headers.join(this.config.csvDelimiter));
    }

    // 添加数据行
    for (const record of records) {
      const values = headers.map(h => this.formatCsvValue(record[h]));
      lines.push(values.join(this.config.csvDelimiter));
    }

    fs.writeFileSync(outputPath, lines.join('\n'), 'utf-8');

    return {
      success: true,
      outputPath,
      recordCount: records.length,
    };
  }

  /**
   * 导出为 Excel 格式
   */
  private exportExcel(
    timelines: Timeline[],
    outputPath: string,
    options: ExportOptions
  ): ExportResult {
    // 过滤时间范围
    const filteredTimelines = this.filterByTimeRange(timelines, options.timeRange);

    // 创建工作簿
    const workbook = XLSX.utils.book_new();

    // 添加时间轴概览工作表
    const overviewData = this.createOverviewSheet(filteredTimelines);
    const overviewSheet = XLSX.utils.json_to_sheet(overviewData);
    XLSX.utils.book_append_sheet(workbook, overviewSheet, '时间轴概览');

    // 添加节点详情工作表
    const nodesData = this.createNodesSheet(filteredTimelines);
    const nodesSheet = XLSX.utils.json_to_sheet(nodesData);
    XLSX.utils.book_append_sheet(workbook, nodesSheet, '节点详情');

    // 添加超时记录工作表（如果有超时）
    const timeoutData = this.createTimeoutSheet(filteredTimelines);
    if (timeoutData.length > 0) {
      const timeoutSheet = XLSX.utils.json_to_sheet(timeoutData);
      XLSX.utils.book_append_sheet(workbook, timeoutSheet, '超时记录');
    }

    // 写入文件
    XLSX.writeFile(workbook, outputPath);

    return {
      success: true,
      outputPath,
      recordCount: filteredTimelines.length,
    };
  }

  /**
   * 按时间范围过滤时间轴
   */
  private filterByTimeRange(
    timelines: Timeline[],
    timeRange?: { start: Date; end: Date }
  ): Timeline[] {
    if (!timeRange) {
      return timelines;
    }

    return timelines.filter(t => {
      const createdAt = t.createdAt instanceof Date ? t.createdAt : new Date(t.createdAt);
      return createdAt >= timeRange.start && createdAt <= timeRange.end;
    });
  }

  /**
   * 移除原始数据
   */
  private removeRawData(timelines: Timeline[]): Timeline[] {
    return timelines.map(t => ({
      ...t,
      nodes: t.nodes.map(n => {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { extra, ...rest } = n;
        return rest as TimelineNode;
      }),
    }));
  }

  /**
   * 扁平化时间轴数据（用于 CSV 导出）
   */
  private flattenTimelines(
    timelines: Timeline[],
    includeExtra: boolean = false
  ): Record<string, unknown>[] {
    const records: Record<string, unknown>[] = [];

    for (const timeline of timelines) {
      // 每个节点生成一条记录
      for (const node of timeline.nodes) {
        const record: Record<string, unknown> = {
          时间轴ID: timeline.id,
          危急值ID: timeline.criticalValueId,
          患者ID: timeline.patientId,
          患者姓名: timeline.patientName,
          检验项目: timeline.testName,
          科室: timeline.department,
          病区: timeline.ward || '',
          床号: timeline.bedNo || '',
          节点类型: node.type,
          节点名称: node.name,
          时间戳: this.formatDate(node.timestamp),
          操作人: node.operatorName || '',
          耗时: node.duration !== undefined ? formatDurationShort(node.duration) : '',
          是否超时: node.isTimeout ? '是' : '否',
          总流转时间: formatDurationShort(timeline.totalDuration),
          是否存在超时: timeline.hasTimeout ? '是' : '否',
        };

        if (includeExtra && node.extra) {
          record['检验项目'] = node.extra.testName || '';
          record['结果值'] = node.extra.resultValue || '';
          record['危急类型'] = node.extra.criticalType || '';
        }

        records.push(record);
      }
    }

    return records;
  }

  /**
   * 创建时间轴概览工作表数据
   */
  private createOverviewSheet(timelines: Timeline[]): Record<string, unknown>[] {
    return timelines.map(t => ({
      时间轴ID: t.id,
      危急值ID: t.criticalValueId,
      患者ID: t.patientId,
      患者姓名: t.patientName,
      检验项目: t.testName,
      科室: t.department,
      病区: t.ward || '',
      床号: t.bedNo || '',
      节点数: t.nodes.length,
      总流转时间: formatDuration(t.totalDuration),
      总流转时间_毫秒: t.totalDuration,
      是否存在超时: t.hasTimeout ? '是' : '否',
      超时节点数: t.timeoutNodes.length,
      创建时间: this.formatDate(t.createdAt),
      更新时间: this.formatDate(t.updatedAt),
    }));
  }

  /**
   * 创建节点详情工作表数据
   */
  private createNodesSheet(timelines: Timeline[]): Record<string, unknown>[] {
    const records: Record<string, unknown>[] = [];

    for (const timeline of timelines) {
      for (const node of timeline.nodes) {
        records.push({
          时间轴ID: timeline.id,
          危急值ID: node.criticalValueId,
          节点ID: node.id,
          节点类型: node.type,
          节点名称: node.name,
          时间戳: this.formatDate(node.timestamp),
          操作人工号: node.operatorId || '',
          操作人姓名: node.operatorName || '',
          科室: node.department || '',
          病区: node.ward || '',
          耗时_毫秒: node.duration || 0,
          耗时: node.duration ? formatDuration(node.duration) : '',
          是否超时: node.isTimeout ? '是' : '否',
        });
      }
    }

    return records;
  }

  /**
   * 创建超时记录工作表数据
   */
  private createTimeoutSheet(timelines: Timeline[]): Record<string, unknown>[] {
    const records: Record<string, unknown>[] = [];

    for (const timeline of timelines) {
      for (const node of timeline.timeoutNodes) {
        records.push({
          时间轴ID: timeline.id,
          危急值ID: node.criticalValueId,
          节点类型: node.type,
          节点名称: node.name,
          时间戳: this.formatDate(node.timestamp),
          科室: node.department || '',
          病区: node.ward || '',
          超时时长: node.duration ? formatDuration(node.duration) : '',
        });
      }
    }

    return records;
  }

  /**
   * 格式化 CSV 值
   */
  private formatCsvValue(value: unknown): string {
    if (value === null || value === undefined) {
      return '';
    }

    const str = String(value);

    // 如果包含分隔符、引号或换行符，需要用引号包裹
    if (str.includes(this.config.csvDelimiter) || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }

    return str;
  }

  /**
   * 格式化日期
   */
  private formatDate(date: Date | string): string {
    if (!date) {
      return '';
    }

    const d = date instanceof Date ? date : new Date(date);

    if (isNaN(d.getTime())) {
      return String(date);
    }

    return d.toISOString().replace('T', ' ').substring(0, 19);
  }

  /**
   * 导出统计报告
   * @param stats 统计数据
   * @param outputPath 输出路径
   * @param format 导出格式
   */
  exportStatistics(
    stats: Statistics,
    outputPath: string,
    format: 'json' | 'csv' | 'xlsx'
  ): ExportResult {
    try {
      // 确保输出目录存在
      const dir = path.dirname(outputPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      switch (format) {
        case 'json':
          return this.exportStatsJson(stats, outputPath);
        case 'csv':
          return this.exportStatsCsv(stats, outputPath);
        case 'xlsx':
          return this.exportStatsExcel(stats, outputPath);
        default:
          return {
            success: false,
            outputPath,
            recordCount: 0,
            error: `不支持的导出格式: ${format}`,
          };
      }
    } catch (err) {
      return {
        success: false,
        outputPath,
        recordCount: 0,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  /**
   * 导出统计报告为 JSON
   */
  private exportStatsJson(stats: Statistics, outputPath: string): ExportResult {
    const content = JSON.stringify(stats, null, 2);
    fs.writeFileSync(outputPath, content, 'utf-8');

    return {
      success: true,
      outputPath,
      recordCount: 1,
    };
  }

  /**
   * 导出统计报告为 CSV
   */
  private exportStatsCsv(stats: Statistics, outputPath: string): ExportResult {
    const lines: string[] = [];

    // 基本信息
    lines.push('统计项目,数值');
    lines.push(`统计开始时间,${this.formatDate(stats.timeRange.start)}`);
    lines.push(`统计结束时间,${this.formatDate(stats.timeRange.end)}`);
    lines.push(`总危急值数,${stats.totalCriticalValues}`);
    lines.push(`平均流转时间,${formatDuration(stats.avgDuration)}`);
    lines.push(`超时数量,${stats.timeoutCount}`);
    lines.push(`超时率,${(stats.timeoutRate * 100).toFixed(2)}%`);

    // 各状态数量
    lines.push('');
    lines.push('状态,数量');
    for (const [status, count] of Object.entries(stats.statusCounts)) {
      lines.push(`${status},${count}`);
    }

    // 各环节平均耗时
    lines.push('');
    lines.push('环节,平均耗时');
    for (const [node, duration] of Object.entries(stats.avgDurationsByNode)) {
      lines.push(`${node},${formatDuration(duration)}`);
    }

    // 各科室统计
    lines.push('');
    lines.push('科室,危急值数,平均流转时间,超时数,超时率');
    for (const dept of stats.departmentStats) {
      lines.push(
        `${dept.departmentName},${dept.count},${formatDuration(dept.avgDuration)},${dept.timeoutCount},${(dept.timeoutRate * 100).toFixed(2)}%`
      );
    }

    fs.writeFileSync(outputPath, lines.join('\n'), 'utf-8');

    return {
      success: true,
      outputPath,
      recordCount: 1,
    };
  }

  /**
   * 导出统计报告为 Excel
   */
  private exportStatsExcel(stats: Statistics, outputPath: string): ExportResult {
    const workbook = XLSX.utils.book_new();

    // 概览工作表
    const overviewData = [
      { 统计项目: '统计开始时间', 数值: this.formatDate(stats.timeRange.start) },
      { 统计项目: '统计结束时间', 数值: this.formatDate(stats.timeRange.end) },
      { 统计项目: '总危急值数', 数值: stats.totalCriticalValues },
      { 统计项目: '平均流转时间', 数值: formatDuration(stats.avgDuration) },
      { 统计项目: '超时数量', 数值: stats.timeoutCount },
      { 统计项目: '超时率', 数值: `${(stats.timeoutRate * 100).toFixed(2)}%` },
    ];
    const overviewSheet = XLSX.utils.json_to_sheet(overviewData);
    XLSX.utils.book_append_sheet(workbook, overviewSheet, '概览');

    // 状态统计工作表
    const statusData = Object.entries(stats.statusCounts).map(([status, count]) => ({
      状态: status,
      数量: count,
    }));
    const statusSheet = XLSX.utils.json_to_sheet(statusData);
    XLSX.utils.book_append_sheet(workbook, statusSheet, '状态统计');

    // 环节耗时工作表
    const durationData = Object.entries(stats.avgDurationsByNode).map(([node, duration]) => ({
      环节: node,
      平均耗时: formatDuration(duration),
      平均耗时_毫秒: duration,
    }));
    const durationSheet = XLSX.utils.json_to_sheet(durationData);
    XLSX.utils.book_append_sheet(workbook, durationSheet, '环节耗时');

    // 科室统计工作表
    const deptData = stats.departmentStats.map(d => ({
      科室代码: d.departmentCode,
      科室名称: d.departmentName,
      危急值数: d.count,
      平均流转时间: formatDuration(d.avgDuration),
      平均流转时间_毫秒: d.avgDuration,
      超时数: d.timeoutCount,
      超时率: `${(d.timeoutRate * 100).toFixed(2)}%`,
    }));
    const deptSheet = XLSX.utils.json_to_sheet(deptData);
    XLSX.utils.book_append_sheet(workbook, deptSheet, '科室统计');

    XLSX.writeFile(workbook, outputPath);

    return {
      success: true,
      outputPath,
      recordCount: 1,
    };
  }
}

/**
 * 创建导出器实例
 * @param config 配置选项
 * @returns 导出器实例
 */
export function createTimelineExporter(config?: ExporterConfig): TimelineExporter {
  return new TimelineExporter(config);
}

/**
 * 快捷函数：导出时间轴数据
 * @param timelines 时间轴列表
 * @param options 导出选项
 * @returns 导出结果
 */
export function exportTimelines(timelines: Timeline[], options: ExportOptions): ExportResult {
  const exporter = new TimelineExporter();
  return exporter.export(timelines, options);
}

/**
 * 快捷函数：导出统计报告
 * @param stats 统计数据
 * @param outputPath 输出路径
 * @param format 导出格式
 * @returns 导出结果
 */
export function exportStatistics(
  stats: Statistics,
  outputPath: string,
  format: 'json' | 'csv' | 'xlsx'
): ExportResult {
  const exporter = new TimelineExporter();
  return exporter.exportStatistics(stats, outputPath, format);
}
