/**
 * 预警生成器单元测试
 */

import {
  AlertGenerator,
  AlertGeneratorConfig,
  AlertLevelClassifier,
  AlertDeduplicator,
  generateAlert,
  generateAlerts,
  getAlertGenerator,
  resetAlertGenerator,
  createAlertGenerator
} from '../src/rules/alert-generator';
import { RuleResult } from '../src/rules/engine';
import {
  AlertLevel,
  Timeline,
  TimelineNode,
  TimelineNodeType
} from '../src/types';

// 辅助函数：创建测试用时间轴节点
function createTestNode(
  type: TimelineNodeType,
  timestamp: Date,
  options?: { operatorName?: string; department?: string }
): TimelineNode {
  return {
    id: `node-${type}-${timestamp.getTime()}`,
    criticalValueId: 'cv-001',
    type,
    name: getNodeName(type),
    timestamp,
    operatorName: options?.operatorName,
    department: options?.department
  };
}

function getNodeName(type: TimelineNodeType): string {
  const names: Record<TimelineNodeType, string> = {
    [TimelineNodeType.ISSUE]: 'LIS发出',
    [TimelineNodeType.RECEIVE]: '护士站接收',
    [TimelineNodeType.VIEW]: '医生查看',
    [TimelineNodeType.CONFIRM]: '医生确认',
    [TimelineNodeType.HANDLE]: '处理',
    [TimelineNodeType.CLOSE]: '关闭'
  };
  return names[type];
}

// 辅助函数：创建测试用时间轴
function createTestTimeline(nodes: TimelineNode[]): Timeline {
  return {
    id: 'timeline-001',
    criticalValueId: 'cv-001',
    patientId: 'P001',
    patientName: '张三',
    testName: '血钾',
    department: '内科',
    ward: '内科一病区',
    bedNo: '01',
    nodes,
    totalDuration: 30 * 60 * 1000,
    hasTimeout: true,
    timeoutNodes: [],
    createdAt: new Date(),
    updatedAt: new Date()
  };
}

// 辅助函数：创建测试用规则结果
function createTestRuleResult(options: {
  triggered?: boolean;
  ruleId?: string;
  ruleName?: string;
  alertLevel?: AlertLevel;
  timeoutDuration?: number;
  expectedDuration?: number;
  fromNode?: TimelineNode;
  toNode?: TimelineNode;
  reason?: string;
}): RuleResult {
  const now = new Date();
  const fromNode = options.fromNode || createTestNode(TimelineNodeType.ISSUE, new Date(now.getTime() - 30 * 60 * 1000));
  const toNode = options.toNode || createTestNode(TimelineNodeType.RECEIVE, now);

  return {
    ruleId: options.ruleId || 'rule-001',
    ruleName: options.ruleName || 'LIS发出后未接收',
    triggered: options.triggered ?? true,
    reason: options.reason,
    alertLevel: options.alertLevel || AlertLevel.WARNING,
    timeoutDuration: options.timeoutDuration ?? 30 * 60 * 1000,
    expectedDuration: options.expectedDuration ?? 20 * 60 * 1000,
    fromNode,
    toNode
  };
}

describe('AlertGenerator', () => {
  describe('constructor', () => {
    it('should create with default config', () => {
      const generator = new AlertGenerator();
      expect(generator).toBeInstanceOf(AlertGenerator);
    });

    it('should create with custom config', () => {
      const config: AlertGeneratorConfig = {
        enableDeduplication: false,
        dedupWindow: 10 * 60 * 1000,
        enableMerge: false
      };
      const generator = new AlertGenerator(config);
      expect(generator).toBeInstanceOf(AlertGenerator);
    });
  });

  describe('generate', () => {
    it('should return null for non-triggered result', () => {
      const generator = new AlertGenerator();
      const result = createTestRuleResult({ triggered: false });
      const timeline = createTestTimeline([]);

      const alert = generator.generate(result, timeline);
      expect(alert).toBeNull();
    });

    it('should generate alert for triggered result', () => {
      const generator = new AlertGenerator({ enableDeduplication: false });
      const result = createTestRuleResult({
        triggered: true,
        timeoutDuration: 35 * 60 * 1000,
        expectedDuration: 30 * 60 * 1000
      });
      const timeline = createTestTimeline([]);

      const alert = generator.generate(result, timeline);
      expect(alert).not.toBeNull();
      expect(alert!.criticalValueId).toBe('cv-001');
      expect(alert!.ruleId).toBe('rule-001');
      expect(alert!.handled).toBe(false);
    });

    it('should generate alert with correct content', () => {
      const generator = new AlertGenerator({ enableDeduplication: false });
      const result = createTestRuleResult({
        triggered: true,
        ruleName: '护士站接收后医生未查看',
        timeoutDuration: 20 * 60 * 1000,
        expectedDuration: 15 * 60 * 1000
      });
      const timeline = createTestTimeline([]);

      const alert = generator.generate(result, timeline);
      expect(alert).not.toBeNull();
      expect(alert!.content).toContain('张三');
      expect(alert!.content).toContain('血钾');
      expect(alert!.content).toContain('内科');
    });

    it('should deduplicate alerts', () => {
      const generator = new AlertGenerator({
        enableDeduplication: true,
        dedupWindow: 5 * 60 * 1000
      });
      const result = createTestRuleResult({ triggered: true });
      const timeline = createTestTimeline([]);

      // 第一次生成
      const alert1 = generator.generate(result, timeline);
      expect(alert1).not.toBeNull();

      // 第二次生成（应该被去重）
      const alert2 = generator.generate(result, timeline);
      expect(alert2).toBeNull();
    });

    it('should not deduplicate when disabled', () => {
      const generator = new AlertGenerator({ enableDeduplication: false });
      const result = createTestRuleResult({ triggered: true });
      const timeline = createTestTimeline([]);

      const alert1 = generator.generate(result, timeline);
      const alert2 = generator.generate(result, timeline);
      expect(alert1).not.toBeNull();
      expect(alert2).not.toBeNull();
      expect(alert1!.id).not.toBe(alert2!.id);
    });
  });

  describe('generateBatch', () => {
    it('should generate multiple alerts', () => {
      const generator = new AlertGenerator({ enableDeduplication: false });
      const results = [
        createTestRuleResult({
          triggered: true,
          ruleId: 'rule-001',
          ruleName: '规则1'
        }),
        createTestRuleResult({
          triggered: true,
          ruleId: 'rule-002',
          ruleName: '规则2'
        })
      ];
      const timeline = createTestTimeline([]);

      const alerts = generator.generateBatch(results, timeline);
      expect(alerts.length).toBe(2);
    });

    it('should filter non-triggered results', () => {
      const generator = new AlertGenerator({ enableDeduplication: false });
      const results = [
        createTestRuleResult({ triggered: true, ruleId: 'rule-001' }),
        createTestRuleResult({ triggered: false, ruleId: 'rule-002' }),
        createTestRuleResult({ triggered: true, ruleId: 'rule-003' })
      ];
      const timeline = createTestTimeline([]);

      const alerts = generator.generateBatch(results, timeline);
      expect(alerts.length).toBe(2);
    });

    it('should merge similar alerts when enabled', () => {
      const generator = new AlertGenerator({
        enableDeduplication: false,
        enableMerge: true
      });
      const results = [
        createTestRuleResult({
          triggered: true,
          ruleId: 'rule-001',
          alertLevel: AlertLevel.WARNING
        }),
        createTestRuleResult({
          triggered: true,
          ruleId: 'rule-001',
          alertLevel: AlertLevel.ERROR
        })
      ];
      const timeline = createTestTimeline([]);

      const alerts = generator.generateBatch(results, timeline);
      // 合并后应该只保留级别最高的
      expect(alerts.length).toBe(1);
      expect(alerts[0].level).toBe(AlertLevel.ERROR);
    });
  });

  describe('generateFromTimelines', () => {
    it('should generate alerts from multiple timelines', () => {
      const generator = new AlertGenerator({ enableDeduplication: false });

      const timeline1 = createTestTimeline([]);
      timeline1.id = 'timeline-001';
      timeline1.criticalValueId = 'cv-001';

      const timeline2 = createTestTimeline([]);
      timeline2.id = 'timeline-002';
      timeline2.criticalValueId = 'cv-002';

      const resultsMap = new Map<string, RuleResult[]>();
      resultsMap.set('timeline-001', [createTestRuleResult({ triggered: true })]);
      resultsMap.set('timeline-002', [createTestRuleResult({ triggered: true })]);

      const alerts = generator.generateFromTimelines(
        resultsMap,
        [timeline1, timeline2]
      );
      expect(alerts.length).toBe(2);
    });

    it('should handle empty results map', () => {
      const generator = new AlertGenerator();
      const timeline = createTestTimeline([]);
      const resultsMap = new Map<string, RuleResult[]>();

      const alerts = generator.generateFromTimelines(resultsMap, [timeline]);
      expect(alerts.length).toBe(0);
    });
  });

  describe('cache management', () => {
    it('should cache generated alerts', () => {
      const generator = new AlertGenerator({ enableDeduplication: false });
      const result = createTestRuleResult({ triggered: true });
      const timeline = createTestTimeline([]);

      const alert = generator.generate(result, timeline);
      expect(alert).not.toBeNull();

      const cached = generator.getCachedAlert(alert!.id);
      expect(cached).toEqual(alert);
    });

    it('should return all cached alerts', () => {
      const generator = new AlertGenerator({ enableDeduplication: false });
      const results = [
        createTestRuleResult({ triggered: true, ruleId: 'rule-001' }),
        createTestRuleResult({ triggered: true, ruleId: 'rule-002' })
      ];
      const timeline = createTestTimeline([]);

      generator.generateBatch(results, timeline);
      const cached = generator.getAllCachedAlerts();
      expect(cached.length).toBe(2);
    });

    it('should clear cache', () => {
      const generator = new AlertGenerator({ enableDeduplication: false });
      const result = createTestRuleResult({ triggered: true });
      const timeline = createTestTimeline([]);

      generator.generate(result, timeline);
      generator.clearCache();

      const cached = generator.getAllCachedAlerts();
      expect(cached.length).toBe(0);
    });

    it('should return stats', () => {
      const generator = new AlertGenerator({ enableDeduplication: false });
      const result = createTestRuleResult({ triggered: true });
      const timeline = createTestTimeline([]);

      generator.generate(result, timeline);
      const stats = generator.getStats();
      expect(stats.cachedAlertCount).toBe(1);
      expect(stats.dedupCacheSize).toBe(1);
    });
  });
});

describe('AlertLevelClassifier', () => {
  describe('classify', () => {
    it('should classify INFO level', () => {
      const classifier = new AlertLevelClassifier();
      const level = classifier.classify(5 * 60 * 1000); // 5分钟
      expect(level).toBe(AlertLevel.INFO);
    });

    it('should classify WARNING level', () => {
      const classifier = new AlertLevelClassifier();
      const level = classifier.classify(25 * 60 * 1000); // 25分钟（>= 20分钟阈值）
      expect(level).toBe(AlertLevel.WARNING);
    });

    it('should classify ERROR level', () => {
      const classifier = new AlertLevelClassifier();
      const level = classifier.classify(35 * 60 * 1000); // 35分钟（>= 30分钟阈值）
      expect(level).toBe(AlertLevel.ERROR);
    });

    it('should classify CRITICAL level', () => {
      const classifier = new AlertLevelClassifier();
      const level = classifier.classify(70 * 60 * 1000); // 70分钟
      expect(level).toBe(AlertLevel.CRITICAL);
    });

    it('should use custom thresholds', () => {
      const classifier = new AlertLevelClassifier({
        info: 5 * 60 * 1000,
        warning: 10 * 60 * 1000,
        error: 20 * 60 * 1000,
        critical: 30 * 60 * 1000
      });
      const level = classifier.classify(25 * 60 * 1000); // 25分钟（>= 20分钟阈值）
      expect(level).toBe(AlertLevel.ERROR);
    });
  });

  describe('getDescription', () => {
    it('should return description for each level', () => {
      const classifier = new AlertLevelClassifier();
      expect(classifier.getDescription(AlertLevel.INFO)).toContain('超时时长');
      expect(classifier.getDescription(AlertLevel.WARNING)).toContain('超时时长');
      expect(classifier.getDescription(AlertLevel.ERROR)).toContain('超时时长');
      expect(classifier.getDescription(AlertLevel.CRITICAL)).toContain('超时时长');
    });
  });
});

describe('AlertDeduplicator', () => {
  describe('isDuplicate', () => {
    it('should return false for first alert', () => {
      const dedup = new AlertDeduplicator();
      const alert = {
        id: 'alert-001',
        criticalValueId: 'cv-001',
        timelineId: 'timeline-001',
        ruleId: 'rule-001',
        ruleName: '规则1',
        level: AlertLevel.WARNING,
        title: '标题',
        content: '内容',
        timeoutDuration: 10 * 60 * 1000,
        expectedDuration: 5 * 60 * 1000,
        fromNode: createTestNode(TimelineNodeType.ISSUE, new Date()),
        createdAt: new Date(),
        handled: false
      };

      expect(dedup.isDuplicate(alert as any)).toBe(false);
    });

    it('should return true for duplicate alert', () => {
      const dedup = new AlertDeduplicator();
      const alert = {
        id: 'alert-001',
        criticalValueId: 'cv-001',
        timelineId: 'timeline-001',
        ruleId: 'rule-001',
        ruleName: '规则1',
        level: AlertLevel.WARNING,
        title: '标题',
        content: '内容',
        timeoutDuration: 10 * 60 * 1000,
        expectedDuration: 5 * 60 * 1000,
        fromNode: createTestNode(TimelineNodeType.ISSUE, new Date()),
        createdAt: new Date(),
        handled: false
      };

      dedup.record(alert as any);
      expect(dedup.isDuplicate(alert as any)).toBe(true);
    });
  });

  describe('clear', () => {
    it('should clear cache', () => {
      const dedup = new AlertDeduplicator();
      const alert = {
        id: 'alert-001',
        criticalValueId: 'cv-001',
        timelineId: 'timeline-001',
        ruleId: 'rule-001',
        ruleName: '规则1',
        level: AlertLevel.WARNING,
        title: '标题',
        content: '内容',
        timeoutDuration: 10 * 60 * 1000,
        expectedDuration: 5 * 60 * 1000,
        fromNode: createTestNode(TimelineNodeType.ISSUE, new Date()),
        createdAt: new Date(),
        handled: false
      };

      dedup.record(alert as any);
      dedup.clear();
      expect(dedup.isDuplicate(alert as any)).toBe(false);
    });
  });
});

describe('convenience functions', () => {
  describe('generateAlert', () => {
    it('should generate alert', () => {
      const result = createTestRuleResult({
        triggered: true,
        timeoutDuration: 35 * 60 * 1000,
        expectedDuration: 30 * 60 * 1000
      });
      const timeline = createTestTimeline([]);

      const alert = generateAlert(result, timeline, { enableDeduplication: false });
      expect(alert).not.toBeNull();
      expect(alert!.criticalValueId).toBe('cv-001');
    });

    it('should return null for non-triggered result', () => {
      const result = createTestRuleResult({ triggered: false });
      const timeline = createTestTimeline([]);

      const alert = generateAlert(result, timeline);
      expect(alert).toBeNull();
    });
  });

  describe('generateAlerts', () => {
    it('should generate multiple alerts', () => {
      const results = [
        createTestRuleResult({ triggered: true, ruleId: 'rule-001' }),
        createTestRuleResult({ triggered: true, ruleId: 'rule-002' })
      ];
      const timeline = createTestTimeline([]);

      const alerts = generateAlerts(results, timeline, { enableDeduplication: false });
      expect(alerts.length).toBe(2);
    });
  });

  describe('getAlertGenerator / resetAlertGenerator', () => {
    it('should return singleton instance', () => {
      const gen1 = getAlertGenerator();
      const gen2 = getAlertGenerator();
      expect(gen1).toBe(gen2);
    });

    it('should reset singleton', () => {
      const gen1 = getAlertGenerator();
      resetAlertGenerator();
      const gen2 = getAlertGenerator();
      expect(gen1).not.toBe(gen2);
    });
  });

  describe('createAlertGenerator', () => {
    it('should create new instance', () => {
      const gen1 = createAlertGenerator();
      const gen2 = createAlertGenerator();
      expect(gen1).not.toBe(gen2);
    });
  });
});

describe('alert level determination', () => {
  it('should upgrade level based on timeout amount', () => {
    const generator = new AlertGenerator({
      enableDeduplication: false,
      levelThresholds: {
        info: 5 * 60 * 1000,
        warning: 10 * 60 * 1000,
        error: 20 * 60 * 1000,
        critical: 30 * 60 * 1000
      }
    });

    // 超时 25 分钟，应该升级到 ERROR
    const result = createTestRuleResult({
      triggered: true,
      alertLevel: AlertLevel.WARNING,
      timeoutDuration: 45 * 60 * 1000,
      expectedDuration: 20 * 60 * 1000
    });
    const timeline = createTestTimeline([]);

    const alert = generator.generate(result, timeline);
    expect(alert).not.toBeNull();
    expect(alert!.level).toBe(AlertLevel.ERROR);
  });

  it('should keep higher base level', () => {
    const generator = new AlertGenerator({
      enableDeduplication: false,
      levelThresholds: {
        info: 5 * 60 * 1000,
        warning: 10 * 60 * 1000,
        error: 20 * 60 * 1000,
        critical: 30 * 60 * 1000
      }
    });

    // 基础级别是 ERROR，超时较少，应该保持 ERROR
    const result = createTestRuleResult({
      triggered: true,
      alertLevel: AlertLevel.ERROR,
      timeoutDuration: 12 * 60 * 1000,
      expectedDuration: 10 * 60 * 1000
    });
    const timeline = createTestTimeline([]);

    const alert = generator.generate(result, timeline);
    expect(alert).not.toBeNull();
    expect(alert!.level).toBe(AlertLevel.ERROR);
  });
});

describe('alert content generation', () => {
  it('should include patient info in content', () => {
    const generator = new AlertGenerator({ enableDeduplication: false });
    const result = createTestRuleResult({ triggered: true });
    const timeline = createTestTimeline([]);
    timeline.patientName = '李四';
    timeline.patientId = 'P002';

    const alert = generator.generate(result, timeline);
    expect(alert!.content).toContain('李四');
    expect(alert!.content).toContain('P002');
  });

  it('should include test name in content', () => {
    const generator = new AlertGenerator({ enableDeduplication: false });
    const result = createTestRuleResult({ triggered: true });
    const timeline = createTestTimeline([]);
    timeline.testName = '血糖';

    const alert = generator.generate(result, timeline);
    expect(alert!.content).toContain('血糖');
  });

  it('should include department and ward in content', () => {
    const generator = new AlertGenerator({ enableDeduplication: false });
    const result = createTestRuleResult({ triggered: true });
    const timeline = createTestTimeline([]);
    timeline.department = '外科';
    timeline.ward = '外科二病区';

    const alert = generator.generate(result, timeline);
    expect(alert!.content).toContain('外科');
    expect(alert!.content).toContain('外科二病区');
  });

  it('should include bed number in content', () => {
    const generator = new AlertGenerator({ enableDeduplication: false });
    const result = createTestRuleResult({ triggered: true });
    const timeline = createTestTimeline([]);
    timeline.bedNo = '05';

    const alert = generator.generate(result, timeline);
    expect(alert!.content).toContain('05');
  });

  it('should include timeout duration in content', () => {
    const generator = new AlertGenerator({ enableDeduplication: false });
    const result = createTestRuleResult({
      triggered: true,
      timeoutDuration: 45 * 60 * 1000,
      expectedDuration: 30 * 60 * 1000
    });
    const timeline = createTestTimeline([]);

    const alert = generator.generate(result, timeline);
    expect(alert!.content).toContain('超时时长');
  });
});

describe('edge cases', () => {
  it('should handle missing toNode', () => {
    const generator = new AlertGenerator({ enableDeduplication: false });
    const now = new Date();
    const fromNode = createTestNode(TimelineNodeType.ISSUE, new Date(now.getTime() - 30 * 60 * 1000));
    const result = createTestRuleResult({
      triggered: true,
      fromNode,
      toNode: undefined
    });
    // 删除 toNode
    delete (result as any).toNode;
    const timeline = createTestTimeline([]);

    const alert = generator.generate(result, timeline);
    expect(alert).not.toBeNull();
    expect(alert!.toNode).toBeUndefined();
  });

  it('should handle zero timeout', () => {
    const generator = new AlertGenerator({ enableDeduplication: false });
    const result = createTestRuleResult({
      triggered: true,
      timeoutDuration: 10 * 60 * 1000,
      expectedDuration: 10 * 60 * 1000
    });
    const timeline = createTestTimeline([]);

    const alert = generator.generate(result, timeline);
    expect(alert).not.toBeNull();
    expect(alert!.timeoutDuration).toBe(10 * 60 * 1000);
    expect(alert!.expectedDuration).toBe(10 * 60 * 1000);
  });

  it('should handle empty results array', () => {
    const generator = new AlertGenerator();
    const timeline = createTestTimeline([]);

    const alerts = generator.generateBatch([], timeline);
    expect(alerts.length).toBe(0);
  });

  it('should handle timeline without ward', () => {
    const generator = new AlertGenerator({ enableDeduplication: false });
    const result = createTestRuleResult({ triggered: true });
    const timeline = createTestTimeline([]);
    timeline.ward = undefined;

    const alert = generator.generate(result, timeline);
    expect(alert).not.toBeNull();
  });

  it('should handle timeline without bed number', () => {
    const generator = new AlertGenerator({ enableDeduplication: false });
    const result = createTestRuleResult({ triggered: true });
    const timeline = createTestTimeline([]);
    timeline.bedNo = undefined;

    const alert = generator.generate(result, timeline);
    expect(alert).not.toBeNull();
  });
});
