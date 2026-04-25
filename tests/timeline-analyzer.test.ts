/**
 * 时间轴分析器单元测试
 */

import {
  TimelineAnalyzer,
  analyzeTimelines,
  identifyBottlenecks,
  analyzeTrends
} from '../src/timeline/analyzer';
import {
  Timeline,
  TimelineNode,
  TimelineNodeType
} from '../src/types';

// 辅助函数：创建测试时间轴
function createTestTimeline(
  id: string,
  department: string,
  durations: number[], // 各环节耗时（毫秒）
  hasTimeout: boolean = false
): Timeline {
  const now = new Date();
  const nodes: TimelineNode[] = [];
  let currentTime = now.getTime();

  const nodeTypes = [
    TimelineNodeType.ISSUE,
    TimelineNodeType.RECEIVE,
    TimelineNodeType.VIEW,
    TimelineNodeType.CONFIRM,
    TimelineNodeType.HANDLE,
    TimelineNodeType.CLOSE
  ];

  for (let i = 0; i < nodeTypes.length; i++) {
    const duration = i === 0 ? 0 : (durations[i - 1] || 0);
    currentTime += duration;

    nodes.push({
      id: `node-${id}-${i}`,
      criticalValueId: id,
      type: nodeTypes[i],
      name: `节点${i}`,
      timestamp: new Date(currentTime),
      duration,
      isTimeout: hasTimeout && i === 2 // 第三个节点（医生查看）标记为超时
    });
  }

  const totalDuration = durations.reduce((sum, d) => sum + d, 0);

  return {
    id: `timeline-${id}`,
    criticalValueId: id,
    patientId: `patient-${id}`,
    patientName: `患者${id}`,
    testName: '钾',
    department,
    nodes,
    totalDuration,
    hasTimeout,
    timeoutNodes: hasTimeout ? [nodes[2]] : [],
    createdAt: now,
    updatedAt: now
  };
}

// 辅助函数：创建简单时间轴（只有部分节点）
function createPartialTimeline(
  id: string,
  nodeTypes: TimelineNodeType[],
  durations: number[]
): Timeline {
  const now = new Date();
  const nodes: TimelineNode[] = [];
  let currentTime = now.getTime();

  for (let i = 0; i < nodeTypes.length; i++) {
    const duration = i === 0 ? 0 : durations[i - 1];
    currentTime += duration;

    nodes.push({
      id: `node-${id}-${i}`,
      criticalValueId: id,
      type: nodeTypes[i],
      name: `节点${i}`,
      timestamp: new Date(currentTime),
      duration
    });
  }

  const totalDuration = durations.reduce((sum, d) => sum + d, 0);

  return {
    id: `timeline-${id}`,
    criticalValueId: id,
    patientId: `patient-${id}`,
    patientName: `患者${id}`,
    testName: '钠',
    department: '内科',
    nodes,
    totalDuration,
    hasTimeout: false,
    timeoutNodes: [],
    createdAt: now,
    updatedAt: now
  };
}

describe('TimelineAnalyzer', () => {
  describe('analyze', () => {
    it('应该正确分析空时间轴列表', () => {
      const analyzer = new TimelineAnalyzer();
      const result = analyzer.analyze([]);

      expect(result.totalCriticalValues).toBe(0);
      expect(result.avgDuration).toBe(0);
      expect(result.timeoutCount).toBe(0);
      expect(result.timeoutRate).toBe(0);
      expect(result.departmentStats.length).toBe(0);
    });

    it('应该正确分析单个时间轴', () => {
      const analyzer = new TimelineAnalyzer();
      const timeline = createTestTimeline('1', '内科', [10 * 60 * 1000, 5 * 60 * 1000, 3 * 60 * 1000, 2 * 60 * 1000, 1 * 60 * 1000]);
      const result = analyzer.analyze([timeline]);

      expect(result.totalCriticalValues).toBe(1);
      expect(result.avgDuration).toBe(21 * 60 * 1000);
      expect(result.timeoutCount).toBe(0);
      expect(result.timeoutRate).toBe(0);
      expect(result.departmentStats.length).toBe(1);
      expect(result.departmentStats[0].departmentName).toBe('内科');
    });

    it('应该正确分析多个时间轴', () => {
      const analyzer = new TimelineAnalyzer();
      const timelines = [
        createTestTimeline('1', '内科', [20 * 60 * 1000, 10 * 60 * 1000, 5 * 60 * 1000, 3 * 60 * 1000, 2 * 60 * 1000]),
        createTestTimeline('2', '外科', [15 * 60 * 1000, 8 * 60 * 1000, 4 * 60 * 1000, 2 * 60 * 1000, 1 * 60 * 1000]),
        createTestTimeline('3', '内科', [25 * 60 * 1000, 12 * 60 * 1000, 6 * 60 * 1000, 4 * 60 * 1000, 3 * 60 * 1000])
      ];
      const result = analyzer.analyze(timelines);

      expect(result.totalCriticalValues).toBe(3);
      expect(result.departmentStats.length).toBe(2);
      // 内科有2个，外科有1个，按数量降序排序
      expect(result.departmentStats[0].departmentName).toBe('内科');
      expect(result.departmentStats[0].count).toBe(2);
      expect(result.departmentStats[1].departmentName).toBe('外科');
      expect(result.departmentStats[1].count).toBe(1);
    });

    it('应该正确统计超时', () => {
      const analyzer = new TimelineAnalyzer();
      const timelines = [
        createTestTimeline('1', '内科', [10 * 60 * 1000, 5 * 60 * 1000, 3 * 60 * 1000, 2 * 60 * 1000, 1 * 60 * 1000], true),
        createTestTimeline('2', '内科', [10 * 60 * 1000, 5 * 60 * 1000, 3 * 60 * 1000, 2 * 60 * 1000, 1 * 60 * 1000], false),
        createTestTimeline('3', '内科', [10 * 60 * 1000, 5 * 60 * 1000, 3 * 60 * 1000, 2 * 60 * 1000, 1 * 60 * 1000], true)
      ];
      const result = analyzer.analyze(timelines);

      expect(result.timeoutCount).toBe(2);
      expect(result.timeoutRate).toBe(2 / 3);
    });

    it('应该正确计算平均流转时间', () => {
      const analyzer = new TimelineAnalyzer();
      const timelines = [
        createTestTimeline('1', '内科', [10 * 60 * 1000, 5 * 60 * 1000, 3 * 60 * 1000, 2 * 60 * 1000, 1 * 60 * 1000]), // 21分钟
        createTestTimeline('2', '内科', [20 * 60 * 1000, 10 * 60 * 1000, 5 * 60 * 1000, 3 * 60 * 1000, 2 * 60 * 1000]) // 40分钟
      ];
      const result = analyzer.analyze(timelines);

      // 平均 = (21 + 40) / 2 = 30.5 分钟
      expect(result.avgDuration).toBe(30.5 * 60 * 1000);
    });
  });

  describe('calculateNodeDurationStats', () => {
    it('应该正确计算各环节耗时统计', () => {
      const analyzer = new TimelineAnalyzer();
      const timelines = [
        createTestTimeline('1', '内科', [10 * 60 * 1000, 5 * 60 * 1000, 3 * 60 * 1000, 2 * 60 * 1000, 1 * 60 * 1000]),
        createTestTimeline('2', '内科', [20 * 60 * 1000, 10 * 60 * 1000, 6 * 60 * 1000, 4 * 60 * 1000, 2 * 60 * 1000])
      ];
      const stats = analyzer.calculateNodeDurationStats(timelines);

      expect(stats.length).toBe(5); // 5个环节

      // 第一个环节：LIS发出→护士站接收
      const firstStage = stats.find(s => s.nodeType === TimelineNodeType.RECEIVE);
      expect(firstStage).toBeDefined();
      expect(firstStage!.avgDuration).toBe(15 * 60 * 1000); // (10 + 20) / 2
      expect(firstStage!.minDuration).toBe(10 * 60 * 1000);
      expect(firstStage!.maxDuration).toBe(20 * 60 * 1000);
      expect(firstStage!.count).toBe(2);
    });

    it('应该正确计算中位数', () => {
      const analyzer = new TimelineAnalyzer();
      const timelines = [
        createTestTimeline('1', '内科', [10 * 60 * 1000, 5 * 60 * 1000, 3 * 60 * 1000, 2 * 60 * 1000, 1 * 60 * 1000]),
        createTestTimeline('2', '内科', [20 * 60 * 1000, 10 * 60 * 1000, 6 * 60 * 1000, 4 * 60 * 1000, 2 * 60 * 1000]),
        createTestTimeline('3', '内科', [15 * 60 * 1000, 8 * 60 * 1000, 4 * 60 * 1000, 3 * 60 * 1000, 1.5 * 60 * 1000])
      ];
      const stats = analyzer.calculateNodeDurationStats(timelines);

      const firstStage = stats.find(s => s.nodeType === TimelineNodeType.RECEIVE);
      // 三个值：10, 20, 15，中位数是15
      expect(firstStage!.medianDuration).toBe(15 * 60 * 1000);
    });

    it('应该正确统计超时数量', () => {
      const analyzer = new TimelineAnalyzer();
      const timelines = [
        createTestTimeline('1', '内科', [10 * 60 * 1000, 5 * 60 * 1000, 3 * 60 * 1000, 2 * 60 * 1000, 1 * 60 * 1000], true),
        createTestTimeline('2', '内科', [10 * 60 * 1000, 5 * 60 * 1000, 3 * 60 * 1000, 2 * 60 * 1000, 1 * 60 * 1000], false)
      ];
      const stats = analyzer.calculateNodeDurationStats(timelines);

      // 医生查看环节有1个超时
      const viewStage = stats.find(s => s.nodeType === TimelineNodeType.VIEW);
      expect(viewStage!.timeoutCount).toBe(1);
      expect(viewStage!.timeoutRate).toBe(0.5);
    });

    it('应该跳过缺失节点的环节', () => {
      const analyzer = new TimelineAnalyzer();
      const timelines = [
        createPartialTimeline('1', [TimelineNodeType.ISSUE, TimelineNodeType.RECEIVE], [10 * 60 * 1000])
      ];
      const stats = analyzer.calculateNodeDurationStats(timelines);

      // 只有第一个环节有数据
      expect(stats.length).toBe(1);
      expect(stats[0].nodeType).toBe(TimelineNodeType.RECEIVE);
    });
  });

  describe('identifyBottlenecks', () => {
    it('应该正确识别瓶颈', () => {
      const analyzer = new TimelineAnalyzer({ bottleneckThreshold: 0.3 });
      // 第一个环节占50%时间，是瓶颈
      const timelines = [
        createTestTimeline('1', '内科', [30 * 60 * 1000, 10 * 60 * 1000, 5 * 60 * 1000, 3 * 60 * 1000, 2 * 60 * 1000]) // 50分钟，第一个环节30分钟占60%
      ];
      const bottlenecks = analyzer.identifyBottlenecks(timelines);

      expect(bottlenecks.length).toBe(5);
      // 第一个环节应该是瓶颈
      const firstBottleneck = bottlenecks.find(b => b.fromNodeType === TimelineNodeType.ISSUE);
      expect(firstBottleneck!.isBottleneck).toBe(true);
      expect(firstBottleneck!.percentage).toBeGreaterThan(0.3);
    });

    it('应该按占比降序排序', () => {
      const analyzer = new TimelineAnalyzer({ bottleneckThreshold: 0.2 });
      const timelines = [
        createTestTimeline('1', '内科', [20 * 60 * 1000, 15 * 60 * 1000, 5 * 60 * 1000, 3 * 60 * 1000, 2 * 60 * 1000])
      ];
      const bottlenecks = analyzer.identifyBottlenecks(timelines);

      for (let i = 0; i < bottlenecks.length - 1; i++) {
        expect(bottlenecks[i].percentage).toBeGreaterThanOrEqual(bottlenecks[i + 1].percentage);
      }
    });

    it('应该提供瓶颈原因', () => {
      const analyzer = new TimelineAnalyzer({ bottleneckThreshold: 0.3 });
      const timelines = [
        createTestTimeline('1', '内科', [30 * 60 * 1000, 10 * 60 * 1000, 5 * 60 * 1000, 3 * 60 * 1000, 2 * 60 * 1000], true)
      ];
      const bottlenecks = analyzer.identifyBottlenecks(timelines);

      const bottleneck = bottlenecks.find(b => b.isBottleneck);
      expect(bottleneck!.reason).toBeDefined();
      expect(bottleneck!.reason!.length).toBeGreaterThan(0);
    });

    it('空时间轴应返回空列表', () => {
      const analyzer = new TimelineAnalyzer();
      const bottlenecks = analyzer.identifyBottlenecks([]);

      expect(bottlenecks.length).toBe(0);
    });
  });

  describe('analyzeTrends', () => {
    it('应该正确按天分组', () => {
      const analyzer = new TimelineAnalyzer({ trendGranularity: 'day' });
      const now = new Date();
      const timelines: Timeline[] = [];

      // 创建不同天的时间轴
      for (let i = 0; i < 3; i++) {
        const date = new Date(now.getTime() + i * 24 * 60 * 60 * 1000);
        const timeline = createTestTimeline(`day-${i}`, '内科', [10 * 60 * 1000, 5 * 60 * 1000, 3 * 60 * 1000, 2 * 60 * 1000, 1 * 60 * 1000]);
        // 调整时间戳
        timeline.nodes.forEach((node, idx) => {
          node.timestamp = new Date(date.getTime() + idx * 10 * 60 * 1000);
        });
        timelines.push(timeline);
      }

      const result = analyzer.analyzeTrends(timelines);

      expect(result.granularity).toBe('day');
      expect(result.dataPoints.length).toBe(3);
    });

    it('应该正确识别增长趋势', () => {
      const analyzer = new TimelineAnalyzer({ trendGranularity: 'day' });
      const now = new Date();
      const timelines: Timeline[] = [];

      // 创建逐渐增长的时间轴
      for (let i = 0; i < 5; i++) {
        const date = new Date(now.getTime() + i * 24 * 60 * 60 * 1000);
        const duration = (10 + i * 10) * 60 * 1000; // 从10分钟增长到50分钟
        const timeline = createTestTimeline(`trend-${i}`, '内科', [duration, duration / 2, duration / 4, duration / 8, duration / 16]);
        timeline.nodes.forEach((node, idx) => {
          node.timestamp = new Date(date.getTime() + idx * 10 * 60 * 1000);
        });
        timelines.push(timeline);
      }

      const result = analyzer.analyzeTrends(timelines);

      expect(result.trend).toBe('increasing');
      expect(result.changeRate).toBeGreaterThan(0);
    });

    it('应该正确识别下降趋势', () => {
      const analyzer = new TimelineAnalyzer({ trendGranularity: 'day' });
      const now = new Date();
      const timelines: Timeline[] = [];

      // 创建逐渐下降的时间轴
      for (let i = 0; i < 5; i++) {
        const date = new Date(now.getTime() + i * 24 * 60 * 60 * 1000);
        const duration = (50 - i * 10) * 60 * 1000; // 从50分钟下降到10分钟
        const timeline = createTestTimeline(`trend-${i}`, '内科', [duration, duration / 2, duration / 4, duration / 8, duration / 16]);
        timeline.nodes.forEach((node, idx) => {
          node.timestamp = new Date(date.getTime() + idx * 10 * 60 * 1000);
        });
        timelines.push(timeline);
      }

      const result = analyzer.analyzeTrends(timelines);

      expect(result.trend).toBe('decreasing');
      expect(result.changeRate).toBeLessThan(0);
    });

    it('应该正确识别稳定趋势', () => {
      const analyzer = new TimelineAnalyzer({ trendGranularity: 'day' });
      const now = new Date();
      const timelines: Timeline[] = [];

      // 创建稳定的时间轴
      for (let i = 0; i < 5; i++) {
        const date = new Date(now.getTime() + i * 24 * 60 * 60 * 1000);
        const timeline = createTestTimeline(`trend-${i}`, '内科', [10 * 60 * 1000, 5 * 60 * 1000, 3 * 60 * 1000, 2 * 60 * 1000, 1 * 60 * 1000]);
        timeline.nodes.forEach((node, idx) => {
          node.timestamp = new Date(date.getTime() + idx * 10 * 60 * 1000);
        });
        timelines.push(timeline);
      }

      const result = analyzer.analyzeTrends(timelines);

      expect(result.trend).toBe('stable');
    });

    it('少于2个数据点应返回稳定趋势', () => {
      const analyzer = new TimelineAnalyzer();
      const result = analyzer.analyzeTrends([createTestTimeline('1', '内科', [10 * 60 * 1000])]);

      expect(result.trend).toBe('stable');
      expect(result.changeRate).toBe(0);
    });
  });

  describe('快捷函数', () => {
    it('analyzeTimelines 应该正确工作', () => {
      const timelines = [
        createTestTimeline('1', '内科', [10 * 60 * 1000, 5 * 60 * 1000, 3 * 60 * 1000, 2 * 60 * 1000, 1 * 60 * 1000])
      ];
      const result = analyzeTimelines(timelines);

      expect(result.totalCriticalValues).toBe(1);
      expect(result.departmentStats.length).toBe(1);
    });

    it('identifyBottlenecks 应该正确工作', () => {
      const timelines = [
        createTestTimeline('1', '内科', [30 * 60 * 1000, 10 * 60 * 1000, 5 * 60 * 1000, 3 * 60 * 1000, 2 * 60 * 1000])
      ];
      const bottlenecks = identifyBottlenecks(timelines, 0.3);

      expect(bottlenecks.length).toBe(5);
      expect(bottlenecks.some(b => b.isBottleneck)).toBe(true);
    });

    it('analyzeTrends 应该正确工作', () => {
      const timelines = [
        createTestTimeline('1', '内科', [10 * 60 * 1000, 5 * 60 * 1000, 3 * 60 * 1000, 2 * 60 * 1000, 1 * 60 * 1000])
      ];
      const result = analyzeTrends(timelines, 'day');

      expect(result.granularity).toBe('day');
    });
  });

  describe('边界情况', () => {
    it('应该处理零耗时时间轴', () => {
      const analyzer = new TimelineAnalyzer();
      const timeline = createTestTimeline('1', '内科', [0, 0, 0, 0, 0]);
      const result = analyzer.analyze([timeline]);

      expect(result.avgDuration).toBe(0);
    });

    it('应该处理只有一个节点的时间轴', () => {
      const analyzer = new TimelineAnalyzer();
      const timeline = createPartialTimeline('1', [TimelineNodeType.ISSUE], []);
      const result = analyzer.analyze([timeline]);

      expect(result.totalCriticalValues).toBe(1);
      expect(result.avgDuration).toBe(0);
    });

    it('应该处理未知科室', () => {
      const analyzer = new TimelineAnalyzer();
      const timeline = createTestTimeline('1', '', [10 * 60 * 1000, 5 * 60 * 1000, 3 * 60 * 1000, 2 * 60 * 1000, 1 * 60 * 1000]);
      const result = analyzer.analyze([timeline]);

      expect(result.departmentStats[0].departmentName).toBe('未知科室');
    });

    it('应该正确处理大量时间轴', () => {
      const analyzer = new TimelineAnalyzer();
      const timelines: Timeline[] = [];

      for (let i = 0; i < 100; i++) {
        timelines.push(createTestTimeline(`t-${i}`, '内科', [10 * 60 * 1000, 5 * 60 * 1000, 3 * 60 * 1000, 2 * 60 * 1000, 1 * 60 * 1000]));
      }

      const result = analyzer.analyze(timelines);

      expect(result.totalCriticalValues).toBe(100);
      expect(result.departmentStats.length).toBe(1);
      expect(result.departmentStats[0].count).toBe(100);
    });
  });
});