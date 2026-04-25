/**
 * 可视化生成器单元测试
 */

import * as fs from 'fs';
import * as path from 'path';
import {
  Visualizer,
  createVisualizer,
  generateVisualization,
  generateAndSaveVisualization
} from '../src/visualizer/generator';
import {
  Timeline,
  TimelineNodeType,
  CriticalValueStatus,
  Statistics,
  TimelineNode
} from '../src/types';
import { TrendAnalysis } from '../src/timeline/analyzer';

// Mock fs module
jest.mock('fs');

describe('Visualizer', () => {
  let visualizer: Visualizer;
  let mockTimelines: Timeline[];
  let mockStatistics: Statistics;
  let mockTrend: TrendAnalysis;

  beforeEach(() => {
    visualizer = new Visualizer({
      templateDir: path.join(__dirname, '../templates'),
      outputDir: path.join(__dirname, '../output')
    });

    // 创建模拟时间轴数据
    const mockNode: TimelineNode = {
      id: 'node-1',
      criticalValueId: 'cv-1',
      type: TimelineNodeType.ISSUE,
      name: 'LIS发出',
      timestamp: new Date('2024-01-15T10:00:00Z'),
      duration: 0
    };

    const mockNode2: TimelineNode = {
      id: 'node-2',
      criticalValueId: 'cv-1',
      type: TimelineNodeType.RECEIVE,
      name: '护士站接收',
      timestamp: new Date('2024-01-15T10:15:00Z'),
      operatorName: '张护士',
      duration: 15 * 60 * 1000
    };

    mockTimelines = [
      {
        id: 'timeline-1',
        criticalValueId: 'cv-1',
        patientId: 'P001',
        patientName: '测试患者',
        testName: '血钾',
        department: '内科',
        ward: '内科一病区',
        bedNo: '01',
        nodes: [mockNode, mockNode2],
        totalDuration: 15 * 60 * 1000,
        hasTimeout: false,
        timeoutNodes: [],
        createdAt: new Date(),
        updatedAt: new Date()
      }
    ];

    mockStatistics = {
      timeRange: {
        start: new Date('2024-01-15T10:00:00Z'),
        end: new Date('2024-01-15T10:15:00Z')
      },
      totalCriticalValues: 1,
      statusCounts: {
        [CriticalValueStatus.ISSUED]: 0,
        [CriticalValueStatus.RECEIVED]: 1,
        [CriticalValueStatus.VIEWED]: 0,
        [CriticalValueStatus.CONFIRMED]: 0,
        [CriticalValueStatus.HANDLED]: 0,
        [CriticalValueStatus.CLOSED]: 0
      },
      avgDuration: 15 * 60 * 1000,
      avgDurationsByNode: {},
      timeoutCount: 0,
      timeoutRate: 0,
      departmentStats: [
        {
          departmentCode: '内科',
          departmentName: '内科',
          count: 1,
          avgDuration: 15 * 60 * 1000,
          timeoutCount: 0,
          timeoutRate: 0
        }
      ]
    };

    mockTrend = {
      granularity: 'day',
      dataPoints: [
        {
          date: new Date('2024-01-15'),
          count: 1,
          avgDuration: 15 * 60 * 1000,
          timeoutCount: 0,
          timeoutRate: 0
        }
      ],
      trend: 'stable',
      changeRate: 0
    };

    // Mock fs methods
    (fs.existsSync as jest.Mock).mockReturnValue(true);
    (fs.readFileSync as jest.Mock).mockReturnValue(`
      <html>
      <script>
        const TIMELINE_DATA = {{DATA_PLACEHOLDER}};
        const STATISTICS_DATA = {{STATS_PLACEHOLDER}};
      </script>
      </html>
    `);
    (fs.mkdirSync as jest.Mock).mockReturnValue(undefined);
    (fs.writeFileSync as jest.Mock).mockReturnValue(undefined);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('generate', () => {
    it('应该生成包含数据的 HTML', () => {
      const html = visualizer.generate(mockTimelines, mockStatistics, mockTrend);

      expect(html).toContain('TIMELINE_DATA');
      expect(html).toContain('STATISTICS_DATA');
      expect(html).toContain('测试患者');
    });

    it('应该正确处理空时间轴列表', () => {
      const html = visualizer.generate([], mockStatistics, mockTrend);

      expect(html).toBeDefined();
    });

    it('应该正确处理超时时间轴', () => {
      const timeoutTimeline: Timeline = {
        ...mockTimelines[0],
        hasTimeout: true,
        timeoutNodes: [mockTimelines[0].nodes[1]]
      };

      const html = visualizer.generate([timeoutTimeline], mockStatistics, mockTrend);

      expect(html).toContain('hasTimeout":true');
    });

    it('应该正确格式化时间戳', () => {
      const html = visualizer.generate(mockTimelines, mockStatistics, mockTrend);

      expect(html).toContain('2024-01-15');
    });

    it('应该正确处理趋势数据', () => {
      const html = visualizer.generate(mockTimelines, mockStatistics, mockTrend);

      expect(html).toContain('avgDurations');
      expect(html).toContain('counts');
    });
  });

  describe('generateAndSave', () => {
    it('应该保存 HTML 到指定路径', () => {
      const outputPath = '/tmp/test.html';
      const result = visualizer.generateAndSave(
        mockTimelines,
        mockStatistics,
        mockTrend,
        outputPath
      );

      expect(result).toBe(outputPath);
      expect(fs.writeFileSync).toHaveBeenCalled();
    });

    it('应该使用默认输出路径', () => {
      const result = visualizer.generateAndSave(
        mockTimelines,
        mockStatistics,
        mockTrend
      );

      expect(result).toContain('timeline_');
      expect(result).toContain('.html');
    });

    it('应该创建输出目录', () => {
      // Mock: 模板存在，但输出目录不存在
      (fs.existsSync as jest.Mock).mockImplementation((path: string) => {
        return path.includes('timeline.html');
      });

      visualizer.generateAndSave(mockTimelines, mockStatistics, mockTrend);

      expect(fs.mkdirSync).toHaveBeenCalled();
    });
  });

  describe('模板处理', () => {
    it('模板不存在时应该抛出错误', () => {
      (fs.existsSync as jest.Mock).mockReturnValue(false);

      expect(() => {
        visualizer.generate(mockTimelines, mockStatistics, mockTrend);
      }).toThrow('模板文件不存在');
    });

    it('应该缓存模板', () => {
      visualizer.generate(mockTimelines, mockStatistics, mockTrend);
      visualizer.generate(mockTimelines, mockStatistics, mockTrend);

      // 模板只读取一次
      expect(fs.readFileSync).toHaveBeenCalledTimes(1);
    });

    it('应该能清除模板缓存', () => {
      visualizer.generate(mockTimelines, mockStatistics, mockTrend);
      visualizer.clearCache();
      visualizer.generate(mockTimelines, mockStatistics, mockTrend);

      expect(fs.readFileSync).toHaveBeenCalledTimes(2);
    });
  });

  describe('数据准备', () => {
    it('应该正确准备统计信息', () => {
      const html = visualizer.generate(mockTimelines, mockStatistics, mockTrend);
      const dataMatch = html.match(/STATISTICS_DATA = ({.*?});/);

      expect(dataMatch).toBeTruthy();
      const stats = JSON.parse(dataMatch![1]);

      expect(stats.totalCriticalValues).toBe(1);
      expect(stats.avgDuration).toBe(15 * 60 * 1000);
      expect(stats.timeoutRate).toBe(0);
    });

    it('应该正确准备科室统计', () => {
      const html = visualizer.generate(mockTimelines, mockStatistics, mockTrend);
      const dataMatch = html.match(/STATISTICS_DATA = ({.*?});/);

      const stats = JSON.parse(dataMatch![1]);

      expect(stats.departmentStats).toHaveLength(1);
      expect(stats.departmentStats[0].departmentName).toBe('内科');
    });

    it('应该正确准备趋势数据', () => {
      const html = visualizer.generate(mockTimelines, mockStatistics, mockTrend);
      const dataMatch = html.match(/TIMELINE_DATA = ({.*?});/);

      const data = JSON.parse(dataMatch![1]);

      expect(data.trend.labels).toHaveLength(1);
      expect(data.trend.avgDurations[0]).toBe(15); // 15分钟
    });
  });

  describe('边界情况', () => {
    it('应该处理没有节点的时间轴', () => {
      const emptyTimeline: Timeline = {
        ...mockTimelines[0],
        nodes: [],
        totalDuration: 0
      };

      const html = visualizer.generate([emptyTimeline], mockStatistics, mockTrend);

      expect(html).toBeDefined();
    });

    it('应该处理没有科室信息的时间轴', () => {
      const noDeptTimeline: Timeline = {
        ...mockTimelines[0],
        department: ''
      };

      const html = visualizer.generate([noDeptTimeline], mockStatistics, mockTrend);

      expect(html).toBeDefined();
    });

    it('应该处理空趋势数据', () => {
      const emptyTrend: TrendAnalysis = {
        granularity: 'day',
        dataPoints: [],
        trend: 'stable',
        changeRate: 0
      };

      const html = visualizer.generate(mockTimelines, mockStatistics, emptyTrend);

      expect(html).toContain('"labels":[]');
    });
  });
});

describe('便捷函数', () => {
  beforeEach(() => {
    (fs.existsSync as jest.Mock).mockReturnValue(true);
    (fs.readFileSync as jest.Mock).mockReturnValue(`
      <html>
      <script>
        const TIMELINE_DATA = {{DATA_PLACEHOLDER}};
        const STATISTICS_DATA = {{STATS_PLACEHOLDER}};
      </script>
      </html>
    `);
    (fs.mkdirSync as jest.Mock).mockReturnValue(undefined);
    (fs.writeFileSync as jest.Mock).mockReturnValue(undefined);
  });

  describe('createVisualizer', () => {
    it('应该创建 Visualizer 实例', () => {
      const viz = createVisualizer();
      expect(viz).toBeInstanceOf(Visualizer);
    });

    it('应该使用配置创建 Visualizer 实例', () => {
      const viz = createVisualizer({ outputDir: '/custom/output' });
      expect(viz).toBeInstanceOf(Visualizer);
    });
  });

  describe('generateVisualization', () => {
    it('应该生成 HTML', () => {
      const mockTimeline: Timeline = {
        id: 't1',
        criticalValueId: 'cv1',
        patientId: 'P001',
        patientName: '测试',
        testName: '血钾',
        department: '内科',
        nodes: [],
        totalDuration: 0,
        hasTimeout: false,
        timeoutNodes: [],
        createdAt: new Date(),
        updatedAt: new Date()
      };

      const mockStats: Statistics = {
        timeRange: { start: new Date(), end: new Date() },
        totalCriticalValues: 1,
        statusCounts: {
          [CriticalValueStatus.ISSUED]: 1,
          [CriticalValueStatus.RECEIVED]: 0,
          [CriticalValueStatus.VIEWED]: 0,
          [CriticalValueStatus.CONFIRMED]: 0,
          [CriticalValueStatus.HANDLED]: 0,
          [CriticalValueStatus.CLOSED]: 0
        },
        avgDuration: 0,
        avgDurationsByNode: {},
        timeoutCount: 0,
        timeoutRate: 0,
        departmentStats: []
      };

      const mockTrendData: TrendAnalysis = {
        granularity: 'day',
        dataPoints: [],
        trend: 'stable',
        changeRate: 0
      };

      const html = generateVisualization([mockTimeline], mockStats, mockTrendData);

      expect(html).toBeDefined();
    });
  });

  describe('generateAndSaveVisualization', () => {
    it('应该生成并保存 HTML', () => {
      const mockTimeline: Timeline = {
        id: 't1',
        criticalValueId: 'cv1',
        patientId: 'P001',
        patientName: '测试',
        testName: '血钾',
        department: '内科',
        nodes: [],
        totalDuration: 0,
        hasTimeout: false,
        timeoutNodes: [],
        createdAt: new Date(),
        updatedAt: new Date()
      };

      const mockStats: Statistics = {
        timeRange: { start: new Date(), end: new Date() },
        totalCriticalValues: 1,
        statusCounts: {
          [CriticalValueStatus.ISSUED]: 1,
          [CriticalValueStatus.RECEIVED]: 0,
          [CriticalValueStatus.VIEWED]: 0,
          [CriticalValueStatus.CONFIRMED]: 0,
          [CriticalValueStatus.HANDLED]: 0,
          [CriticalValueStatus.CLOSED]: 0
        },
        avgDuration: 0,
        avgDurationsByNode: {},
        timeoutCount: 0,
        timeoutRate: 0,
        departmentStats: []
      };

      const mockTrendData: TrendAnalysis = {
        granularity: 'day',
        dataPoints: [],
        trend: 'stable',
        changeRate: 0
      };

      const result = generateAndSaveVisualization(
        [mockTimeline],
        mockStats,
        mockTrendData,
        '/tmp/test.html'
      );

      expect(result).toBe('/tmp/test.html');
    });
  });
});
