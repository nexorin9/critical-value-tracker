/**
 * 规则引擎基础框架
 * 提供规则注册、执行、优先级管理等功能
 */

import { TimeoutRule, Timeline, TimelineNode, TimelineNodeType, Alert, AlertLevel } from '../types';
import { generateId, getLogger, Logger } from '../utils';

/**
 * 规则类型枚举
 */
export enum RuleType {
  TIMEOUT = 'timeout',
  CUSTOM = 'custom',
}

/**
 * 规则执行上下文
 */
export interface RuleContext {
  /** 时间轴 */
  timeline: Timeline;
  /** 当前节点 */
  currentNode?: TimelineNode;
  /** 所有节点 */
  nodes: TimelineNode[];
  /** 额外参数 */
  params?: Record<string, unknown>;
}

/**
 * 规则执行结果
 */
export interface RuleResult {
  /** 规则ID */
  ruleId: string;
  /** 规则名称 */
  ruleName: string;
  /** 是否触发 */
  triggered: boolean;
  /** 触发原因 */
  reason?: string;
  /** 预警级别 */
  alertLevel: AlertLevel;
  /** 超时时长（毫秒） */
  timeoutDuration?: number;
  /** 预期时长（毫秒） */
  expectedDuration?: number;
  /** 起始节点 */
  fromNode?: TimelineNode;
  /** 结束节点 */
  toNode?: TimelineNode;
  /** 额外信息 */
  extra?: Record<string, unknown>;
}

/**
 * 规则接口
 */
export interface Rule {
  /** 规则ID */
  id: string;
  /** 规则名称 */
  name: string;
  /** 规则描述 */
  description?: string;
  /** 规则类型 */
  type: RuleType;
  /** 是否启用 */
  enabled: boolean;
  /** 优先级（数值越小优先级越高） */
  priority: number;
  /** 适用科室（为空表示全部科室） */
  departments?: string[];
  /** 适用病区（为空表示全部病区） */
  wards?: string[];
  /** 规则执行函数 */
  execute: (context: RuleContext) => RuleResult | RuleResult[];
  /** 创建时间 */
  createdAt: Date;
  /** 更新时间 */
  updatedAt: Date;
}

/**
 * 规则引擎配置
 */
export interface RuleEngineConfig {
  /** 是否启用默认规则 */
  enableDefaultRules?: boolean;
  /** 自定义规则列表 */
  customRules?: Rule[];
  /** 日志配置 */
  logger?: Logger;
}

/**
 * 规则引擎类
 * 管理规则的注册、执行和结果处理
 */
export class RuleEngine {
  private rules: Map<string, Rule> = new Map();
  private logger: Logger;
  private executionCount: number = 0;

  constructor(config?: RuleEngineConfig) {
    this.logger = config?.logger ?? getLogger();

    // 注册自定义规则
    if (config?.customRules) {
      for (const rule of config.customRules) {
        this.register(rule);
      }
    }
  }

  /**
   * 注册规则
   * @param rule 规则对象
   * @returns 是否注册成功
   */
  register(rule: Rule): boolean {
    if (!rule.id || !rule.name || !rule.execute) {
      this.logger.warn('规则注册失败：缺少必要字段', { rule });
      return false;
    }

    if (this.rules.has(rule.id)) {
      this.logger.warn(`规则已存在，将被覆盖: ${rule.id}`);
    }

    this.rules.set(rule.id, rule);
    this.logger.debug(`规则已注册: ${rule.name} (${rule.id})`);
    return true;
  }

  /**
   * 批量注册规则
   * @param rules 规则列表
   * @returns 成功注册的数量
   */
  registerAll(rules: Rule[]): number {
    let count = 0;
    for (const rule of rules) {
      if (this.register(rule)) {
        count++;
      }
    }
    return count;
  }

  /**
   * 注销规则
   * @param ruleId 规则ID
   * @returns 是否注销成功
   */
  unregister(ruleId: string): boolean {
    const result = this.rules.delete(ruleId);
    if (result) {
      this.logger.debug(`规则已注销: ${ruleId}`);
    }
    return result;
  }

  /**
   * 获取规则
   * @param ruleId 规则ID
   * @returns 规则对象或 undefined
   */
  getRule(ruleId: string): Rule | undefined {
    return this.rules.get(ruleId);
  }

  /**
   * 获取所有规则
   * @returns 规则列表
   */
  getAllRules(): Rule[] {
    return Array.from(this.rules.values());
  }

  /**
   * 获取启用的规则
   * @returns 启用的规则列表（按优先级排序）
   */
  getEnabledRules(): Rule[] {
    return this.getAllRules()
      .filter(rule => rule.enabled)
      .sort((a, b) => a.priority - b.priority);
  }

  /**
   * 启用规则
   * @param ruleId 规则ID
   * @returns 是否成功
   */
  enableRule(ruleId: string): boolean {
    const rule = this.rules.get(ruleId);
    if (rule) {
      rule.enabled = true;
      rule.updatedAt = new Date();
      this.logger.debug(`规则已启用: ${ruleId}`);
      return true;
    }
    return false;
  }

  /**
   * 禁用规则
   * @param ruleId 规则ID
   * @returns 是否成功
   */
  disableRule(ruleId: string): boolean {
    const rule = this.rules.get(ruleId);
    if (rule) {
      rule.enabled = false;
      rule.updatedAt = new Date();
      this.logger.debug(`规则已禁用: ${ruleId}`);
      return true;
    }
    return false;
  }

  /**
   * 更新规则优先级
   * @param ruleId 规则ID
   * @param priority 新优先级
   * @returns 是否成功
   */
  updatePriority(ruleId: string, priority: number): boolean {
    const rule = this.rules.get(ruleId);
    if (rule) {
      rule.priority = priority;
      rule.updatedAt = new Date();
      this.logger.debug(`规则优先级已更新: ${ruleId} -> ${priority}`);
      return true;
    }
    return false;
  }

  /**
   * 检查规则是否适用于指定科室/病区
   * @param rule 规则对象
   * @param department 科室
   * @param ward 病区
   * @returns 是否适用
   */
  private isApplicable(rule: Rule, department?: string, ward?: string): boolean {
    // 未指定科室/病区限制，适用于所有
    if (!rule.departments && !rule.wards) {
      return true;
    }

    // 检查科室
    if (rule.departments && rule.departments.length > 0) {
      if (!department || !rule.departments.includes(department)) {
        return false;
      }
    }

    // 检查病区
    if (rule.wards && rule.wards.length > 0) {
      if (!ward || !rule.wards.includes(ward)) {
        return false;
      }
    }

    return true;
  }

  /**
   * 执行单个规则
   * @param rule 规则对象
   * @param context 执行上下文
   * @returns 执行结果
   */
  executeRule(rule: Rule, context: RuleContext): RuleResult | RuleResult[] {
    this.executionCount++;
    this.logger.debug(`执行规则: ${rule.name}`, {
      ruleId: rule.id,
      timelineId: context.timeline.id,
    });

    try {
      return rule.execute(context);
    } catch (error) {
      this.logger.error(`规则执行失败: ${rule.name}`, error);
      return {
        ruleId: rule.id,
        ruleName: rule.name,
        triggered: false,
        alertLevel: AlertLevel.INFO,
        reason: `规则执行异常: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  /**
   * 执行所有启用的规则
   * @param context 执行上下文
   * @returns 执行结果列表
   */
  execute(context: RuleContext): RuleResult[] {
    const results: RuleResult[] = [];
    const enabledRules = this.getEnabledRules();

    this.logger.debug(`开始执行规则引擎，共 ${enabledRules.length} 条规则`);

    for (const rule of enabledRules) {
      // 检查规则是否适用
      if (!this.isApplicable(rule, context.timeline.department, context.timeline.ward)) {
        continue;
      }

      const result = this.executeRule(rule, context);
      if (Array.isArray(result)) {
        results.push(...result);
      } else {
        results.push(result);
      }
    }

    this.logger.debug(`规则执行完成，共 ${results.length} 条结果`);
    return results;
  }

  /**
   * 执行规则并返回触发的结果
   * @param context 执行上下文
   * @returns 触发的规则结果列表
   */
  executeAndFilter(context: RuleContext): RuleResult[] {
    return this.execute(context).filter(r => r.triggered);
  }

  /**
   * 获取执行统计
   * @returns 统计信息
   */
  getStats(): {
    totalRules: number;
    enabledRules: number;
    executionCount: number;
  } {
    return {
      totalRules: this.rules.size,
      enabledRules: this.getEnabledRules().length,
      executionCount: this.executionCount,
    };
  }

  /**
   * 清空所有规则
   */
  clear(): void {
    this.rules.clear();
    this.executionCount = 0;
    this.logger.debug('所有规则已清空');
  }
}

/**
 * 将 TimeoutRule 转换为 Rule
 * @param timeoutRule 超时规则
 * @returns Rule 对象
 */
export function timeoutRuleToRule(timeoutRule: TimeoutRule): Rule {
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
      const { nodes } = context;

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
      let duration: number | undefined;
      if (toNode) {
        duration = toNode.timestamp.getTime() - fromNode.timestamp.getTime();
      } else {
        // 如果没有结束节点，使用当前时间计算
        duration = Date.now() - fromNode.timestamp.getTime();
      }

      // 检查是否超时
      const isTimeout = duration > timeoutRule.threshold;

      return {
        ruleId: timeoutRule.id,
        ruleName: timeoutRule.name,
        triggered: isTimeout,
        reason: isTimeout ? `超时: ${timeoutRule.name}` : undefined,
        alertLevel: timeoutRule.alertLevel,
        timeoutDuration: duration,
        expectedDuration: timeoutRule.threshold,
        fromNode,
        toNode,
      };
    },
  };
}

/**
 * 创建规则结果转预警
 * @param result 规则执行结果
 * @param timeline 时间轴
 * @returns 预警对象
 */
export function resultToAlert(result: RuleResult, timeline: Timeline): Alert {
  return {
    id: generateId('alert'),
    criticalValueId: timeline.criticalValueId,
    timelineId: timeline.id,
    ruleId: result.ruleId,
    ruleName: result.ruleName,
    level: result.alertLevel,
    title: result.ruleName,
    content: result.reason || `规则 ${result.ruleName} 触发`,
    timeoutDuration: result.timeoutDuration ?? 0,
    expectedDuration: result.expectedDuration ?? 0,
    fromNode: result.fromNode!,
    toNode: result.toNode,
    createdAt: new Date(),
    handled: false,
  };
}

/**
 * 创建默认超时规则
 * @returns 默认超时规则列表
 */
export function createDefaultTimeoutRules(): TimeoutRule[] {
  return [
    {
      id: 'default-timeout-001',
      name: 'LIS发出后30分钟未接收',
      description: '危急值从LIS发出后30分钟内护士站未接收',
      fromNodeType: TimelineNodeType.ISSUE,
      toNodeType: TimelineNodeType.RECEIVE,
      threshold: 30 * 60 * 1000, // 30分钟
      alertLevel: AlertLevel.WARNING,
      enabled: true,
      priority: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 'default-timeout-002',
      name: '护士站接收后15分钟医生未查看',
      description: '危急值护士站接收后15分钟内医生未查看',
      fromNodeType: TimelineNodeType.RECEIVE,
      toNodeType: TimelineNodeType.VIEW,
      threshold: 15 * 60 * 1000, // 15分钟
      alertLevel: AlertLevel.WARNING,
      enabled: true,
      priority: 2,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 'default-timeout-003',
      name: '医生查看后10分钟未确认',
      description: '医生查看危急值后10分钟内未确认',
      fromNodeType: TimelineNodeType.VIEW,
      toNodeType: TimelineNodeType.CONFIRM,
      threshold: 10 * 60 * 1000, // 10分钟
      alertLevel: AlertLevel.ERROR,
      enabled: true,
      priority: 3,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];
}

// 默认规则引擎实例
let defaultEngine: RuleEngine | null = null;

/**
 * 获取默认规则引擎实例
 * @param config 可选配置
 * @returns 规则引擎实例
 */
export function getRuleEngine(config?: RuleEngineConfig): RuleEngine {
  if (!defaultEngine) {
    defaultEngine = new RuleEngine(config);
  }
  return defaultEngine;
}

/**
 * 重置默认规则引擎
 */
export function resetRuleEngine(): void {
  defaultEngine = null;
}

/**
 * 创建规则引擎
 * @param config 配置
 * @returns 规则引擎实例
 */
export function createRuleEngine(config?: RuleEngineConfig): RuleEngine {
  return new RuleEngine(config);
}
