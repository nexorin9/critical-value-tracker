/**
 * 时间轴构建器
 * 根据危急值记录构建流转时间轴
 */

import {
  CriticalValue,
  Timeline,
  TimelineNode,
  TimelineNodeType,
  CriticalValueStatus,
} from '../types';
import { calculateTimeDiff, generateId } from '../utils';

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
 * 时间轴构建器配置
 */
export interface TimelineBuilderConfig {
  /** 是否计算超时 */
  calculateTimeout?: boolean;
  /** 超时规则（可选，后续规则引擎会使用） */
  timeoutRules?: Array<{
    fromNodeType: TimelineNodeType;
    toNodeType: TimelineNodeType;
    threshold: number;
  }>;
}

/**
 * 时间轴构建器类
 */
export class TimelineBuilder {
  private config: TimelineBuilderConfig;

  constructor(config: TimelineBuilderConfig = {}) {
    this.config = {
      calculateTimeout: true,
      ...config,
    };
  }

  /**
   * 从单个危急值记录构建时间轴
   * @param criticalValue 危急值记录
   * @returns 时间轴对象
   */
  buildFromCriticalValue(criticalValue: CriticalValue): Timeline {
    const nodes = this.createNodes(criticalValue);
    const sortedNodes = this.sortNodes(nodes);
    this.calculateDurations(sortedNodes);

    const timeoutNodes = this.config.calculateTimeout ? this.detectTimeouts(sortedNodes) : [];

    const totalDuration = this.calculateTotalDuration(sortedNodes);

    const now = new Date();

    const timeline: Timeline = {
      id: generateId('timeline'),
      criticalValueId: criticalValue.id,
      patientId: criticalValue.patientId,
      patientName: criticalValue.patientName,
      testName: criticalValue.testName,
      department: criticalValue.departmentName,
      ward: criticalValue.wardName,
      bedNo: criticalValue.bedNo,
      nodes: sortedNodes,
      totalDuration,
      hasTimeout: timeoutNodes.length > 0,
      timeoutNodes,
      createdAt: now,
      updatedAt: now,
    };

    return timeline;
  }

  /**
   * 从多个危急值记录构建时间轴列表
   * @param criticalValues 危急值记录列表
   * @returns 时间轴列表
   */
  buildFromCriticalValues(criticalValues: CriticalValue[]): Timeline[] {
    // 按危急值ID分组
    const grouped = this.groupByCriticalValueId(criticalValues);

    const timelines: Timeline[] = [];

    for (const [, records] of grouped) {
      // 每个危急值ID对应一条时间轴
      // 使用最新状态的记录构建时间轴
      const latestRecord = this.getLatestRecord(records);
      const timeline = this.buildFromCriticalValue(latestRecord);
      timelines.push(timeline);
    }

    return timelines;
  }

  /**
   * 按危急值ID分组
   * @param criticalValues 危急值记录列表
   * @returns 分组后的记录
   */
  private groupByCriticalValueId(criticalValues: CriticalValue[]): Map<string, CriticalValue[]> {
    const grouped = new Map<string, CriticalValue[]>();

    for (const cv of criticalValues) {
      const existing = grouped.get(cv.id) || [];
      existing.push(cv);
      grouped.set(cv.id, existing);
    }

    return grouped;
  }

  /**
   * 获取最新状态的记录
   * @param records 同一危急值的多条记录
   * @returns 最新状态的记录
   */
  private getLatestRecord(records: CriticalValue[]): CriticalValue {
    // 按状态优先级排序，返回最高优先级的记录
    const statusPriority: Record<CriticalValueStatus, number> = {
      [CriticalValueStatus.CLOSED]: 6,
      [CriticalValueStatus.HANDLED]: 5,
      [CriticalValueStatus.CONFIRMED]: 4,
      [CriticalValueStatus.VIEWED]: 3,
      [CriticalValueStatus.RECEIVED]: 2,
      [CriticalValueStatus.ISSUED]: 1,
    };

    return records.reduce((latest, current) => {
      const latestPriority = statusPriority[latest.status] || 0;
      const currentPriority = statusPriority[current.status] || 0;
      return currentPriority > latestPriority ? current : latest;
    });
  }

  /**
   * 从危急值记录创建节点列表
   * @param criticalValue 危急值记录
   * @returns 节点列表
   */
  private createNodes(criticalValue: CriticalValue): TimelineNode[] {
    const nodes: TimelineNode[] = [];

    // LIS 发出节点
    if (criticalValue.issuedAt) {
      nodes.push(
        this.createNode(
          criticalValue,
          TimelineNodeType.ISSUE,
          criticalValue.issuedAt,
          undefined, // 第一个节点没有操作人
          undefined,
          criticalValue.departmentName,
          criticalValue.wardName
        )
      );
    }

    // 护士站接收节点
    if (criticalValue.receivedAt) {
      nodes.push(
        this.createNode(
          criticalValue,
          TimelineNodeType.RECEIVE,
          criticalValue.receivedAt,
          criticalValue.receivedBy,
          criticalValue.receivedByName,
          criticalValue.departmentName,
          criticalValue.wardName
        )
      );
    }

    // 医生查看节点
    if (criticalValue.viewedAt) {
      nodes.push(
        this.createNode(
          criticalValue,
          TimelineNodeType.VIEW,
          criticalValue.viewedAt,
          criticalValue.viewedBy,
          criticalValue.viewedByName,
          criticalValue.departmentName,
          criticalValue.wardName
        )
      );
    }

    // 医生确认节点
    if (criticalValue.confirmedAt) {
      nodes.push(
        this.createNode(
          criticalValue,
          TimelineNodeType.CONFIRM,
          criticalValue.confirmedAt,
          criticalValue.confirmedBy,
          criticalValue.confirmedByName,
          criticalValue.departmentName,
          criticalValue.wardName
        )
      );
    }

    // 处理节点
    if (criticalValue.handledAt) {
      nodes.push(
        this.createNode(
          criticalValue,
          TimelineNodeType.HANDLE,
          criticalValue.handledAt,
          criticalValue.handledBy,
          criticalValue.handledByName,
          criticalValue.departmentName,
          criticalValue.wardName
        )
      );
    }

    // 关闭节点
    if (criticalValue.closedAt) {
      nodes.push(
        this.createNode(
          criticalValue,
          TimelineNodeType.CLOSE,
          criticalValue.closedAt,
          undefined,
          undefined,
          criticalValue.departmentName,
          criticalValue.wardName
        )
      );
    }

    return nodes;
  }

  /**
   * 创建单个节点
   */
  private createNode(
    criticalValue: CriticalValue,
    type: TimelineNodeType,
    timestamp: Date,
    operatorId?: string,
    operatorName?: string,
    department?: string,
    ward?: string
  ): TimelineNode {
    return {
      id: generateId('node'),
      criticalValueId: criticalValue.id,
      type,
      name: NODE_TYPE_NAMES[type],
      timestamp,
      operatorId,
      operatorName,
      department,
      ward,
      extra: {
        testName: criticalValue.testName,
        resultValue: criticalValue.resultValue,
        criticalType: criticalValue.criticalType,
      },
    };
  }

  /**
   * 按时间戳排序节点
   * @param nodes 节点列表
   * @returns 排序后的节点列表
   */
  private sortNodes(nodes: TimelineNode[]): TimelineNode[] {
    return [...nodes].sort((a, b) => {
      const timeA =
        a.timestamp instanceof Date ? a.timestamp.getTime() : new Date(a.timestamp).getTime();
      const timeB =
        b.timestamp instanceof Date ? b.timestamp.getTime() : new Date(b.timestamp).getTime();
      return timeA - timeB;
    });
  }

  /**
   * 计算各节点耗时（与上一节点的时间差）
   * @param nodes 已排序的节点列表
   */
  private calculateDurations(nodes: TimelineNode[]): void {
    for (let i = 0; i < nodes.length; i++) {
      if (i === 0) {
        // 第一个节点耗时为0
        nodes[i].duration = 0;
      } else {
        // 计算与上一节点的时间差
        const prevNode = nodes[i - 1];
        const duration = calculateTimeDiff(prevNode.timestamp, nodes[i].timestamp);
        nodes[i].duration = duration ?? undefined;
      }
    }
  }

  /**
   * 检测超时节点
   * @param nodes 已排序的节点列表
   * @returns 超时节点列表
   */
  private detectTimeouts(nodes: TimelineNode[]): TimelineNode[] {
    const timeoutNodes: TimelineNode[] = [];

    if (!this.config.timeoutRules || this.config.timeoutRules.length === 0) {
      // 使用默认超时规则
      const defaultRules = this.getDefaultTimeoutRules();

      for (const rule of defaultRules) {
        const timeoutNode = this.checkTimeoutRule(nodes, rule);
        if (timeoutNode) {
          timeoutNodes.push(timeoutNode);
        }
      }
    } else {
      // 使用自定义超时规则
      for (const rule of this.config.timeoutRules) {
        const timeoutNode = this.checkTimeoutRule(nodes, rule);
        if (timeoutNode) {
          timeoutNodes.push(timeoutNode);
        }
      }
    }

    return timeoutNodes;
  }

  /**
   * 获取默认超时规则
   */
  private getDefaultTimeoutRules(): Array<{
    fromNodeType: TimelineNodeType;
    toNodeType: TimelineNodeType;
    threshold: number;
  }> {
    return [
      {
        fromNodeType: TimelineNodeType.ISSUE,
        toNodeType: TimelineNodeType.RECEIVE,
        threshold: 30 * 60 * 1000, // 30分钟
      },
      {
        fromNodeType: TimelineNodeType.RECEIVE,
        toNodeType: TimelineNodeType.VIEW,
        threshold: 15 * 60 * 1000, // 15分钟
      },
      {
        fromNodeType: TimelineNodeType.VIEW,
        toNodeType: TimelineNodeType.CONFIRM,
        threshold: 10 * 60 * 1000, // 10分钟
      },
    ];
  }

  /**
   * 检查单个超时规则
   * @param nodes 节点列表
   * @param rule 超时规则
   * @returns 超时节点（如果超时）
   */
  private checkTimeoutRule(
    nodes: TimelineNode[],
    rule: {
      fromNodeType: TimelineNodeType;
      toNodeType: TimelineNodeType;
      threshold: number;
    }
  ): TimelineNode | null {
    // 找到起始节点
    const fromNode = nodes.find(n => n.type === rule.fromNodeType);
    if (!fromNode) {
      return null;
    }

    // 找到结束节点
    const toNode = nodes.find(n => n.type === rule.toNodeType);

    if (toNode) {
      // 已有结束节点，检查是否超时
      const duration = calculateTimeDiff(fromNode.timestamp, toNode.timestamp);
      if (duration !== null && duration > rule.threshold) {
        // 标记为超时
        toNode.isTimeout = true;
        return toNode;
      }
    } else {
      // 没有结束节点，检查从起始节点到现在是否超时
      const now = new Date();
      const duration = calculateTimeDiff(fromNode.timestamp, now);
      if (duration !== null && duration > rule.threshold) {
        // 创建一个虚拟的超时标记（不添加到nodes列表）
        const timeoutMarker: TimelineNode = {
          id: generateId('timeout'),
          criticalValueId: fromNode.criticalValueId,
          type: rule.toNodeType,
          name: `${NODE_TYPE_NAMES[rule.toNodeType]}（超时）`,
          timestamp: now,
          department: fromNode.department,
          ward: fromNode.ward,
          duration,
          isTimeout: true,
        };
        return timeoutMarker;
      }
    }

    return null;
  }

  /**
   * 计算总流转时间
   * @param nodes 已排序的节点列表
   * @returns 总流转时间（毫秒）
   */
  private calculateTotalDuration(nodes: TimelineNode[]): number {
    if (nodes.length < 2) {
      return 0;
    }

    const firstNode = nodes[0];
    const lastNode = nodes[nodes.length - 1];

    const duration = calculateTimeDiff(firstNode.timestamp, lastNode.timestamp);
    return duration ?? 0;
  }

  /**
   * 获取节点之间的时间差
   * @param nodes 节点列表
   * @param fromType 起始节点类型
   * @param toType 结束节点类型
   * @returns 时间差（毫秒），如果节点不存在则返回 null
   */
  static getDurationBetween(
    nodes: TimelineNode[],
    fromType: TimelineNodeType,
    toType: TimelineNodeType
  ): number | null {
    const fromNode = nodes.find(n => n.type === fromType);
    const toNode = nodes.find(n => n.type === toType);

    if (!fromNode || !toNode) {
      return null;
    }

    return calculateTimeDiff(fromNode.timestamp, toNode.timestamp);
  }

  /**
   * 获取指定类型节点
   * @param nodes 节点列表
   * @param type 节点类型
   * @returns 节点或 undefined
   */
  static getNodeByType(nodes: TimelineNode[], type: TimelineNodeType): TimelineNode | undefined {
    return nodes.find(n => n.type === type);
  }

  /**
   * 获取最后一个节点
   * @param nodes 节点列表
   * @returns 最后一个节点
   */
  static getLastNode(nodes: TimelineNode[]): TimelineNode | undefined {
    return nodes.length > 0 ? nodes[nodes.length - 1] : undefined;
  }

  /**
   * 获取第一个节点
   * @param nodes 节点列表
   * @returns 第一个节点
   */
  static getFirstNode(nodes: TimelineNode[]): TimelineNode | undefined {
    return nodes.length > 0 ? nodes[0] : undefined;
  }
}

/**
 * 创建时间轴构建器实例
 * @param config 配置选项
 * @returns 时间轴构建器实例
 */
export function createTimelineBuilder(config?: TimelineBuilderConfig): TimelineBuilder {
  return new TimelineBuilder(config);
}

/**
 * 快捷函数：从危急值记录构建时间轴
 * @param criticalValue 危急值记录
 * @returns 时间轴对象
 */
export function buildTimeline(criticalValue: CriticalValue): Timeline {
  const builder = new TimelineBuilder();
  return builder.buildFromCriticalValue(criticalValue);
}

/**
 * 快捷函数：从多个危急值记录构建时间轴列表
 * @param criticalValues 危急值记录列表
 * @returns 时间轴列表
 */
export function buildTimelines(criticalValues: CriticalValue[]): Timeline[] {
  const builder = new TimelineBuilder();
  return builder.buildFromCriticalValues(criticalValues);
}
