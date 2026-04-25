/**
 * 规则引擎集成测试
 * 测试规则引擎、超时检测、预警生成的完整流程
 */

import {
  getRuleEngine,
  resetRuleEngine,
  createRuleEngine,
  createDefaultTimeoutRules,
  timeoutRuleToRule,
  resultToAlert
} from '../../src/rules/engine';
import {
  createTimeoutRules,
  detectTimeouts,
  detectTimeoutsBatch,
  getTimeoutStatistics
} from '../../src/rules/timeout-rules';
import {
  getAlertGenerator,
  resetAlertGenerator,
  generateAlert
} from '../../src/rules/alert-generator';
import {
  CriticalValue,
  CriticalValueStatus,
  TimelineNodeType,
  AlertLevel,
  TimeoutRule
} from '../../src/types';
import { buildTimeline } from '../../src/timeline/builder';

describe('Rule Engine Integration Tests', () => {
  // 创建测试数据
  const createTestCriticalValue = (overrides: Partial<CriticalValue> = {}): CriticalValue => ({
    id: 'CV001',
    patientId: 'P001',
    patientName: '张三',
    testCode: 'K',
    testName: '血钾',
    resultValue: '6.5',
    unit: 'mmol/L',
    criticalType: 'high',
    specimenId: 'S001',
    departmentCode: 'D001',
    departmentName: '内科',
    wardCode: 'W001',
    wardName: '内科一病区',
    bedNo: '01',
    status: CriticalValueStatus.CONFIRMED,
    issuedAt: new Date('2026-04-25T10:00:00'),
    receivedAt: new Date('2026-04-25T10:05:00'),
    receivedBy: 'N001',
    receivedByName: '护士王',
    viewedAt: new Date('2026-04-25T10:15:00'),
    viewedBy: 'D001',
    viewedByName: '医生李',
    confirmedAt: new Date('2026-04-25T10:25:00'),
    confirmedBy: 'D001',
    confirmedByName: '医生李',
    ...overrides
  });

  describe('Rule Engine Integration', () => {
    beforeEach(() => {
      resetRuleEngine();
    });

    it('should create and register rules', () => {
      const engine = createRuleEngine();
      const rules = createDefaultTimeoutRules();

      const count = engine.registerAll(rules.map(r => timeoutRuleToRule(r)));

      expect(count).toBe(3);
      expect(engine.getAllRules().length).toBe(3);
    });

    it('should execute rules on timeline', () => {
      const engine = createRuleEngine();
      const rules = createDefaultTimeoutRules();
      engine.registerAll(rules.map(r => timeoutRuleToRule(r)));

      // 创建一个正常的时间轴
      const cv = createTestCriticalValue();
      const timeline = buildTimeline(cv);

      const results = engine.execute({
        timeline,
        nodes: timeline.nodes
      });

      expect(results.length).toBe(3);
      // 正常流程不应该触发超时
      expect(results.filter(r => r.triggered).length).toBe(0);
    });

    it('should detect timeout on delayed timeline', () => {
      const engine = createRuleEngine();
      const rules = createDefaultTimeoutRules();
      engine.registerAll(rules.map(r => timeoutRuleToRule(r)));

      // 创建一个超时的时间轴（发出后 40 分钟才接收）
      const cv = createTestCriticalValue({
        receivedAt: new Date('2026-04-25T10:45:00') // 45分钟后接收
      });
      const timeline = buildTimeline(cv);

      const results = engine.executeAndFilter({
        timeline,
        nodes: timeline.nodes
      });

      expect(results.length).toBeGreaterThan(0);
      expect(results[0].triggered).toBe(true);
      expect(results[0].timeoutDuration).toBeGreaterThan(30 * 60 * 1000);
    });

    it('should handle department-specific rules', () => {
      const engine = createRuleEngine();

      // 创建 ICU 专用规则
      const icuRule: TimeoutRule = {
        id: 'icu-timeout-001',
        name: 'ICU 发出后 10 分钟未接收',
        fromNodeType: TimelineNodeType.ISSUE,
        toNodeType: TimelineNodeType.RECEIVE,
        threshold: 10 * 60 * 1000,
        alertLevel: AlertLevel.ERROR,
        enabled: true,
        priority: 1,
        departments: ['ICU'],
        createdAt: new Date(),
        updatedAt: new Date()
      };

      engine.register(timeoutRuleToRule(icuRule));

      // ICU 时间轴
      const icuCv = createTestCriticalValue({
        departmentName: 'ICU',
        receivedAt: new Date('2026-04-25T10:20:00') // 20分钟后接收
      });
      const icuTimeline = buildTimeline(icuCv);

      // 普通科室时间轴
      const normalCv = createTestCriticalValue({
        departmentName: '内科',
        receivedAt: new Date('2026-04-25T10:20:00')
      });
      const normalTimeline = buildTimeline(normalCv);

      const icuResults = engine.executeAndFilter({
        timeline: icuTimeline,
        nodes: icuTimeline.nodes
      });

      const normalResults = engine.executeAndFilter({
        timeline: normalTimeline,
        nodes: normalTimeline.nodes
      });

      // ICU 应该触发规则
      expect(icuResults.length).toBeGreaterThan(0);
      // 普通科室不应该触发 ICU 规则
      expect(normalResults.length).toBe(0);
    });

    it('should manage rule priorities', () => {
      const engine = createRuleEngine();
      const rules = createDefaultTimeoutRules();
      engine.registerAll(rules.map(r => timeoutRuleToRule(r)));

      // 获取启用的规则（应该按优先级排序）
      const enabledRules = engine.getEnabledRules();

      expect(enabledRules.length).toBe(3);
      expect(enabledRules[0].priority).toBeLessThanOrEqual(enabledRules[1].priority);
    });

    it('should enable and disable rules', () => {
      const engine = createRuleEngine();
      const rules = createDefaultTimeoutRules();
      engine.registerAll(rules.map(r => timeoutRuleToRule(r)));

      const ruleId = rules[0].id;
      engine.disableRule(ruleId);

      expect(engine.getRule(ruleId)?.enabled).toBe(false);

      engine.enableRule(ruleId);

      expect(engine.getRule(ruleId)?.enabled).toBe(true);
    });
  });

  describe('Timeout Detection Integration', () => {
    it('should detect timeouts using timeout-rules module', () => {
      const cv = createTestCriticalValue({
        receivedAt: new Date('2026-04-25T10:45:00') // 45分钟后接收
      });
      const timeline = buildTimeline(cv);
      const rules = createTimeoutRules();

      const results = detectTimeouts(timeline, rules);

      expect(results.length).toBeGreaterThan(0);
      expect(results[0].triggered).toBe(true);
    });

    it('should detect timeouts in batch', () => {
      const rules = createTimeoutRules();
      const timelines = [
        buildTimeline(createTestCriticalValue({ id: 'CV001' })),
        buildTimeline(createTestCriticalValue({
          id: 'CV002',
          receivedAt: new Date('2026-04-25T10:45:00')
        })),
        buildTimeline(createTestCriticalValue({
          id: 'CV003',
          viewedAt: new Date('2026-04-25T10:40:00') // 接收后 35 分钟才查看
        }))
      ];

      const results = detectTimeoutsBatch(timelines, rules);

      // 至少有 1 个时间轴有超时
      expect(results.size).toBeGreaterThanOrEqual(1);
    });

    it('should get timeout statistics', () => {
      const rules = createTimeoutRules();
      const timelines = [
        buildTimeline(createTestCriticalValue({ id: 'CV001' })),
        buildTimeline(createTestCriticalValue({
          id: 'CV002',
          receivedAt: new Date('2026-04-25T10:45:00')
        })),
        buildTimeline(createTestCriticalValue({
          id: 'CV003',
          receivedAt: new Date('2026-04-25T10:50:00')
        }))
      ];

      // 获取所有超时结果
      const allResults: ReturnType<typeof detectTimeouts> = [];
      for (const timeline of timelines) {
        allResults.push(...detectTimeouts(timeline, rules));
      }

      const stats = getTimeoutStatistics(allResults);

      // 3 timelines * 4 rules (some rules may not apply to all timelines)
      expect(stats.total).toBeGreaterThanOrEqual(9);
      expect(stats.timeoutCount).toBeGreaterThan(0);
    });

    it('should create custom timeout rules', () => {
      const customRules = createTimeoutRules({
        issueToReceiveThreshold: 15 * 60 * 1000, // 15分钟
        receiveToViewThreshold: 10 * 60 * 1000  // 10分钟
      });

      expect(customRules.length).toBe(5);
      expect(customRules[0].threshold).toBe(15 * 60 * 1000);
      expect(customRules[1].threshold).toBe(10 * 60 * 1000);
    });
  });

  describe('Alert Generation Integration', () => {
    beforeEach(() => {
      resetAlertGenerator();
    });

    it('should generate alert from timeline', () => {
      const cv = createTestCriticalValue({
        receivedAt: new Date('2026-04-25T10:45:00')
      });
      const timeline = buildTimeline(cv);
      const rules = createTimeoutRules();
      const results = detectTimeouts(timeline, rules);
      const triggeredResults = results.filter(r => r.triggered);

      expect(triggeredResults.length).toBeGreaterThan(0);

      const alert = generateAlert(triggeredResults[0], timeline);

      expect(alert).toBeDefined();
      expect(alert!.level).toBeDefined();
      expect(alert!.title).toBeDefined();
      expect(alert!.content).toBeDefined();
    });

    it('should generate alerts for multiple timelines', () => {
      const timelines = [
        buildTimeline(createTestCriticalValue({
          id: 'CV001',
          receivedAt: new Date('2026-04-25T10:45:00')
        })),
        buildTimeline(createTestCriticalValue({
          id: 'CV002',
          viewedAt: new Date('2026-04-25T10:40:00')
        }))
      ];
      const rules = createTimeoutRules();

      const allAlerts: ReturnType<typeof generateAlert>[] = [];
      for (const timeline of timelines) {
        const results = detectTimeouts(timeline, rules);
        const triggeredResults = results.filter(r => r.triggered);
        for (const result of triggeredResults) {
          const alert = generateAlert(result, timeline);
          if (alert) allAlerts.push(alert);
        }
      }

      expect(allAlerts.length).toBeGreaterThan(0);
    });

    it('should classify alert levels correctly', () => {
      const generator = getAlertGenerator();
      const rules = createTimeoutRules();

      // 严重超时（超过 60 分钟）
      const severeCv = createTestCriticalValue({
        receivedAt: new Date('2026-04-25T11:30:00') // 90分钟后接收
      });
      const severeTimeline = buildTimeline(severeCv);
      const severeResults = detectTimeouts(severeTimeline, rules);
      const severeTriggered = severeResults.filter(r => r.triggered);

      expect(severeTriggered.length).toBeGreaterThan(0);
      const severeAlert = generator.generate(severeTriggered[0], severeTimeline);
      expect(severeAlert).not.toBeNull();
      expect(severeAlert?.level).toBe(AlertLevel.CRITICAL);
    });

    it('should include patient info in alert', () => {
      const cv = createTestCriticalValue({
        patientName: '测试患者',
        testName: '血钾',
        resultValue: '6.5',
        receivedAt: new Date('2026-04-25T10:45:00')
      });
      const timeline = buildTimeline(cv);
      const rules = createTimeoutRules();
      const results = detectTimeouts(timeline, rules);
      const triggeredResults = results.filter(r => r.triggered);

      const alert = generateAlert(triggeredResults[0], timeline);

      expect(alert!.content).toContain('测试患者');
    });
  });

  describe('End-to-End Rule Flow', () => {
    it('should process critical value through full rule pipeline', () => {
      // 1. 创建测试数据
      const cv = createTestCriticalValue({
        receivedAt: new Date('2026-04-25T10:45:00') // 超时
      });

      // 2. 构建时间轴
      const timeline = buildTimeline(cv);

      // 3. 初始化规则引擎
      resetRuleEngine();
      const engine = getRuleEngine();
      const rules = createDefaultTimeoutRules();
      engine.registerAll(rules.map(r => timeoutRuleToRule(r)));

      // 4. 执行规则
      const results = engine.executeAndFilter({
        timeline,
        nodes: timeline.nodes
      });

      // 5. 生成预警
      const alerts = results.map(r => resultToAlert(r, timeline));

      expect(results.length).toBeGreaterThan(0);
      expect(alerts.length).toBe(results.length);
      expect(alerts[0].criticalValueId).toBe('CV001');
    });
  });
});
