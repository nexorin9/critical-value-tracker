/**
 * 预警生成器
 * 根据规则检测结果生成预警信息
 */

import { Alert, AlertLevel, Timeline } from '../types';
import { RuleResult } from './engine';
import { generateId, formatDuration, getLogger, Logger } from '../utils';

/**
 * 预警生成器配置
 */
export interface AlertGeneratorConfig {
  /** 是否启用去重 */
  enableDeduplication?: boolean;
  /** 去重时间窗口（毫秒），默认5分钟 */
  dedupWindow?: number;
  /** 是否合并相似预警 */
  enableMerge?: boolean;
  /** 日志记录器 */
  logger?: Logger;
  /** 预警级别阈值配置 */
  levelThresholds?: LevelThresholds;
}

/**
 * 预警级别阈值配置
 */
export interface LevelThresholds {
  /** INFO 级别阈值（毫秒） */
  info?: number;
  /** WARNING 级别阈值（毫秒） */
  warning?: number;
  /** ERROR 级别阈值（毫秒） */
  error?: number;
  /** CRITICAL 级别阈值（毫秒） */
  critical?: number;
}

/**
 * 预警去重键
 */
interface AlertDedupKey {
  criticalValueId: string;
  ruleId: string;
  fromNodeTimestamp: number;
}

/**
 * 预警生成器类
 * 负责将规则执行结果转换为预警信息
 */
export class AlertGenerator {
  private config: Required<AlertGeneratorConfig>;
  private logger: Logger;
  private alertCache: Map<string, Alert> = new Map();
  private dedupCache: Map<string, Date> = new Map();

  constructor(config?: AlertGeneratorConfig) {
    this.config = {
      enableDeduplication: config?.enableDeduplication ?? true,
      dedupWindow: config?.dedupWindow ?? 5 * 60 * 1000, // 5分钟
      enableMerge: config?.enableMerge ?? true,
      logger: config?.logger ?? getLogger(),
      levelThresholds: config?.levelThresholds ?? {
        info: 10 * 60 * 1000, // 10分钟
        warning: 20 * 60 * 1000, // 20分钟
        error: 30 * 60 * 1000, // 30分钟
        critical: 60 * 60 * 1000, // 60分钟
      },
    };
    this.logger = this.config.logger;
  }

  /**
   * 生成预警信息
   * @param result 规则执行结果
   * @param timeline 时间轴
   * @returns 预警信息或 null（如果未触发或被去重）
   */
  generate(result: RuleResult, timeline: Timeline): Alert | null {
    // 未触发的规则不生成预警
    if (!result.triggered) {
      return null;
    }

    // 去重检查
    if (this.config.enableDeduplication && this.isDuplicate(result, timeline)) {
      this.logger.debug('预警已去重', {
        ruleId: result.ruleId,
        criticalValueId: timeline.criticalValueId,
      });
      return null;
    }

    // 构建预警信息
    const alert = this.buildAlert(result, timeline);

    // 缓存预警
    this.cacheAlert(alert, result);

    this.logger.info('预警已生成', {
      alertId: alert.id,
      ruleId: result.ruleId,
      level: alert.level,
      criticalValueId: timeline.criticalValueId,
    });

    return alert;
  }

  /**
   * 批量生成预警信息
   * @param results 规则执行结果列表
   * @param timeline 时间轴
   * @returns 预警信息列表
   */
  generateBatch(results: RuleResult[], timeline: Timeline): Alert[] {
    const alerts: Alert[] = [];

    for (const result of results) {
      const alert = this.generate(result, timeline);
      if (alert) {
        alerts.push(alert);
      }
    }

    // 如果启用合并，尝试合并相似预警
    if (this.config.enableMerge && alerts.length > 1) {
      return this.mergeAlerts(alerts);
    }

    return alerts;
  }

  /**
   * 从多个时间轴生成预警
   * @param resultsMap 时间轴ID到规则结果的映射
   * @param timelines 时间轴列表
   * @returns 预警信息列表
   */
  generateFromTimelines(resultsMap: Map<string, RuleResult[]>, timelines: Timeline[]): Alert[] {
    const allAlerts: Alert[] = [];

    for (const timeline of timelines) {
      const results = resultsMap.get(timeline.id);
      if (results) {
        const alerts = this.generateBatch(results, timeline);
        allAlerts.push(...alerts);
      }
    }

    return allAlerts;
  }

  /**
   * 构建预警信息
   * @param result 规则执行结果
   * @param timeline 时间轴
   * @returns 预警信息
   */
  private buildAlert(result: RuleResult, timeline: Timeline): Alert {
    const timeoutDuration = result.timeoutDuration ?? 0;
    const expectedDuration = result.expectedDuration ?? 0;
    const timeoutAmount = timeoutDuration - expectedDuration;

    // 确定预警级别
    const level = this.determineAlertLevel(result, timeoutAmount);

    // 构建预警内容
    const content = this.buildAlertContent(result, timeline, timeoutAmount);

    return {
      id: generateId('alert'),
      criticalValueId: timeline.criticalValueId,
      timelineId: timeline.id,
      ruleId: result.ruleId,
      ruleName: result.ruleName,
      level,
      title: this.buildAlertTitle(result, timeline),
      content,
      timeoutDuration,
      expectedDuration,
      fromNode: result.fromNode!,
      toNode: result.toNode,
      createdAt: new Date(),
      handled: false,
    };
  }

  /**
   * 构建预警标题
   * @param result 规则执行结果
   * @param timeline 时间轴
   * @returns 预警标题
   */
  private buildAlertTitle(result: RuleResult, timeline: Timeline): string {
    const patientInfo = `${timeline.patientName}(${timeline.patientId})`;
    const testInfo = timeline.testName;
    return `[${this.getLevelText(result.alertLevel)}] ${patientInfo} - ${testInfo} - ${result.ruleName}`;
  }

  /**
   * 构建预警内容
   * @param result 规则执行结果
   * @param timeline 时间轴
   * @param timeoutAmount 超时时长
   * @returns 预警内容
   */
  private buildAlertContent(result: RuleResult, timeline: Timeline, timeoutAmount: number): string {
    const lines: string[] = [];

    // 基本信息
    lines.push('**危急值预警**');
    lines.push(`- 患者：${timeline.patientName}（ID: ${timeline.patientId}）`);
    lines.push(`- 检验项目：${timeline.testName}`);
    lines.push(`- 科室：${timeline.department}${timeline.ward ? ` / ${timeline.ward}` : ''}`);
    if (timeline.bedNo) {
      lines.push(`- 床号：${timeline.bedNo}`);
    }

    // 超时信息
    lines.push('');
    lines.push('**超时详情**');
    lines.push(`- 规则：${result.ruleName}`);
    lines.push(`- 超时时长：${formatDuration(timeoutAmount)}`);
    if (result.timeoutDuration && result.expectedDuration) {
      lines.push(`- 实际耗时：${formatDuration(result.timeoutDuration)}`);
      lines.push(`- 预期时长：${formatDuration(result.expectedDuration)}`);
    }

    // 时间节点信息
    if (result.fromNode) {
      lines.push('');
      lines.push('**时间节点**');
      lines.push(`- 起始：${result.fromNode.name} - ${this.formatTime(result.fromNode.timestamp)}`);
      if (result.toNode) {
        lines.push(`- 结束：${result.toNode.name} - ${this.formatTime(result.toNode.timestamp)}`);
      } else {
        lines.push('- 结束：尚未完成');
      }
    }

    // 原因说明
    if (result.reason) {
      lines.push('');
      lines.push(`**原因**：${result.reason}`);
    }

    return lines.join('\n');
  }

  /**
   * 确定预警级别
   * @param result 规则执行结果
   * @param timeoutAmount 超时时长
   * @returns 预警级别
   */
  private determineAlertLevel(result: RuleResult, timeoutAmount: number): AlertLevel {
    // 如果结果已指定级别，根据超时时长可能升级
    const baseLevel = result.alertLevel;
    const thresholds = this.config.levelThresholds;

    // 根据超时时长确定级别
    let dynamicLevel = AlertLevel.INFO;
    if (timeoutAmount >= thresholds.critical!) {
      dynamicLevel = AlertLevel.CRITICAL;
    } else if (timeoutAmount >= thresholds.error!) {
      dynamicLevel = AlertLevel.ERROR;
    } else if (timeoutAmount >= thresholds.warning!) {
      dynamicLevel = AlertLevel.WARNING;
    }

    // 取基础级别和动态级别中较高的
    return this.getHigherLevel(baseLevel, dynamicLevel);
  }

  /**
   * 获取两个级别中较高的
   * @param level1 级别1
   * @param level2 级别2
   * @returns 较高的级别
   */
  private getHigherLevel(level1: AlertLevel, level2: AlertLevel): AlertLevel {
    const levelPriority: Record<AlertLevel, number> = {
      [AlertLevel.INFO]: 1,
      [AlertLevel.WARNING]: 2,
      [AlertLevel.ERROR]: 3,
      [AlertLevel.CRITICAL]: 4,
    };

    return levelPriority[level1] >= levelPriority[level2] ? level1 : level2;
  }

  /**
   * 获取级别文本
   * @param level 预警级别
   * @returns 级别文本
   */
  private getLevelText(level: AlertLevel): string {
    const levelText: Record<AlertLevel, string> = {
      [AlertLevel.INFO]: '提示',
      [AlertLevel.WARNING]: '警告',
      [AlertLevel.ERROR]: '错误',
      [AlertLevel.CRITICAL]: '严重',
    };
    return levelText[level];
  }

  /**
   * 格式化时间
   * @param date 日期
   * @returns 格式化后的时间字符串
   */
  private formatTime(date: Date): string {
    return date.toLocaleString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }

  /**
   * 检查是否为重复预警
   * @param result 规则执行结果
   * @param timeline 时间轴
   * @returns 是否重复
   */
  private isDuplicate(result: RuleResult, timeline: Timeline): boolean {
    const key = this.getDedupKey(result, timeline);
    const keyStr = this.serializeDedupKey(key);

    const lastAlertTime = this.dedupCache.get(keyStr);
    if (lastAlertTime) {
      const elapsed = Date.now() - lastAlertTime.getTime();
      if (elapsed < this.config.dedupWindow) {
        return true;
      }
    }

    return false;
  }

  /**
   * 获取去重键
   * @param result 规则执行结果
   * @param timeline 时间轴
   * @returns 去重键
   */
  private getDedupKey(result: RuleResult, timeline: Timeline): AlertDedupKey {
    return {
      criticalValueId: timeline.criticalValueId,
      ruleId: result.ruleId,
      fromNodeTimestamp: result.fromNode?.timestamp.getTime() ?? 0,
    };
  }

  /**
   * 序列化去重键
   * @param key 去重键
   * @returns 序列化后的字符串
   */
  private serializeDedupKey(key: AlertDedupKey): string {
    return `${key.criticalValueId}:${key.ruleId}:${key.fromNodeTimestamp}`;
  }

  /**
   * 缓存预警
   * @param alert 预警信息
   * @param result 规则执行结果
   */
  private cacheAlert(alert: Alert, result: RuleResult): void {
    // 缓存预警
    this.alertCache.set(alert.id, alert);

    // 更新去重缓存
    const key: AlertDedupKey = {
      criticalValueId: alert.criticalValueId,
      ruleId: alert.ruleId,
      fromNodeTimestamp: result.fromNode?.timestamp.getTime() ?? 0,
    };
    const keyStr = this.serializeDedupKey(key);
    this.dedupCache.set(keyStr, alert.createdAt);

    // 清理过期的去重缓存
    this.cleanupDedupCache();
  }

  /**
   * 清理过期的去重缓存
   */
  private cleanupDedupCache(): void {
    const now = Date.now();
    const expireTime = this.config.dedupWindow * 2; // 保留两倍时间窗口

    for (const [key, time] of this.dedupCache.entries()) {
      if (now - time.getTime() > expireTime) {
        this.dedupCache.delete(key);
      }
    }
  }

  /**
   * 合并相似预警
   * @param alerts 预警列表
   * @returns 合并后的预警列表
   */
  private mergeAlerts(alerts: Alert[]): Alert[] {
    // 按规则ID分组
    const grouped = new Map<string, Alert[]>();
    for (const alert of alerts) {
      const group = grouped.get(alert.ruleId) || [];
      group.push(alert);
      grouped.set(alert.ruleId, group);
    }

    // 对每个分组，如果有多条预警，保留级别最高的
    const merged: Alert[] = [];
    for (const [, group] of grouped.entries()) {
      if (group.length === 1) {
        merged.push(group[0]);
      } else {
        // 按级别排序，取最高的
        group.sort((a, b) => {
          const levelPriority: Record<AlertLevel, number> = {
            [AlertLevel.INFO]: 1,
            [AlertLevel.WARNING]: 2,
            [AlertLevel.ERROR]: 3,
            [AlertLevel.CRITICAL]: 4,
          };
          return levelPriority[b.level] - levelPriority[a.level];
        });
        merged.push(group[0]);
      }
    }

    return merged;
  }

  /**
   * 获取缓存的预警
   * @param alertId 预警ID
   * @returns 预警信息或 undefined
   */
  getCachedAlert(alertId: string): Alert | undefined {
    return this.alertCache.get(alertId);
  }

  /**
   * 获取所有缓存的预警
   * @returns 预警列表
   */
  getAllCachedAlerts(): Alert[] {
    return Array.from(this.alertCache.values());
  }

  /**
   * 清空缓存
   */
  clearCache(): void {
    this.alertCache.clear();
    this.dedupCache.clear();
    this.logger.debug('预警缓存已清空');
  }

  /**
   * 获取统计信息
   * @returns 统计信息
   */
  getStats(): {
    cachedAlertCount: number;
    dedupCacheSize: number;
  } {
    return {
      cachedAlertCount: this.alertCache.size,
      dedupCacheSize: this.dedupCache.size,
    };
  }
}

/**
 * 预警级别分类器
 * 根据超时时长和规则配置对预警进行级别分类
 */
export class AlertLevelClassifier {
  private thresholds: Required<LevelThresholds>;

  constructor(thresholds?: LevelThresholds) {
    this.thresholds = {
      info: thresholds?.info ?? 10 * 60 * 1000,
      warning: thresholds?.warning ?? 20 * 60 * 1000,
      error: thresholds?.error ?? 30 * 60 * 1000,
      critical: thresholds?.critical ?? 60 * 60 * 1000,
    };
  }

  /**
   * 根据超时时长分类预警级别
   * @param timeoutAmount 超时时长（毫秒）
   * @returns 预警级别
   */
  classify(timeoutAmount: number): AlertLevel {
    if (timeoutAmount >= this.thresholds.critical) {
      return AlertLevel.CRITICAL;
    } else if (timeoutAmount >= this.thresholds.error) {
      return AlertLevel.ERROR;
    } else if (timeoutAmount >= this.thresholds.warning) {
      return AlertLevel.WARNING;
    } else {
      return AlertLevel.INFO;
    }
  }

  /**
   * 获取级别描述
   * @param level 预警级别
   * @returns 级别描述
   */
  getDescription(level: AlertLevel): string {
    const descriptions: Record<AlertLevel, string> = {
      [AlertLevel.INFO]: `超时时长 < ${formatDuration(this.thresholds.info)}`,
      [AlertLevel.WARNING]: `${formatDuration(this.thresholds.info)} ≤ 超时时长 < ${formatDuration(this.thresholds.warning)}`,
      [AlertLevel.ERROR]: `${formatDuration(this.thresholds.warning)} ≤ 超时时长 < ${formatDuration(this.thresholds.error)}`,
      [AlertLevel.CRITICAL]: `超时时长 ≥ ${formatDuration(this.thresholds.critical)}`,
    };
    return descriptions[level];
  }
}

/**
 * 预警去重器
 */
export class AlertDeduplicator {
  private cache: Map<string, { alert: Alert; timestamp: Date }> = new Map();
  private dedupWindow: number;

  constructor(dedupWindow: number = 5 * 60 * 1000) {
    this.dedupWindow = dedupWindow;
  }

  /**
   * 检查预警是否重复
   * @param alert 预警信息
   * @returns 是否重复
   */
  isDuplicate(alert: Alert): boolean {
    const key = this.buildKey(alert);
    const cached = this.cache.get(key);

    if (cached) {
      const elapsed = Date.now() - cached.timestamp.getTime();
      if (elapsed < this.dedupWindow) {
        return true;
      }
    }

    return false;
  }

  /**
   * 记录预警
   * @param alert 预警信息
   */
  record(alert: Alert): void {
    const key = this.buildKey(alert);
    this.cache.set(key, { alert, timestamp: new Date() });
    this.cleanup();
  }

  /**
   * 构建去重键
   * @param alert 预警信息
   * @returns 去重键
   */
  private buildKey(alert: Alert): string {
    return `${alert.criticalValueId}:${alert.ruleId}:${alert.fromNode.timestamp.getTime()}`;
  }

  /**
   * 清理过期记录
   */
  private cleanup(): void {
    const now = Date.now();
    for (const [key, { timestamp }] of this.cache.entries()) {
      if (now - timestamp.getTime() > this.dedupWindow * 2) {
        this.cache.delete(key);
      }
    }
  }

  /**
   * 清空缓存
   */
  clear(): void {
    this.cache.clear();
  }
}

// 默认预警生成器实例
let defaultGenerator: AlertGenerator | null = null;

/**
 * 获取默认预警生成器实例
 * @param config 可选配置
 * @returns 预警生成器实例
 */
export function getAlertGenerator(config?: AlertGeneratorConfig): AlertGenerator {
  if (!defaultGenerator) {
    defaultGenerator = new AlertGenerator(config);
  }
  return defaultGenerator;
}

/**
 * 重置默认预警生成器
 */
export function resetAlertGenerator(): void {
  defaultGenerator = null;
}

/**
 * 创建预警生成器
 * @param config 配置
 * @returns 预警生成器实例
 */
export function createAlertGenerator(config?: AlertGeneratorConfig): AlertGenerator {
  return new AlertGenerator(config);
}

/**
 * 便捷函数：生成单个预警
 * @param result 规则执行结果
 * @param timeline 时间轴
 * @param config 可选配置
 * @returns 预警信息或 null
 */
export function generateAlert(
  result: RuleResult,
  timeline: Timeline,
  config?: AlertGeneratorConfig
): Alert | null {
  const generator = new AlertGenerator(config);
  return generator.generate(result, timeline);
}

/**
 * 便捷函数：批量生成预警
 * @param results 规则执行结果列表
 * @param timeline 时间轴
 * @param config 可选配置
 * @returns 预警信息列表
 */
export function generateAlerts(
  results: RuleResult[],
  timeline: Timeline,
  config?: AlertGeneratorConfig
): Alert[] {
  const generator = new AlertGenerator(config);
  return generator.generateBatch(results, timeline);
}
