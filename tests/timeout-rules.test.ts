/**
 * 超时检测规则单元测试
 */

import {
  createTimeoutRules,
  createTimeoutRule,
  createTimeoutRuleObjects,
  detectTimeouts,
  detectTimeoutsBatch,
  getTimeoutStatistics,
  sortTimeoutsBySeverity,
  createCustomTimeoutRule,
  mergeTimeoutConfig,
  TimeoutRuleConfig
} from '../src/rules/timeout-rules';
import {
  TimeoutRule,
  Timeline,
  TimelineNode,
  TimelineNodeType,
  AlertLevel
} from '../src/types';
import { RuleType } from '../src/rules/engine';

// 辅助函数：创建测试用时间轴节点
function createNode(
  id: string,
  type: TimelineNodeType,
  timestamp: Date,
  options?: { duration?: number; operatorName?: string }
): TimelineNode {
  return {
    id,
    criticalValueId: 'test-cv-001',
    type,
    name: type,
    timestamp,
    duration: options?.duration,
    operatorName: options?.operatorName
  };
}

// 辅助函数：创建测试用时间轴
function createTimeline(
  id: string,
  nodes: TimelineNode[],
  options?: {
    patientId?: string;
    patientName?: string;
    testName?: string;
    department?: string;
    ward?: string;
  }
): Timeline {
  return {
    id,
    criticalValueId: 'test-cv-001',
    patientId: options?.patientId || 'P001',
    patientName: options?.patientName || '测试患者',
    testName: options?.testName || '血钾',
    department: options?.department || '内科',
    ward: options?.ward,
    nodes,
    totalDuration: nodes.length > 0
      ? nodes[nodes.length - 1].timestamp.getTime() - nodes[0].timestamp.getTime()
      : 0,
    hasTimeout: false,
    timeoutNodes: [],
    createdAt: new Date(),
    updatedAt: new Date()
  };
}

describe('createTimeoutRules', () => {
  test('使用默认配置创建规则', () => {
    const rules = createTimeoutRules();

    expect(rules).toHaveLength(5);
    expect(rules[0].name).toBe('LIS发出后未接收');
    expect(rules[1].name).toBe('护士站接收后医生未查看');
    expect(rules[2].name).toBe('医生查看后未确认');
    expect(rules[3].name).toBe('医生确认后未处理');
    expect(rules[4].name).toBe('处理后未关闭');
  });

  test('使用自定义配置创建规则', () => {
    const config: TimeoutRuleConfig = {
      issueToReceiveThreshold: 20 * 60 * 1000, // 20分钟
      receiveToViewThreshold: 10 * 60 * 1000,  // 10分钟
      viewToConfirmThreshold: 5 * 60 * 1000,   // 5分钟
      enabled: false
    };

    const rules = createTimeoutRules(config);

    expect(rules[0].threshold).toBe(20 * 60 * 1000);
    expect(rules[1].threshold).toBe(10 * 60 * 1000);
    expect(rules[2].threshold).toBe(5 * 60 * 1000);
    expect(rules[0].enabled).toBe(false);
    // 每个规则有自己的默认预警级别
    expect(rules[0].alertLevel).toBe(AlertLevel.WARNING);
    expect(rules[2].alertLevel).toBe(AlertLevel.ERROR);
  });

  test('规则包含正确的节点类型', () => {
    const rules = createTimeoutRules();

    expect(rules[0].fromNodeType).toBe(TimelineNodeType.ISSUE);
    expect(rules[0].toNodeType).toBe(TimelineNodeType.RECEIVE);

    expect(rules[1].fromNodeType).toBe(TimelineNodeType.RECEIVE);
    expect(rules[1].toNodeType).toBe(TimelineNodeType.VIEW);

    expect(rules[2].fromNodeType).toBe(TimelineNodeType.VIEW);
    expect(rules[2].toNodeType).toBe(TimelineNodeType.CONFIRM);
  });

  test('规则优先级正确', () => {
    const rules = createTimeoutRules();

    expect(rules[0].priority).toBe(1);
    expect(rules[1].priority).toBe(2);
    expect(rules[2].priority).toBe(3);
    expect(rules[3].priority).toBe(4);
    expect(rules[4].priority).toBe(5);
  });
});

describe('createTimeoutRule', () => {
  test('创建单个 Rule 对象', () => {
    const timeoutRule: TimeoutRule = {
      id: 'test-rule-001',
      name: '测试规则',
      description: '测试描述',
      fromNodeType: TimelineNodeType.ISSUE,
      toNodeType: TimelineNodeType.RECEIVE,
      threshold: 30 * 60 * 1000,
      alertLevel: AlertLevel.WARNING,
      enabled: true,
      priority: 1,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    const rule = createTimeoutRule(timeoutRule);

    expect(rule.id).toBe('test-rule-001');
    expect(rule.name).toBe('测试规则');
    expect(rule.type).toBe(RuleType.TIMEOUT);
    expect(rule.enabled).toBe(true);
    expect(typeof rule.execute).toBe('function');
  });
});

describe('createTimeoutRuleObjects', () => {
  test('批量创建 Rule 对象', () => {
    const rules = createTimeoutRuleObjects();

    expect(rules).toHaveLength(5);
    expect(rules[0].type).toBe(RuleType.TIMEOUT);
    expect(rules.every(r => typeof r.execute === 'function')).toBe(true);
  });

  test('使用自定义配置创建 Rule 对象', () => {
    const rules = createTimeoutRuleObjects({
      issueToReceiveThreshold: 45 * 60 * 1000
    });

    // 执行规则检查阈值
    const now = new Date();
    const issueTime = new Date(now.getTime() - 50 * 60 * 1000);
    const nodes = [
      createNode('n1', TimelineNodeType.ISSUE, issueTime)
    ];
    const timeline = createTimeline('t1', nodes);

    const result = rules[0].execute({ timeline, nodes }) as any;

    expect(result.triggered).toBe(true);
    // 超时时长大约50分钟（允许±1秒误差）
    expect(result.timeoutDuration).toBeGreaterThanOrEqual(50 * 60 * 1000 - 1000);
    expect(result.timeoutDuration).toBeLessThanOrEqual(50 * 60 * 1000 + 1000);
    expect(result.expectedDuration).toBe(45 * 60 * 1000);
  });
});

describe('detectTimeouts', () => {
  test('检测无超时的时间轴', () => {
    const now = new Date();
    const nodes = [
      createNode('n1', TimelineNodeType.ISSUE, new Date(now.getTime() - 10 * 60 * 1000)),
      createNode('n2', TimelineNodeType.RECEIVE, new Date(now.getTime() - 5 * 60 * 1000)),
      createNode('n3', TimelineNodeType.VIEW, new Date(now.getTime() - 2 * 60 * 1000))
    ];
    const timeline = createTimeline('t1', nodes);
    const rules = createTimeoutRules();

    const results = detectTimeouts(timeline, rules);

    // 10分钟 < 30分钟，未超时
    const issueToReceive = results.find(r => r.ruleId === 'timeout-issue-to-receive');
    expect(issueToReceive?.triggered).toBe(false);

    // 3分钟 < 15分钟，未超时
    const receiveToView = results.find(r => r.ruleId === 'timeout-receive-to-view');
    expect(receiveToView?.triggered).toBe(false);
  });

  test('检测有超时的时间轴', () => {
    const now = new Date();
    const nodes = [
      createNode('n1', TimelineNodeType.ISSUE, new Date(now.getTime() - 45 * 60 * 1000)),
      createNode('n2', TimelineNodeType.RECEIVE, new Date(now.getTime() - 10 * 60 * 1000))
    ];
    const timeline = createTimeline('t1', nodes);
    const rules = createTimeoutRules();

    const results = detectTimeouts(timeline, rules);

    // 35分钟 > 30分钟，超时
    const issueToReceive = results.find(r => r.ruleId === 'timeout-issue-to-receive');
    expect(issueToReceive?.triggered).toBe(true);
    expect(issueToReceive?.reason).toContain('超时');
    expect(issueToReceive?.timeoutDuration).toBe(35 * 60 * 1000);
  });

  test('检测未完成节点（无结束节点）', () => {
    const now = new Date();
    const nodes = [
      createNode('n1', TimelineNodeType.ISSUE, new Date(now.getTime() - 60 * 60 * 1000))
    ];
    const timeline = createTimeline('t1', nodes);
    const rules = createTimeoutRules();

    const results = detectTimeouts(timeline, rules);

    // 60分钟 > 30分钟，超时
    const issueToReceive = results.find(r => r.ruleId === 'timeout-issue-to-receive');
    expect(issueToReceive?.triggered).toBe(true);
    expect(issueToReceive?.toNode).toBeUndefined();
  });

  test('跳过禁用的规则', () => {
    const now = new Date();
    const nodes = [
      createNode('n1', TimelineNodeType.ISSUE, new Date(now.getTime() - 60 * 60 * 1000)),
      createNode('n2', TimelineNodeType.RECEIVE, new Date(now.getTime() - 20 * 60 * 1000))
    ];
    const timeline = createTimeline('t1', nodes);

    const rules = createTimeoutRules({ enabled: false });

    const results = detectTimeouts(timeline, rules);

    // 所有规则都被禁用
    expect(results).toHaveLength(0);
  });

  test('返回所有规则结果（包括未触发）', () => {
    const now = new Date();
    const nodes = [
      createNode('n1', TimelineNodeType.ISSUE, new Date(now.getTime() - 10 * 60 * 1000)),
      createNode('n2', TimelineNodeType.RECEIVE, new Date(now.getTime() - 5 * 60 * 1000))
    ];
    const timeline = createTimeline('t1', nodes);
    const rules = createTimeoutRules();

    const results = detectTimeouts(timeline, rules);

    // 返回所有启用的规则结果
    expect(results.length).toBeGreaterThan(0);
    expect(results.every(r => r.ruleId && r.ruleName)).toBe(true);
  });
});

describe('detectTimeoutsBatch', () => {
  test('批量检测多个时间轴', () => {
    const now = new Date();

    const timeline1 = createTimeline('t1', [
      createNode('n1', TimelineNodeType.ISSUE, new Date(now.getTime() - 45 * 60 * 1000)),
      createNode('n2', TimelineNodeType.RECEIVE, new Date(now.getTime() - 10 * 60 * 1000))
    ]);

    const timeline2 = createTimeline('t2', [
      createNode('n3', TimelineNodeType.ISSUE, new Date(now.getTime() - 10 * 60 * 1000)),
      createNode('n4', TimelineNodeType.RECEIVE, new Date(now.getTime() - 5 * 60 * 1000))
    ]);

    const rules = createTimeoutRules();
    const results = detectTimeoutsBatch([timeline1, timeline2], rules);

    expect(results.has('t1')).toBe(true);
    expect(results.has('t2')).toBe(false); // 无超时
    expect(results.get('t1')?.length).toBeGreaterThan(0);
  });

  test('空时间轴列表', () => {
    const rules = createTimeoutRules();
    const results = detectTimeoutsBatch([], rules);

    expect(results.size).toBe(0);
  });
});

describe('getTimeoutStatistics', () => {
  test('统计超时结果', () => {
    const results = [
      { ruleId: 'r1', ruleName: '规则1', triggered: true, alertLevel: AlertLevel.WARNING, timeoutDuration: 40 * 60 * 1000, expectedDuration: 30 * 60 * 1000 },
      { ruleId: 'r2', ruleName: '规则2', triggered: true, alertLevel: AlertLevel.ERROR, timeoutDuration: 20 * 60 * 1000, expectedDuration: 15 * 60 * 1000 },
      { ruleId: 'r3', ruleName: '规则3', triggered: false, alertLevel: AlertLevel.INFO }
    ] as any;

    const stats = getTimeoutStatistics(results);

    expect(stats.total).toBe(3);
    expect(stats.timeoutCount).toBe(2);
    expect(stats.timeoutRate).toBeCloseTo(2 / 3);
    expect(stats.byRule['r1']).toBe(1);
    expect(stats.byRule['r2']).toBe(1);
    expect(stats.byLevel[AlertLevel.WARNING]).toBe(1);
    expect(stats.byLevel[AlertLevel.ERROR]).toBe(1);
  });

  test('空结果统计', () => {
    const stats = getTimeoutStatistics([]);

    expect(stats.total).toBe(0);
    expect(stats.timeoutCount).toBe(0);
    expect(stats.timeoutRate).toBe(0);
    expect(stats.avgTimeoutDuration).toBe(0);
  });

  test('计算平均超时时长', () => {
    const results = [
      { ruleId: 'r1', ruleName: '规则1', triggered: true, alertLevel: AlertLevel.WARNING, timeoutDuration: 40 * 60 * 1000, expectedDuration: 30 * 60 * 1000 },
      { ruleId: 'r2', ruleName: '规则2', triggered: true, alertLevel: AlertLevel.ERROR, timeoutDuration: 20 * 60 * 1000, expectedDuration: 10 * 60 * 1000 }
    ] as any;

    const stats = getTimeoutStatistics(results);

    // 超时时长: (40-30) + (20-10) = 20 分钟
    expect(stats.avgTimeoutDuration).toBe(10 * 60 * 1000);
  });
});

describe('sortTimeoutsBySeverity', () => {
  test('按严重程度排序', () => {
    const results = [
      { ruleId: 'r1', ruleName: '规则1', triggered: true, alertLevel: AlertLevel.WARNING, timeoutDuration: 40 * 60 * 1000, expectedDuration: 30 * 60 * 1000 },
      { ruleId: 'r2', ruleName: '规则2', triggered: true, alertLevel: AlertLevel.ERROR, timeoutDuration: 20 * 60 * 1000, expectedDuration: 15 * 60 * 1000 },
      { ruleId: 'r3', ruleName: '规则3', triggered: true, alertLevel: AlertLevel.CRITICAL, timeoutDuration: 50 * 60 * 1000, expectedDuration: 30 * 60 * 1000 }
    ] as any;

    const sorted = sortTimeoutsBySeverity(results);

    expect(sorted[0].alertLevel).toBe(AlertLevel.CRITICAL);
    expect(sorted[1].alertLevel).toBe(AlertLevel.ERROR);
    expect(sorted[2].alertLevel).toBe(AlertLevel.WARNING);
  });

  test('同级别按超时时长排序', () => {
    const results = [
      { ruleId: 'r1', ruleName: '规则1', triggered: true, alertLevel: AlertLevel.WARNING, timeoutDuration: 40 * 60 * 1000, expectedDuration: 30 * 60 * 1000 },
      { ruleId: 'r2', ruleName: '规则2', triggered: true, alertLevel: AlertLevel.WARNING, timeoutDuration: 50 * 60 * 1000, expectedDuration: 30 * 60 * 1000 }
    ] as any;

    const sorted = sortTimeoutsBySeverity(results);

    // 超时20分钟 > 超时10分钟
    expect(sorted[0].timeoutDuration! - sorted[0].expectedDuration!).toBeGreaterThan(
      sorted[1].timeoutDuration! - sorted[1].expectedDuration!
    );
  });

  test('过滤未触发的结果', () => {
    const results = [
      { ruleId: 'r1', ruleName: '规则1', triggered: true, alertLevel: AlertLevel.WARNING },
      { ruleId: 'r2', ruleName: '规则2', triggered: false, alertLevel: AlertLevel.ERROR }
    ] as any;

    const sorted = sortTimeoutsBySeverity(results);

    expect(sorted).toHaveLength(1);
    expect(sorted[0].triggered).toBe(true);
  });
});

describe('createCustomTimeoutRule', () => {
  test('创建自定义超时规则', () => {
    const rule = createCustomTimeoutRule(
      'custom-001',
      '自定义规则',
      TimelineNodeType.ISSUE,
      TimelineNodeType.CONFIRM,
      60 * 60 * 1000
    );

    expect(rule.id).toBe('custom-001');
    expect(rule.name).toBe('自定义规则');
    expect(rule.fromNodeType).toBe(TimelineNodeType.ISSUE);
    expect(rule.toNodeType).toBe(TimelineNodeType.CONFIRM);
    expect(rule.threshold).toBe(60 * 60 * 1000);
    expect(rule.alertLevel).toBe(AlertLevel.WARNING);
    expect(rule.enabled).toBe(true);
  });

  test('创建自定义超时规则（带选项）', () => {
    const rule = createCustomTimeoutRule(
      'custom-002',
      '自定义规则',
      TimelineNodeType.VIEW,
      TimelineNodeType.HANDLE,
      30 * 60 * 1000,
      {
        description: '自定义描述',
        alertLevel: AlertLevel.ERROR,
        enabled: false,
        priority: 5,
        departments: ['内科', '外科'],
        wards: ['ICU']
      }
    );

    expect(rule.description).toBe('自定义描述');
    expect(rule.alertLevel).toBe(AlertLevel.ERROR);
    expect(rule.enabled).toBe(false);
    expect(rule.priority).toBe(5);
    expect(rule.departments).toEqual(['内科', '外科']);
    expect(rule.wards).toEqual(['ICU']);
  });
});

describe('mergeTimeoutConfig', () => {
  test('合并配置', () => {
    const base: TimeoutRuleConfig = {
      issueToReceiveThreshold: 30 * 60 * 1000,
      receiveToViewThreshold: 15 * 60 * 1000
    };

    const override: TimeoutRuleConfig = {
      issueToReceiveThreshold: 45 * 60 * 1000
    };

    const merged = mergeTimeoutConfig(base, override);

    expect(merged.issueToReceiveThreshold).toBe(45 * 60 * 1000);
    expect(merged.receiveToViewThreshold).toBe(15 * 60 * 1000);
  });

  test('空覆盖配置', () => {
    const base: TimeoutRuleConfig = {
      issueToReceiveThreshold: 30 * 60 * 1000
    };

    const merged = mergeTimeoutConfig(base, {});

    expect(merged.issueToReceiveThreshold).toBe(30 * 60 * 1000);
  });
});

describe('规则执行测试', () => {
  test('Rule execute 方法正常工作', () => {
    const rules = createTimeoutRuleObjects();
    const now = new Date();

    const nodes = [
      createNode('n1', TimelineNodeType.ISSUE, new Date(now.getTime() - 45 * 60 * 1000)),
      createNode('n2', TimelineNodeType.RECEIVE, new Date(now.getTime() - 10 * 60 * 1000))
    ];
    const timeline = createTimeline('t1', nodes);

    const result = rules[0].execute({ timeline, nodes }) as any;

    expect(result.triggered).toBe(true);
    expect(result.ruleId).toBe('timeout-issue-to-receive');
    expect(result.fromNode).toBeDefined();
    expect(result.toNode).toBeDefined();
  });

  test('Rule execute 方法处理缺失节点', () => {
    const rules = createTimeoutRuleObjects();
    const now = new Date();

    const nodes = [
      createNode('n1', TimelineNodeType.VIEW, new Date(now.getTime() - 5 * 60 * 1000))
    ];
    const timeline = createTimeline('t1', nodes);

    const result = rules[0].execute({ timeline, nodes }) as any;

    expect(result.triggered).toBe(false);
    expect(result.reason).toContain('未找到起始节点');
  });
});
