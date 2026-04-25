/**
 * 时间轴导出器单元测试
 */

import * as fs from 'fs';
import * as path from 'path';
import {
  TimelineExporter,
  createTimelineExporter,
  exportTimelines,
  exportStatistics
} from '../src/timeline/exporter';
import {
  Timeline,
  TimelineNode,
  TimelineNodeType,
  Statistics,
  CriticalValueStatus
} from '../src/types';

// 测试数据
function createMockTimeline(id: string, hasTimeout: boolean = false): Timeline {
  const now = new Date();
  const baseTime = new Date(now.getTime() - 3600000); // 1小时前

  const nodes: TimelineNode[] = [
    {
      id: `node-${id}-1`,
      criticalValueId: id,
      type: TimelineNodeType.ISSUE,
      name: 'LIS发出',
      timestamp: baseTime,
      department: '内科',
      ward: '内科一病区',
      duration: 0
    },
    {
      id: `node-${id}-2`,
      criticalValueId: id,
      type: TimelineNodeType.RECEIVE,
      name: '护士站接收',
      timestamp: new Date(baseTime.getTime() + 600000), // 10分钟后
      operatorId: 'nurse001',
      operatorName: '张护士',
      department: '内科',
      ward: '内科一病区',
      duration: 600000,
      isTimeout: hasTimeout
    },
    {
      id: `node-${id}-3`,
      criticalValueId: id,
      type: TimelineNodeType.VIEW,
      name: '医生查看',
      timestamp: new Date(baseTime.getTime() + 1200000), // 20分钟后
      operatorId: 'doctor001',
      operatorName: '李医生',
      department: '内科',
      ward: '内科一病区',
      duration: 600000
    },
    {
      id: `node-${id}-4`,
      criticalValueId: id,
      type: TimelineNodeType.CONFIRM,
      name: '医生确认',
      timestamp: new Date(baseTime.getTime() + 1800000), // 30分钟后
      operatorId: 'doctor001',
      operatorName: '李医生',
      department: '内科',
      ward: '内科一病区',
      duration: 600000
    }
  ];

  return {
    id: `timeline-${id}`,
    criticalValueId: id,
    patientId: `patient-${id}`,
    patientName: '测试患者',
    testName: '血钾',
    department: '内科',
    ward: '内科一病区',
    bedNo: '01',
    nodes,
    totalDuration: 1800000,
    hasTimeout,
    timeoutNodes: hasTimeout ? [nodes[1]] : [],
    createdAt: now,
    updatedAt: now
  };
}

function createMockStatistics(): Statistics {
  return {
    timeRange: {
      start: new Date('2024-01-01'),
      end: new Date('2024-01-31')
    },
    totalCriticalValues: 100,
    statusCounts: {
      [CriticalValueStatus.ISSUED]: 10,
      [CriticalValueStatus.RECEIVED]: 20,
      [CriticalValueStatus.VIEWED]: 30,
      [CriticalValueStatus.CONFIRMED]: 25,
      [CriticalValueStatus.HANDLED]: 10,
      [CriticalValueStatus.CLOSED]: 5
    },
    avgDuration: 1800000,
    avgDurationsByNode: {
      'LIS发出→护士站接收': 600000,
      '护士站接收→医生查看': 600000,
      '医生查看→医生确认': 600000
    },
    timeoutCount: 15,
    timeoutRate: 0.15,
    departmentStats: [
      {
        departmentCode: 'D001',
        departmentName: '内科',
        count: 50,
        avgDuration: 1800000,
        timeoutCount: 8,
        timeoutRate: 0.16
      },
      {
        departmentCode: 'D002',
        departmentName: '外科',
        count: 30,
        avgDuration: 2400000,
        timeoutCount: 5,
        timeoutRate: 0.17
      }
    ]
  };
}

// 临时文件目录
const tempDir = path.join(__dirname, 'temp-export');

// 递归删除目录
function cleanupTempFiles() {
  if (fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

// 创建临时目录
function setupTempDir() {
  cleanupTempFiles();
  fs.mkdirSync(tempDir, { recursive: true });
}

describe('TimelineExporter', () => {
  beforeEach(() => {
    setupTempDir();
  });

  afterEach(() => {
    cleanupTempFiles();
  });

  describe('export', () => {
    it('应该成功导出为 JSON 格式', () => {
      const exporter = new TimelineExporter();
      const timelines = [createMockTimeline('001'), createMockTimeline('002')];
      const outputPath = path.join(tempDir, 'test.json');

      const result = exporter.export(timelines, {
        format: 'json',
        outputPath,
        includeStats: true
      });

      expect(result.success).toBe(true);
      expect(result.recordCount).toBe(2);
      expect(fs.existsSync(outputPath)).toBe(true);

      // 验证内容
      const content = fs.readFileSync(outputPath, 'utf-8');
      const parsed = JSON.parse(content);
      expect(parsed.count).toBe(2);
      expect(parsed.timelines).toHaveLength(2);
    });

    it('应该成功导出为 CSV 格式', () => {
      const exporter = new TimelineExporter();
      const timelines = [createMockTimeline('001')];
      const outputPath = path.join(tempDir, 'test.csv');

      const result = exporter.export(timelines, {
        format: 'csv',
        outputPath
      });

      expect(result.success).toBe(true);
      expect(result.recordCount).toBe(4); // 4个节点
      expect(fs.existsSync(outputPath)).toBe(true);

      // 验证内容
      const content = fs.readFileSync(outputPath, 'utf-8');
      const lines = content.split('\n');
      expect(lines.length).toBeGreaterThan(1); // 有表头和数据
      expect(lines[0]).toContain('时间轴ID');
    });

    it('应该成功导出为 Excel 格式', () => {
      const exporter = new TimelineExporter();
      const timelines = [createMockTimeline('001'), createMockTimeline('002', true)];
      const outputPath = path.join(tempDir, 'test.xlsx');

      const result = exporter.export(timelines, {
        format: 'xlsx',
        outputPath
      });

      expect(result.success).toBe(true);
      expect(result.recordCount).toBe(2);
      expect(fs.existsSync(outputPath)).toBe(true);
    });

    it('应该正确处理空时间轴列表', () => {
      const exporter = new TimelineExporter();
      const outputPath = path.join(tempDir, 'empty.json');

      const result = exporter.export([], {
        format: 'json',
        outputPath,
        includeStats: true
      });

      expect(result.success).toBe(true);
      expect(result.recordCount).toBe(0);

      const content = fs.readFileSync(outputPath, 'utf-8');
      const parsed = JSON.parse(content);
      expect(parsed.count).toBe(0);
      expect(parsed.timelines).toHaveLength(0);
    });

    it('应该正确处理时间范围过滤', () => {
      const exporter = new TimelineExporter();
      const timelines = [
        createMockTimeline('001'),
        createMockTimeline('002')
      ];
      const outputPath = path.join(tempDir, 'filtered.json');

      const result = exporter.export(timelines, {
        format: 'json',
        outputPath,
        timeRange: {
          start: new Date('2020-01-01'),
          end: new Date('2030-01-01')
        }
      });

      expect(result.success).toBe(true);
      expect(result.recordCount).toBe(2);
    });

    it('应该正确处理不包含原始数据选项', () => {
      const exporter = new TimelineExporter();
      const timelines = [createMockTimeline('001')];
      const outputPath = path.join(tempDir, 'no-raw.json');

      const result = exporter.export(timelines, {
        format: 'json',
        outputPath,
        includeRaw: false,
        includeStats: true
      });

      expect(result.success).toBe(true);

      const content = fs.readFileSync(outputPath, 'utf-8');
      const parsed = JSON.parse(content);
      expect(parsed.timelines[0].nodes[0].extra).toBeUndefined();
    });

    it('应该正确处理不包含统计信息选项', () => {
      const exporter = new TimelineExporter();
      const timelines = [createMockTimeline('001')];
      const outputPath = path.join(tempDir, 'no-stats.json');

      const result = exporter.export(timelines, {
        format: 'json',
        outputPath,
        includeStats: false
      });

      expect(result.success).toBe(true);

      const content = fs.readFileSync(outputPath, 'utf-8');
      const parsed = JSON.parse(content);
      expect(Array.isArray(parsed)).toBe(true);
    });

    it('应该返回错误信息对于不支持的格式', () => {
      const exporter = new TimelineExporter();
      const timelines = [createMockTimeline('001')];
      const outputPath = path.join(tempDir, 'test.xyz');

      const result = exporter.export(timelines, {
        format: 'xyz' as 'json',
        outputPath
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('不支持的导出格式');
    });

    it('应该自动创建输出目录', () => {
      const exporter = new TimelineExporter();
      const timelines = [createMockTimeline('001')];
      const nestedDir = path.join(tempDir, 'nested', 'deep');
      const outputPath = path.join(nestedDir, 'test.json');

      const result = exporter.export(timelines, {
        format: 'json',
        outputPath
      });

      expect(result.success).toBe(true);
      expect(fs.existsSync(nestedDir)).toBe(true);
    });
  });

  describe('exportStatistics', () => {
    it('应该成功导出统计报告为 JSON', () => {
      const exporter = new TimelineExporter();
      const stats = createMockStatistics();
      const outputPath = path.join(tempDir, 'stats.json');

      const result = exporter.exportStatistics(stats, outputPath, 'json');

      expect(result.success).toBe(true);
      expect(fs.existsSync(outputPath)).toBe(true);

      const content = fs.readFileSync(outputPath, 'utf-8');
      const parsed = JSON.parse(content);
      expect(parsed.totalCriticalValues).toBe(100);
    });

    it('应该成功导出统计报告为 CSV', () => {
      const exporter = new TimelineExporter();
      const stats = createMockStatistics();
      const outputPath = path.join(tempDir, 'stats.csv');

      const result = exporter.exportStatistics(stats, outputPath, 'csv');

      expect(result.success).toBe(true);
      expect(fs.existsSync(outputPath)).toBe(true);

      const content = fs.readFileSync(outputPath, 'utf-8');
      expect(content).toContain('统计项目');
      expect(content).toContain('总危急值数');
    });

    it('应该成功导出统计报告为 Excel', () => {
      const exporter = new TimelineExporter();
      const stats = createMockStatistics();
      const outputPath = path.join(tempDir, 'stats.xlsx');

      const result = exporter.exportStatistics(stats, outputPath, 'xlsx');

      expect(result.success).toBe(true);
      expect(fs.existsSync(outputPath)).toBe(true);
    });
  });

  describe('配置选项', () => {
    it('应该使用默认配置', () => {
      const exporter = new TimelineExporter();
      expect(exporter).toBeDefined();
    });

    it('应该接受自定义配置', () => {
      const exporter = new TimelineExporter({
        outputDir: './custom-output',
        prettyJson: false,
        csvDelimiter: ';',
        includeHeader: false
      });
      expect(exporter).toBeDefined();
    });

    it('应该使用自定义 CSV 分隔符', () => {
      const exporter = new TimelineExporter({ csvDelimiter: ';' });
      const timelines = [createMockTimeline('001')];
      const outputPath = path.join(tempDir, 'semicolon.csv');

      const result = exporter.export(timelines, {
        format: 'csv',
        outputPath
      });

      expect(result.success).toBe(true);

      const content = fs.readFileSync(outputPath, 'utf-8');
      expect(content).toContain(';');
    });

    it('应该正确处理不包含表头选项', () => {
      const exporter = new TimelineExporter({ includeHeader: false });
      const timelines = [createMockTimeline('001')];
      const outputPath = path.join(tempDir, 'no-header.csv');

      const result = exporter.export(timelines, {
        format: 'csv',
        outputPath
      });

      expect(result.success).toBe(true);

      const content = fs.readFileSync(outputPath, 'utf-8');
      const lines = content.split('\n');
      expect(lines[0]).not.toContain('时间轴ID');
    });

    it('应该正确处理非格式化 JSON', () => {
      const exporter = new TimelineExporter({ prettyJson: false });
      const timelines = [createMockTimeline('001')];
      const outputPath = path.join(tempDir, 'compact.json');

      const result = exporter.export(timelines, {
        format: 'json',
        outputPath
      });

      expect(result.success).toBe(true);

      const content = fs.readFileSync(outputPath, 'utf-8');
      expect(content).not.toContain('\n  '); // 无缩进
    });
  });

  describe('快捷函数', () => {
    it('createTimelineExporter 应该创建导出器实例', () => {
      const exporter = createTimelineExporter();
      expect(exporter).toBeInstanceOf(TimelineExporter);
    });

    it('exportTimelines 应该正确导出时间轴', () => {
      const timelines = [createMockTimeline('001')];
      const outputPath = path.join(tempDir, 'quick.json');

      const result = exportTimelines(timelines, {
        format: 'json',
        outputPath
      });

      expect(result.success).toBe(true);
      expect(fs.existsSync(outputPath)).toBe(true);
    });

    it('exportStatistics 应该正确导出统计报告', () => {
      const stats = createMockStatistics();
      const outputPath = path.join(tempDir, 'quick-stats.json');

      const result = exportStatistics(stats, outputPath, 'json');

      expect(result.success).toBe(true);
      expect(fs.existsSync(outputPath)).toBe(true);
    });
  });

  describe('Excel 多工作表', () => {
    it('应该生成多个工作表', () => {
      const exporter = new TimelineExporter();
      const timelines = [createMockTimeline('001'), createMockTimeline('002', true)];
      const outputPath = path.join(tempDir, 'multi-sheet.xlsx');

      const result = exporter.export(timelines, {
        format: 'xlsx',
        outputPath
      });

      expect(result.success).toBe(true);

      // 验证文件存在且大小合理
      const stats = fs.statSync(outputPath);
      expect(stats.size).toBeGreaterThan(0);
    });

    it('应该为有超时的时间轴生成超时记录工作表', () => {
      const exporter = new TimelineExporter();
      const timelines = [createMockTimeline('001', true)];
      const outputPath = path.join(tempDir, 'with-timeout.xlsx');

      const result = exporter.export(timelines, {
        format: 'xlsx',
        outputPath
      });

      expect(result.success).toBe(true);
    });
  });

  describe('CSV 特殊字符处理', () => {
    it('应该正确处理包含逗号的值', () => {
      const exporter = new TimelineExporter();
      const timeline = createMockTimeline('001');
      timeline.patientName = '张三,李四'; // 包含逗号
      const outputPath = path.join(tempDir, 'special.csv');

      const result = exporter.export([timeline], {
        format: 'csv',
        outputPath
      });

      expect(result.success).toBe(true);

      const content = fs.readFileSync(outputPath, 'utf-8');
      expect(content).toContain('"张三,李四"');
    });

    it('应该正确处理包含引号的值', () => {
      const exporter = new TimelineExporter();
      const timeline = createMockTimeline('001');
      timeline.patientName = '张"三'; // 包含引号
      const outputPath = path.join(tempDir, 'quotes.csv');

      const result = exporter.export([timeline], {
        format: 'csv',
        outputPath
      });

      expect(result.success).toBe(true);

      const content = fs.readFileSync(outputPath, 'utf-8');
      expect(content).toContain('"张""三"');
    });
  });

  describe('错误处理', () => {
    it('应该处理无效的输出路径', () => {
      const exporter = new TimelineExporter();
      const timelines = [createMockTimeline('001')];

      // 使用无效路径（空字符串会导致错误）
      const result = exporter.export(timelines, {
        format: 'json',
        outputPath: ''
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });
});