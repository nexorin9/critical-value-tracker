/**
 * 超时检测规则
 * 实现危急值流转各环节的超时检测
 */

import { TimeoutRule, Timeline, TimelineNodeType, AlertLevel } from '../types';
import { Rule, RuleType, RuleContext, RuleResult } from './engine';
import { formatDuration } from '../utils';

/**
 * 超时检测规则配置
 */
export interface TimeoutRuleConfig {
  /** LIS发出后未接收超时阈值（毫秒），默认30分钟 */
  issueToReceiveThreshold?: number;
  /** 护士站接收后医生未查看超时阈值（毫秒），默认15分钟 */
  receiveToViewThreshold?: number;
  /** 医生查看后未确认超时阈值（毫秒），默认10分钟 */
  viewToConfirmThreshold?: number;
  /** 医生确认后未处理超时阈值（毫秒），默认30分钟 */
  confirmToHandleThreshold?: number;
  /** 处理后未关闭超时阈值（毫秒），默认60分钟 */
  handleToCloseThreshold?: number;
  /** 是否启用 */
  enabled?: boolean;
  /** 预警级别 */
  alertLevel?: AlertLevel;
}

/**
 * 默认超时检测配置
 */
const DEFAULT_CONFIG: Required<TimeoutRuleConfig> = {
  issueToReceiveThreshold: 30 * 60 * 1000, // 30分钟
  receiveToViewThreshold: 15 * 60 * 1000, // 15分钟
  viewToConfirmThreshold: 10 * 60 * 1000, // 10分钟
  confirmToHandleThreshold: 30 * 60 * 1000, // 30分钟
  handleToCloseThreshold: 60 * 60 * 1000, // 60分钟
  enabled: true,
  alertLevel: AlertLevel.WARNING,
};

/**
 * 创建超时检测规则
 * @param config 配置
 * @returns 超时规则列表
 */
export function createTimeoutRules(config?: TimeoutRuleConfig): TimeoutRule[] {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const now = new Date();

  const rules: TimeoutRule[] = [
    {
      id: 'timeout-issue-to-receive',
      name: 'LIS发出后未接收',
      description: `危急值从LIS发出后${formatDuration(cfg.issueToReceiveThreshold)}内护士站未接收`,
      fromNodeType: TimelineNodeType.ISSUE,
      toNodeType: TimelineNodeType.RECEIVE,
      threshold: cfg.issueToReceiveThreshold,
      alertLevel: AlertLevel.WARNING,
      enabled: cfg.enabled,
      priority: 1,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'timeout-receive-to-view',
      name: '护士站接收后医生未查看',
      description: `危急值护士站接收后${formatDuration(cfg.receiveToViewThreshold)}内医生未查看`,
      fromNodeType: TimelineNodeType.RECEIVE,
      toNodeType: TimelineNodeType.VIEW,
      threshold: cfg.receiveToViewThreshold,
      alertLevel: AlertLevel.WARNING,
      enabled: cfg.enabled,
      priority: 2,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'timeout-view-to-confirm',
      name: '医生查看后未确认',
      description: `医生查看危急值后${formatDuration(cfg.viewToConfirmThreshold)}内未确认`,
      fromNodeType: TimelineNodeType.VIEW,
      toNodeType: TimelineNodeType.CONFIRM,
      threshold: cfg.viewToConfirmThreshold,
      alertLevel: AlertLevel.ERROR,
      enabled: cfg.enabled,
      priority: 3,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'timeout-confirm-to-handle',
      name: '医生确认后未处理',
      description: `医生确认危急值后${formatDuration(cfg.confirmToHandleThreshold)}内未处理`,
      fromNodeType: TimelineNodeType.CONFIRM,
      toNodeType: TimelineNodeType.HANDLE,
      threshold: cfg.confirmToHandleThreshold,
      alertLevel: AlertLevel.WARNING,
      enabled: cfg.enabled,
      priority: 4,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'timeout-handle-to-close',
      name: '处理后未关闭',
      description: `危急值处理后${formatDuration(cfg.handleToCloseThreshold)}内未关闭`,
      fromNodeType: TimelineNodeType.HANDLE,
      toNodeType: TimelineNodeType.CLOSE,
      threshold: cfg.handleToCloseThreshold,
      alertLevel: AlertLevel.INFO,
      enabled: cfg.enabled,
      priority: 5,
      createdAt: now,
      updatedAt: now,
    },
  ];

  return rules;
}

/**
 * 创建超时检测 Rule 对象
 * @param timeoutRule 超时规则
 * @returns Rule 对象
 */
export function createTimeoutRule(timeoutRule: TimeoutRule): Rule {
  return {
    id: timeoutRule.id,
    name: timeoutRule.name,
    description: timeoutRule.description,
    type: RuleType.TIMEOUT,
    enabled: timeoutRule.enabled,
    priority: timeoutRule.priority,
    departments: timeoutRule.departments,
    wards: timeoutRule.wards,
    createdAt: timeoutRule.createdAt,
    updatedAt: timeoutRule.updatedAt,
    execute: (context: RuleContext): RuleResult => {
      const { nodes, timeline } = context;

      // 查找起始节点
      const fromNode = nodes.find(n => n.type === timeoutRule.fromNodeType);
      if (!fromNode) {
        return {
          ruleId: timeoutRule.id,
          ruleName: timeoutRule.name,
          triggered: false,
          alertLevel: timeoutRule.alertLevel,
          reason: `未找到起始节点: ${timeoutRule.fromNodeType}`,
        };
      }

      // 查找结束节点
      const toNode = nodes.find(n => n.type === timeoutRule.toNodeType);

      // 计算时间差
      let duration: number;
      let endTime: Date;

      if (toNode) {
        // 有结束节点，计算两节点间时间差
        duration = toNode.timestamp.getTime() - fromNode.timestamp.getTime();
        endTime = toNode.timestamp;
      } else {
        // 无结束节点，使用当前时间计算（表示仍在等待）
        endTime = new Date();
        duration = endTime.getTime() - fromNode.timestamp.getTime();
      }

      // 检查是否超时
      const isTimeout = duration > timeoutRule.threshold;
      const timeoutAmount = isTimeout ? duration - timeoutRule.threshold : 0;

      return {
        ruleId: timeoutRule.id,
        ruleName: timeoutRule.name,
        triggered: isTimeout,
        reason: isTimeout
          ? `超时 ${formatDuration(timeoutAmount)}：${timeoutRule.description}`
          : undefined,
        alertLevel: timeoutRule.alertLevel,
        timeoutDuration: duration,
        expectedDuration: timeoutRule.threshold,
        fromNode,
        toNode,
        extra: {
          startTime: fromNode.timestamp,
          endTime,
          timeoutAmount,
          patientId: timeline.patientId,
          patientName: timeline.patientName,
          testName: timeline.testName,
        },
      };
    },
  };
}

/**
 * 批量创建超时检测 Rule 对象
 * @param config 配置
 * @returns Rule 列表
 */
export function createTimeoutRuleObjects(config?: TimeoutRuleConfig): Rule[] {
  const timeoutRules = createTimeoutRules(config);
  return timeoutRules.map(rule => createTimeoutRule(rule));
}

/**
 * 检测单个时间轴的超时情况
 * @param timeline 时间轴
 * @param rules 超时规则列表
 * @returns 超时结果列表
 */
export function detectTimeouts(timeline: Timeline, rules: TimeoutRule[]): RuleResult[] {
  const results: RuleResult[] = [];
  const nodes = timeline.nodes;

  for (const rule of rules) {
    if (!rule.enabled) {
      continue;
    }

    // 查找起始节点
    const fromNode = nodes.find(n => n.type === rule.fromNodeType);
    if (!fromNode) {
      continue;
    }

    // 查找结束节点
    const toNode = nodes.find(n => n.type === rule.toNodeType);

    // 计算时间差
    let duration: number;
    let endTime: Date;

    if (toNode) {
      duration = toNode.timestamp.getTime() - fromNode.timestamp.getTime();
      endTime = toNode.timestamp;
    } else {
      endTime = new Date();
      duration = endTime.getTime() - fromNode.timestamp.getTime();
    }

    // 检查是否超时
    const isTimeout = duration > rule.threshold;
    const timeoutAmount = isTimeout ? duration - rule.threshold : 0;

    results.push({
      ruleId: rule.id,
      ruleName: rule.name,
      triggered: isTimeout,
      reason: isTimeout ? `超时 ${formatDuration(timeoutAmount)}：${rule.description}` : undefined,
      alertLevel: rule.alertLevel,
      timeoutDuration: duration,
      expectedDuration: rule.threshold,
      fromNode,
      toNode,
      extra: {
        startTime: fromNode.timestamp,
        endTime,
        timeoutAmount,
        patientId: timeline.patientId,
        patientName: timeline.patientName,
        testName: timeline.testName,
      },
    });
  }

  return results;
}

/**
 * 批量检测多个时间轴的超时情况
 * @param timelines 时间轴列表
 * @param rules 超时规则列表
 * @returns 时间轴ID到超时结果的映射
 */
export function detectTimeoutsBatch(
  timelines: Timeline[],
  rules: TimeoutRule[]
): Map<string, RuleResult[]> {
  const results = new Map<string, RuleResult[]>();

  for (const timeline of timelines) {
    const timeoutResults = detectTimeouts(timeline, rules);
    if (timeoutResults.some(r => r.triggered)) {
      results.set(
        timeline.id,
        timeoutResults.filter(r => r.triggered)
      );
    }
  }

  return results;
}

/**
 * 获取超时统计
 * @param results 超时检测结果列表
 * @returns 统计信息
 */
export function getTimeoutStatistics(results: RuleResult[]): {
  /** 总检测数 */
  total: number;
  /** 超时数 */
  timeoutCount: number;
  /** 超时率 */
  timeoutRate: number;
  /** 按规则分组的超时数 */
  byRule: Record<string, number>;
  /** 按预警级别分组的超时数 */
  byLevel: Record<AlertLevel, number>;
  /** 平均超时时长 */
  avgTimeoutDuration: number;
} {
  const timeoutResults = results.filter(r => r.triggered);

  const byRule: Record<string, number> = {};
  const byLevel: Record<AlertLevel, number> = {
    [AlertLevel.INFO]: 0,
    [AlertLevel.WARNING]: 0,
    [AlertLevel.ERROR]: 0,
    [AlertLevel.CRITICAL]: 0,
  };

  let totalTimeoutDuration = 0;

  for (const result of timeoutResults) {
    // 按规则统计
    byRule[result.ruleId] = (byRule[result.ruleId] || 0) + 1;

    // 按级别统计
    byLevel[result.alertLevel]++;

    // 累计超时时长
    if (result.timeoutDuration && result.expectedDuration) {
      totalTimeoutDuration += result.timeoutDuration - result.expectedDuration;
    }
  }

  return {
    total: results.length,
    timeoutCount: timeoutResults.length,
    timeoutRate: results.length > 0 ? timeoutResults.length / results.length : 0,
    byRule,
    byLevel,
    avgTimeoutDuration:
      timeoutResults.length > 0 ? totalTimeoutDuration / timeoutResults.length : 0,
  };
}

/**
 * 按危急值严重程度排序超时结果
 * @param results 超时结果列表
 * @returns 排序后的结果
 */
export function sortTimeoutsBySeverity(results: RuleResult[]): RuleResult[] {
  const levelPriority: Record<AlertLevel, number> = {
    [AlertLevel.CRITICAL]: 4,
    [AlertLevel.ERROR]: 3,
    [AlertLevel.WARNING]: 2,
    [AlertLevel.INFO]: 1,
  };

  return [...results]
    .filter(r => r.triggered)
    .sort((a, b) => {
      // 先按预警级别排序
      const levelDiff = levelPriority[b.alertLevel] - levelPriority[a.alertLevel];
      if (levelDiff !== 0) {
        return levelDiff;
      }

      // 同级别按超时时长排序
      const aTimeout =
        a.timeoutDuration && a.expectedDuration ? a.timeoutDuration - a.expectedDuration : 0;
      const bTimeout =
        b.timeoutDuration && b.expectedDuration ? b.timeoutDuration - b.expectedDuration : 0;
      return bTimeout - aTimeout;
    });
}

/**
 * 创建自定义超时规则
 * @param id 规则ID
 * @param name 规则名称
 * @param fromNodeType 起始节点类型
 * @param toNodeType 结束节点类型
 * @param threshold 超时阈值（毫秒）
 * @param options 可选配置
 * @returns 超时规则
 */
export function createCustomTimeoutRule(
  id: string,
  name: string,
  fromNodeType: TimelineNodeType,
  toNodeType: TimelineNodeType,
  threshold: number,
  options?: {
    description?: string;
    alertLevel?: AlertLevel;
    enabled?: boolean;
    priority?: number;
    departments?: string[];
    wards?: string[];
  }
): TimeoutRule {
  const now = new Date();
  return {
    id,
    name,
    description: options?.description || `${name}（超时阈值：${formatDuration(threshold)}）`,
    fromNodeType,
    toNodeType,
    threshold,
    alertLevel: options?.alertLevel || AlertLevel.WARNING,
    enabled: options?.enabled ?? true,
    priority: options?.priority || 10,
    departments: options?.departments,
    wards: options?.wards,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * 合并超时规则配置
 * @param base 基础配置
 * @param override 覆盖配置
 * @returns 合并后的配置
 */
export function mergeTimeoutConfig(
  base: TimeoutRuleConfig,
  override: TimeoutRuleConfig
): TimeoutRuleConfig {
  return {
    issueToReceiveThreshold: override.issueToReceiveThreshold ?? base.issueToReceiveThreshold,
    receiveToViewThreshold: override.receiveToViewThreshold ?? base.receiveToViewThreshold,
    viewToConfirmThreshold: override.viewToConfirmThreshold ?? base.viewToConfirmThreshold,
    confirmToHandleThreshold: override.confirmToHandleThreshold ?? base.confirmToHandleThreshold,
    handleToCloseThreshold: override.handleToCloseThreshold ?? base.handleToCloseThreshold,
    enabled: override.enabled ?? base.enabled,
    alertLevel: override.alertLevel ?? base.alertLevel,
  };
}
