/**
 * 时间轴构建集成测试
 * 测试时间轴构建器、分析器的完整流程
 */

import {
  buildTimeline,
  buildTimelines,
  createTimelineBuilder
} from '../../src/timeline/builder';
import {
  TimelineAnalyzer
} from '../../src/timeline/analyzer';
import { CriticalValue, CriticalValueStatus, TimelineNodeType } from '../../src/types';

describe('Timeline Builder Integration Tests', () => {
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

  describe('Timeline Building Integration', () => {
    it('should build complete timeline from critical value', () => {
      const cv = createTestCriticalValue();
      const timeline = buildTimeline(cv);

      expect(timeline).toBeDefined();
      expect(timeline.criticalValueId).toBe('CV001');
      expect(timeline.patientId).toBe('P001');
      expect(timeline.patientName).toBe('张三');
      expect(timeline.nodes.length).toBe(4); // ISSUE, RECEIVE, VIEW, CONFIRM
    });

    it('should build timeline with all nodes', () => {
      const cv = createTestCriticalValue({
        status: CriticalValueStatus.CLOSED,
        handledAt: new Date('2026-04-25T10:35:00'),
        handledBy: 'D001',
        handledByName: '医生李',
        closedAt: new Date('2026-04-25T10:45:00')
      });
      const timeline = buildTimeline(cv);

      expect(timeline.nodes.length).toBe(6); // All 6 nodes
      expect(timeline.nodes[0].type).toBe(TimelineNodeType.ISSUE);
      expect(timeline.nodes[5].type).toBe(TimelineNodeType.CLOSE);
    });

    it('should calculate node durations correctly', () => {
      const cv = createTestCriticalValue();
      const timeline = buildTimeline(cv);

      // 第一个节点耗时为 0
      expect(timeline.nodes[0].duration).toBe(0);

      // 第二个节点耗时应该是 5 分钟
      expect(timeline.nodes[1].duration).toBe(5 * 60 * 1000);

      // 第三个节点耗时应该是 10 分钟
      expect(timeline.nodes[2].duration).toBe(10 * 60 * 1000);
    });

    it('should calculate total duration correctly', () => {
      const cv = createTestCriticalValue();
      const timeline = buildTimeline(cv);

      // 从 10:00 到 10:25 = 25 分钟
      expect(timeline.totalDuration).toBe(25 * 60 * 1000);
    });

    it('should detect timeout correctly', () => {
      // 创建一个超时的危急值（发出后 40 分钟才接收）
      const cv = createTestCriticalValue({
        receivedAt: new Date('2026-04-25T10:45:00') // 45分钟后接收
      });
      const timeline = buildTimeline(cv);

      expect(timeline.hasTimeout).toBe(true);
      expect(timeline.timeoutNodes.length).toBeGreaterThan(0);
    });

    it('should build multiple timelines from array', () => {
      const cvs = [
        createTestCriticalValue({ id: 'CV001' }),
        createTestCriticalValue({ id: 'CV002', patientId: 'P002', patientName: '李四' }),
        createTestCriticalValue({ id: 'CV003', patientId: 'P003', patientName: '王五' })
      ];
      const timelines = buildTimelines(cvs);

      expect(timelines.length).toBe(3);
      expect(timelines.map(t => t.patientName)).toContain('张三');
      expect(timelines.map(t => t.patientName)).toContain('李四');
      expect(timelines.map(t => t.patientName)).toContain('王五');
    });
  });

  describe('Timeline Analyzer Integration', () => {
    let analyzer: TimelineAnalyzer;

    beforeEach(() => {
      analyzer = new TimelineAnalyzer();
    });

    it('should calculate statistics', () => {
      const timelines = [
        buildTimeline(createTestCriticalValue({ id: 'CV001' })),
        buildTimeline(createTestCriticalValue({ id: 'CV002' }))
      ];

      const stats = analyzer.analyze(timelines);

      expect(stats.totalCriticalValues).toBe(2);
      expect(stats.avgDuration).toBeGreaterThan(0);
    });

    it('should calculate node duration statistics', () => {
      const timelines = [
        buildTimeline(createTestCriticalValue({ id: 'CV001' })),
        buildTimeline(createTestCriticalValue({ id: 'CV002' }))
      ];

      const stats = analyzer.calculateNodeDurationStats(timelines);

      expect(stats.length).toBeGreaterThan(0);

      // 检查第一个环节统计
      const firstStat = stats[0];
      expect(firstStat).toBeDefined();
      expect(firstStat.avgDuration).toBeGreaterThan(0);
      expect(firstStat.count).toBe(2);
    });

    it('should identify bottlenecks', () => {
      // 创建一个有明显瓶颈的时间轴
      const timelines = [
        buildTimeline(createTestCriticalValue({
          id: 'CV001',
          receivedAt: new Date('2026-04-25T10:50:00') // 50分钟后接收，超时
        }))
      ];

      const bottlenecks = analyzer.identifyBottlenecks(timelines);

      expect(bottlenecks.length).toBeGreaterThan(0);
    });

    it('should analyze trends', () => {
      // 创建多天的时间轴数据
      const timelines = [
        buildTimeline(createTestCriticalValue({
          id: 'CV001',
          issuedAt: new Date('2026-04-23T10:00:00'),
          receivedAt: new Date('2026-04-23T10:10:00'),
          viewedAt: new Date('2026-04-23T10:20:00'),
          confirmedAt: new Date('2026-04-23T10:30:00')
        })),
        buildTimeline(createTestCriticalValue({
          id: 'CV002',
          issuedAt: new Date('2026-04-24T10:00:00'),
          receivedAt: new Date('2026-04-24T10:10:00'),
          viewedAt: new Date('2026-04-24T10:20:00'),
          confirmedAt: new Date('2026-04-24T10:30:00')
        })),
        buildTimeline(createTestCriticalValue({ id: 'CV003' }))
      ];

      const trend = analyzer.analyzeTrends(timelines);

      expect(trend.dataPoints.length).toBeGreaterThan(0);
      expect(['increasing', 'decreasing', 'stable']).toContain(trend.trend);
    });

    it('should calculate department statistics', () => {
      const timelines = [
        buildTimeline(createTestCriticalValue({ id: 'CV001', departmentName: '内科' })),
        buildTimeline(createTestCriticalValue({ id: 'CV002', departmentName: '内科' })),
        buildTimeline(createTestCriticalValue({ id: 'CV003', departmentName: '外科' }))
      ];

      const stats = analyzer.analyze(timelines);

      expect(stats.departmentStats.length).toBe(2);
      expect(stats.departmentStats.find(d => d.departmentName === '内科')?.count).toBe(2);
      expect(stats.departmentStats.find(d => d.departmentName === '外科')?.count).toBe(1);
    });
  });

  describe('End-to-End Flow', () => {
    it('should process critical values from parsing to analysis', () => {
      // 1. 创建测试数据
      const cvs = [
        createTestCriticalValue({ id: 'CV001' }),
        createTestCriticalValue({
          id: 'CV002',
          status: CriticalValueStatus.HANDLED,
          handledAt: new Date('2026-04-25T10:35:00'),
          handledBy: 'D001',
          handledByName: '医生李'
        }),
        createTestCriticalValue({
          id: 'CV003',
          departmentName: '外科',
          wardName: '外科一病区',
          receivedAt: new Date('2026-04-25T10:45:00') // 超时
        })
      ];

      // 2. 构建时间轴
      const builder = createTimelineBuilder();
      const timelines = cvs.map(cv => builder.buildFromCriticalValue(cv));

      expect(timelines.length).toBe(3);

      // 3. 分析时间轴
      const analyzer = new TimelineAnalyzer();
      const stats = analyzer.analyze(timelines);

      expect(stats.avgDuration).toBeGreaterThan(0);
      expect(stats.departmentStats.length).toBe(2);

      // 4. 检测超时
      const timeoutTimelines = timelines.filter(t => t.hasTimeout);
      expect(timeoutTimelines.length).toBeGreaterThan(0);
    });
  });
});
