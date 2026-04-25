/**
 * 规则引擎单元测试
 */

import {
  RuleEngine,
  Rule,
  RuleType,
  RuleContext,
  RuleResult,
  timeoutRuleToRule,
  resultToAlert,
  createDefaultTimeoutRules,
  createRuleEngine,
  getRuleEngine,
  resetRuleEngine
} from '../src/rules/engine';
import {
  Timeline,
  TimelineNode,
  TimelineNodeType,
  AlertLevel,
  TimeoutRule
} from '../src/types';

// 创建测试用时间轴
function createTestTimeline(overrides?: Partial<Timeline>): Timeline {
  const now = new Date();
  const nodes: TimelineNode[] = [
    {
      id: 'node-1',
      criticalValueId: 'cv-1',
      type: TimelineNodeType.ISSUE,
      name: 'LIS发出',
      timestamp: new Date(now.getTime() - 60 * 60 * 1000), // 1小时前
      department: '内科',
      ward: '内科一病区'
    },
    {
      id: 'node-2',
      criticalValueId: 'cv-1',
      type: TimelineNodeType.RECEIVE,
      name: '护士站接收',
      timestamp: new Date(now.getTime() - 45 * 60 * 1000), // 45分钟前
      duration: 15 * 60 * 1000,
      department: '内科',
      ward: '内科一病区'
    },
    {
      id: 'node-3',
      criticalValueId: 'cv-1',
      type: TimelineNodeType.VIEW,
      name: '医生查看',
      timestamp: new Date(now.getTime() - 30 * 60 * 1000), // 30分钟前
      duration: 15 * 60 * 1000,
      department: '内科',
      ward: '内科一病区'
    },
    {
      id: 'node-4',
      criticalValueId: 'cv-1',
      type: TimelineNodeType.CONFIRM,
      name: '医生确认',
      timestamp: new Date(now.getTime() - 20 * 60 * 1000), // 20分钟前
      duration: 10 * 60 * 1000,
      department: '内科',
      ward: '内科一病区'
    }
  ];

  return {
    id: 'timeline-1',
    criticalValueId: 'cv-1',
    patientId: 'patient-1',
    patientName: '测试患者',
    testName: '血钾',
    department: '内科',
    ward: '内科一病区',
    nodes,
    totalDuration: 40 * 60 * 1000,
    hasTimeout: false,
    timeoutNodes: [],
    createdAt: now,
    updatedAt: now,
    ...overrides
  };
}

// 创建测试用规则
function createTestRule(overrides?: Partial<Rule>): Rule {
  const baseRule: Rule = {
    id: 'test-rule-1',
    name: '测试规则',
    description: '用于测试的规则',
    type: RuleType.TIMEOUT,
    enabled: true,
    priority: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
    execute: (_context: RuleContext): RuleResult => {
      return {
        ruleId: baseRule.id,
        ruleName: baseRule.name,
        triggered: true,
        alertLevel: AlertLevel.WARNING,
        reason: '测试触发'
      };
    }
  };

  // 应用覆盖
  if (overrides) {
    Object.assign(baseRule, overrides);
  }

  return baseRule;
}

describe('RuleEngine', () => {
  let engine: RuleEngine;

  beforeEach(() => {
    engine = new RuleEngine();
  });

  describe('register', () => {
    it('应该成功注册有效规则', () => {
      const rule = createTestRule();
      const result = engine.register(rule);
      expect(result).toBe(true);
      expect(engine.getRule(rule.id)).toBe(rule);
    });

    it('应该拒绝注册无效规则（缺少id）', () => {
      const rule = { ...createTestRule(), id: '' };
      const result = engine.register(rule as Rule);
      expect(result).toBe(false);
    });

    it('应该拒绝注册无效规则（缺少name）', () => {
      const rule = { ...createTestRule(), name: '' };
      const result = engine.register(rule as Rule);
      expect(result).toBe(false);
    });

    it('应该覆盖已存在的规则', () => {
      const rule1 = createTestRule({ id: 'same-id', name: '规则1' });
      const rule2 = createTestRule({ id: 'same-id', name: '规则2' });
      engine.register(rule1);
      engine.register(rule2);
      expect(engine.getRule('same-id')?.name).toBe('规则2');
    });
  });

  describe('registerAll', () => {
    it('应该批量注册多个规则', () => {
      const rules = [
        createTestRule({ id: 'rule-1' }),
        createTestRule({ id: 'rule-2' }),
        createTestRule({ id: 'rule-3' })
      ];
      const count = engine.registerAll(rules);
      expect(count).toBe(3);
      expect(engine.getAllRules().length).toBe(3);
    });

    it('应该跳过无效规则', () => {
      const rules = [
        createTestRule({ id: 'rule-1' }),
        { id: '', name: '', type: RuleType.CUSTOM, enabled: true, priority: 1, createdAt: new Date(), updatedAt: new Date(), execute: () => ({ ruleId: '', ruleName: '', triggered: false, alertLevel: AlertLevel.INFO }) } as Rule,
        createTestRule({ id: 'rule-2' })
      ];
      const count = engine.registerAll(rules);
      expect(count).toBe(2);
    });
  });

  describe('unregister', () => {
    it('应该成功注销已注册的规则', () => {
      const rule = createTestRule();
      engine.register(rule);
      const result = engine.unregister(rule.id);
      expect(result).toBe(true);
      expect(engine.getRule(rule.id)).toBeUndefined();
    });

    it('应该返回false当规则不存在时', () => {
      const result = engine.unregister('non-existent');
      expect(result).toBe(false);
    });
  });

  describe('getRule', () => {
    it('应该返回指定规则', () => {
      const rule = createTestRule();
      engine.register(rule);
      expect(engine.getRule(rule.id)).toBe(rule);
    });

    it('应该返回undefined当规则不存在时', () => {
      expect(engine.getRule('non-existent')).toBeUndefined();
    });
  });

  describe('getAllRules', () => {
    it('应该返回所有规则', () => {
      const rules = [
        createTestRule({ id: 'rule-1' }),
        createTestRule({ id: 'rule-2' })
      ];
      engine.registerAll(rules);
      const allRules = engine.getAllRules();
      expect(allRules.length).toBe(2);
    });

    it('应该返回空数组当没有规则时', () => {
      expect(engine.getAllRules()).toEqual([]);
    });
  });

  describe('getEnabledRules', () => {
    it('应该只返回启用的规则', () => {
      engine.registerAll([
        createTestRule({ id: 'rule-1', enabled: true }),
        createTestRule({ id: 'rule-2', enabled: false }),
        createTestRule({ id: 'rule-3', enabled: true })
      ]);
      const enabledRules = engine.getEnabledRules();
      expect(enabledRules.length).toBe(2);
    });

    it('应该按优先级排序', () => {
      engine.registerAll([
        createTestRule({ id: 'rule-1', priority: 3 }),
        createTestRule({ id: 'rule-2', priority: 1 }),
        createTestRule({ id: 'rule-3', priority: 2 })
      ]);
      const enabledRules = engine.getEnabledRules();
      expect(enabledRules[0].id).toBe('rule-2');
      expect(enabledRules[1].id).toBe('rule-3');
      expect(enabledRules[2].id).toBe('rule-1');
    });
  });

  describe('enableRule / disableRule', () => {
    it('应该启用规则', () => {
      const rule = createTestRule({ enabled: false });
      engine.register(rule);
      engine.enableRule(rule.id);
      expect(engine.getRule(rule.id)?.enabled).toBe(true);
    });

    it('应该禁用规则', () => {
      const rule = createTestRule({ enabled: true });
      engine.register(rule);
      engine.disableRule(rule.id);
      expect(engine.getRule(rule.id)?.enabled).toBe(false);
    });

    it('应该返回false当规则不存在时', () => {
      expect(engine.enableRule('non-existent')).toBe(false);
      expect(engine.disableRule('non-existent')).toBe(false);
    });
  });

  describe('updatePriority', () => {
    it('应该更新规则优先级', () => {
      const rule = createTestRule({ priority: 1 });
      engine.register(rule);
      engine.updatePriority(rule.id, 5);
      expect(engine.getRule(rule.id)?.priority).toBe(5);
    });

    it('应该返回false当规则不存在时', () => {
      expect(engine.updatePriority('non-existent', 5)).toBe(false);
    });
  });

  describe('execute', () => {
    it('应该执行所有启用的规则', () => {
      engine.registerAll([
        createTestRule({ id: 'rule-1' }),
        createTestRule({ id: 'rule-2' })
      ]);
      const timeline = createTestTimeline();
      const context: RuleContext = {
        timeline,
        nodes: timeline.nodes
      };
      const results = engine.execute(context);
      expect(results.length).toBe(2);
    });

    it('应该跳过禁用的规则', () => {
      engine.registerAll([
        createTestRule({ id: 'rule-1', enabled: true }),
        createTestRule({ id: 'rule-2', enabled: false })
      ]);
      const timeline = createTestTimeline();
      const context: RuleContext = {
        timeline,
        nodes: timeline.nodes
      };
      const results = engine.execute(context);
      expect(results.length).toBe(1);
    });

    it('应该根据科室过滤规则', () => {
      engine.registerAll([
        createTestRule({ id: 'rule-1', departments: ['内科'] }),
        createTestRule({ id: 'rule-2', departments: ['外科'] })
      ]);
      const timeline = createTestTimeline({ department: '内科' });
      const context: RuleContext = {
        timeline,
        nodes: timeline.nodes
      };
      const results = engine.execute(context);
      expect(results.length).toBe(1);
      expect(results[0].ruleId).toBe('rule-1');
    });

    it('应该根据病区过滤规则', () => {
      engine.registerAll([
        createTestRule({ id: 'rule-1', wards: ['内科一病区'] }),
        createTestRule({ id: 'rule-2', wards: ['内科二病区'] })
      ]);
      const timeline = createTestTimeline({ ward: '内科一病区' });
      const context: RuleContext = {
        timeline,
        nodes: timeline.nodes
      };
      const results = engine.execute(context);
      expect(results.length).toBe(1);
      expect(results[0].ruleId).toBe('rule-1');
    });
  });

  describe('executeAndFilter', () => {
    it('应该只返回触发的结果', () => {
      engine.registerAll([
        createTestRule({
          id: 'rule-1',
          execute: () => ({
            ruleId: 'rule-1',
            ruleName: '规则1',
            triggered: true,
            alertLevel: AlertLevel.WARNING
          })
        }),
        createTestRule({
          id: 'rule-2',
          execute: () => ({
            ruleId: 'rule-2',
            ruleName: '规则2',
            triggered: false,
            alertLevel: AlertLevel.INFO
          })
        })
      ]);
      const timeline = createTestTimeline();
      const context: RuleContext = {
        timeline,
        nodes: timeline.nodes
      };
      const results = engine.executeAndFilter(context);
      expect(results.length).toBe(1);
      expect(results[0].ruleId).toBe('rule-1');
    });
  });

  describe('getStats', () => {
    it('应该返回正确的统计信息', () => {
      engine.registerAll([
        createTestRule({ id: 'rule-1', enabled: true }),
        createTestRule({ id: 'rule-2', enabled: false }),
        createTestRule({ id: 'rule-3', enabled: true })
      ]);
      const timeline = createTestTimeline();
      const context: RuleContext = {
        timeline,
        nodes: timeline.nodes
      };
      engine.execute(context);
      const stats = engine.getStats();
      expect(stats.totalRules).toBe(3);
      expect(stats.enabledRules).toBe(2);
      expect(stats.executionCount).toBe(2);
    });
  });

  describe('clear', () => {
    it('应该清空所有规则', () => {
      engine.registerAll([
        createTestRule({ id: 'rule-1' }),
        createTestRule({ id: 'rule-2' })
      ]);
      engine.clear();
      expect(engine.getAllRules().length).toBe(0);
    });
  });
});

describe('timeoutRuleToRule', () => {
  it('应该正确转换超时规则', () => {
    const timeoutRule: TimeoutRule = {
      id: 'timeout-1',
      name: 'LIS发出后30分钟未接收',
      description: '测试超时规则',
      fromNodeType: TimelineNodeType.ISSUE,
      toNodeType: TimelineNodeType.RECEIVE,
      threshold: 30 * 60 * 1000,
      alertLevel: AlertLevel.WARNING,
      enabled: true,
      priority: 1,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    const rule = timeoutRuleToRule(timeoutRule);
    expect(rule.id).toBe(timeoutRule.id);
    expect(rule.name).toBe(timeoutRule.name);
    expect(rule.type).toBe(RuleType.TIMEOUT);
    expect(rule.enabled).toBe(true);
  });

  it('应该检测超时（已超时）', () => {
    const timeoutRule: TimeoutRule = {
      id: 'timeout-1',
      name: 'LIS发出后30分钟未接收',
      fromNodeType: TimelineNodeType.ISSUE,
      toNodeType: TimelineNodeType.RECEIVE,
      threshold: 10 * 60 * 1000, // 10分钟阈值
      alertLevel: AlertLevel.WARNING,
      enabled: true,
      priority: 1,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    const rule = timeoutRuleToRule(timeoutRule);
    const timeline = createTestTimeline();
    const context: RuleContext = {
      timeline,
      nodes: timeline.nodes
    };

    const result = rule.execute(context) as RuleResult;
    expect(result.triggered).toBe(true);
    expect(result.timeoutDuration).toBe(15 * 60 * 1000); // 15分钟
  });

  it('应该检测超时（未超时）', () => {
    const timeoutRule: TimeoutRule = {
      id: 'timeout-1',
      name: 'LIS发出后30分钟未接收',
      fromNodeType: TimelineNodeType.ISSUE,
      toNodeType: TimelineNodeType.RECEIVE,
      threshold: 60 * 60 * 1000, // 60分钟阈值
      alertLevel: AlertLevel.WARNING,
      enabled: true,
      priority: 1,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    const rule = timeoutRuleToRule(timeoutRule);
    const timeline = createTestTimeline();
    const context: RuleContext = {
      timeline,
      nodes: timeline.nodes
    };

    const result = rule.execute(context) as RuleResult;
    expect(result.triggered).toBe(false);
  });

  it('应该处理缺少起始节点的情况', () => {
    const timeoutRule: TimeoutRule = {
      id: 'timeout-1',
      name: '不存在的节点类型',
      fromNodeType: TimelineNodeType.HANDLE,
      toNodeType: TimelineNodeType.CLOSE,
      threshold: 10 * 60 * 1000,
      alertLevel: AlertLevel.WARNING,
      enabled: true,
      priority: 1,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    const rule = timeoutRuleToRule(timeoutRule);
    const timeline = createTestTimeline();
    const context: RuleContext = {
      timeline,
      nodes: timeline.nodes
    };

    const result = rule.execute(context) as RuleResult;
    expect(result.triggered).toBe(false);
    expect(result.reason).toContain('未找到起始节点');
  });

  it('应该处理缺少结束节点的情况（使用当前时间）', () => {
    const timeoutRule: TimeoutRule = {
      id: 'timeout-1',
      name: '医生确认后处理',
      fromNodeType: TimelineNodeType.CONFIRM,
      toNodeType: TimelineNodeType.HANDLE,
      threshold: 5 * 60 * 1000, // 5分钟阈值
      alertLevel: AlertLevel.ERROR,
      enabled: true,
      priority: 1,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    const rule = timeoutRuleToRule(timeoutRule);
    const timeline = createTestTimeline();
    const context: RuleContext = {
      timeline,
      nodes: timeline.nodes
    };

    const result = rule.execute(context) as RuleResult;
    // 确认节点是20分钟前，已经超过5分钟阈值
    expect(result.triggered).toBe(true);
  });
});

describe('resultToAlert', () => {
  it('应该正确转换规则结果为预警', () => {
    const timeline = createTestTimeline();
    const result: RuleResult = {
      ruleId: 'rule-1',
      ruleName: '测试规则',
      triggered: true,
      alertLevel: AlertLevel.WARNING,
      reason: '超时警告',
      timeoutDuration: 45 * 60 * 1000,
      expectedDuration: 30 * 60 * 1000,
      fromNode: timeline.nodes[0],
      toNode: timeline.nodes[1]
    };

    const alert = resultToAlert(result, timeline);
    expect(alert.criticalValueId).toBe(timeline.criticalValueId);
    expect(alert.timelineId).toBe(timeline.id);
    expect(alert.ruleId).toBe(result.ruleId);
    expect(alert.ruleName).toBe(result.ruleName);
    expect(alert.level).toBe(result.alertLevel);
    expect(alert.timeoutDuration).toBe(result.timeoutDuration);
    expect(alert.expectedDuration).toBe(result.expectedDuration);
    expect(alert.handled).toBe(false);
  });
});

describe('createDefaultTimeoutRules', () => {
  it('应该创建3条默认超时规则', () => {
    const rules = createDefaultTimeoutRules();
    expect(rules.length).toBe(3);
  });

  it('默认规则应该覆盖关键环节', () => {
    const rules = createDefaultTimeoutRules();
    const fromTypes = rules.map(r => r.fromNodeType);
    const toTypes = rules.map(r => r.toNodeType);

    expect(fromTypes).toContain(TimelineNodeType.ISSUE);
    expect(fromTypes).toContain(TimelineNodeType.RECEIVE);
    expect(fromTypes).toContain(TimelineNodeType.VIEW);
    expect(toTypes).toContain(TimelineNodeType.RECEIVE);
    expect(toTypes).toContain(TimelineNodeType.VIEW);
    expect(toTypes).toContain(TimelineNodeType.CONFIRM);
  });
});

describe('createRuleEngine', () => {
  it('应该创建新的规则引擎实例', () => {
    const engine1 = createRuleEngine();
    const engine2 = createRuleEngine();
    expect(engine1).not.toBe(engine2);
  });

  it('应该使用自定义规则初始化', () => {
    const customRule = createTestRule({ id: 'custom-1' });
    const engine = createRuleEngine({
      customRules: [customRule]
    });
    expect(engine.getRule('custom-1')).toBeDefined();
  });
});

describe('getRuleEngine / resetRuleEngine', () => {
  beforeEach(() => {
    resetRuleEngine();
  });

  it('应该返回单例实例', () => {
    const engine1 = getRuleEngine();
    const engine2 = getRuleEngine();
    expect(engine1).toBe(engine2);
  });

  it('重置后应该返回新实例', () => {
    const engine1 = getRuleEngine();
    resetRuleEngine();
    const engine2 = getRuleEngine();
    expect(engine1).not.toBe(engine2);
  });
});

describe('规则执行异常处理', () => {
  it('应该捕获规则执行异常', () => {
    const errorRule: Rule = {
      id: 'error-rule',
      name: '会抛出异常的规则',
      type: RuleType.CUSTOM,
      enabled: true,
      priority: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
      execute: () => {
        throw new Error('规则执行错误');
      }
    };

    const engine = new RuleEngine();
    engine.register(errorRule);

    const timeline = createTestTimeline();
    const context: RuleContext = {
      timeline,
      nodes: timeline.nodes
    };

    const results = engine.execute(context);
    expect(results.length).toBe(1);
    expect(results[0].triggered).toBe(false);
    expect(results[0].reason).toContain('规则执行异常');
  });
});

describe('规则返回数组结果', () => {
  it('应该正确处理返回数组的规则', () => {
    const multiResultRule: Rule = {
      id: 'multi-rule',
      name: '返回多个结果的规则',
      type: RuleType.CUSTOM,
      enabled: true,
      priority: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
      execute: (): RuleResult[] => {
        return [
          {
            ruleId: 'multi-rule',
            ruleName: '结果1',
            triggered: true,
            alertLevel: AlertLevel.WARNING
          },
          {
            ruleId: 'multi-rule',
            ruleName: '结果2',
            triggered: false,
            alertLevel: AlertLevel.INFO
          }
        ];
      }
    };

    const engine = new RuleEngine();
    engine.register(multiResultRule);

    const timeline = createTestTimeline();
    const context: RuleContext = {
      timeline,
      nodes: timeline.nodes
    };

    const results = engine.execute(context);
    expect(results.length).toBe(2);
  });
});
