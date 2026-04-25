/**
 * 统计报表生成器单元测试
 */

import * as fs from 'fs';
import * as path from 'path';
import dayjs from 'dayjs';
import {
  ReportGenerator,
  createReportGenerator,
  generateDailyReport,
  generateWeeklyReport,
  generateMonthlyReport,
  generateCustomReport,
  ReportData
} from '../src/visualizer/report-generator';
import { Timeline, TimelineNodeType } from '../src/types';

// 测试数据工厂
function createMockTimeline(
  id: string,
  department: string,
  hasTimeout: boolean = false,
  createdAt: Date = new Date()
): Timeline {
  const now = createdAt;
  const nodes = [
    {
      id: `${id}-1`,
      criticalValueId: id,
      type: TimelineNodeType.ISSUE,
      name: 'LIS发出',
      timestamp: now,
      department,
      duration: undefined,
      isTimeout: false
    },
    {
      id: `${id}-2`,
      criticalValueId: id,
      type: TimelineNodeType.RECEIVE,
      name: '护士站接收',
      timestamp: new Date(now.getTime() + (hasTimeout ? 40 * 60 * 1000 : 10 * 60 * 1000)),
      department,
      duration: hasTimeout ? 40 * 60 * 1000 : 10 * 60 * 1000,
      isTimeout: hasTimeout
    },
    {
      id: `${id}-3`,
      criticalValueId: id,
      type: TimelineNodeType.VIEW,
      name: '医生查看',
      timestamp: new Date(now.getTime() + (hasTimeout ? 60 * 60 * 1000 : 20 * 60 * 1000)),
      department,
      duration: 10 * 60 * 1000,
      isTimeout: false
    },
    {
      id: `${id}-4`,
      criticalValueId: id,
      type: TimelineNodeType.CONFIRM,
      name: '医生确认',
      timestamp: new Date(now.getTime() + (hasTimeout ? 70 * 60 * 1000 : 25 * 60 * 1000)),
      department,
      duration: 5 * 60 * 1000,
      isTimeout: false
    }
  ];

  return {
    id,
    criticalValueId: id,
    patientId: `P${id}`,
    patientName: `患者${id}`,
    testName: '血钾',
    department,
    nodes,
    totalDuration: hasTimeout ? 70 * 60 * 1000 : 25 * 60 * 1000,
    hasTimeout,
    timeoutNodes: hasTimeout ? [nodes[1]] : [],
    createdAt,
    updatedAt: createdAt
  };
}

// 清理测试输出目录
function cleanupOutputDir(dir: string) {
  if (fs.existsSync(dir)) {
    const files = fs.readdirSync(dir);
    for (const file of files) {
      const filePath = path.join(dir, file);
      if (fs.statSync(filePath).isDirectory()) {
        fs.rmSync(filePath, { recursive: true });
      } else {
        fs.unlinkSync(filePath);
      }
    }
    fs.rmdirSync(dir);
  }
}

describe('ReportGenerator', () => {
  const testOutputDir = './test-reports';

  beforeEach(() => {
    // 确保测试目录存在
    if (!fs.existsSync(testOutputDir)) {
      fs.mkdirSync(testOutputDir, { recursive: true });
    }
  });

  afterEach(() => {
    // 清理测试输出
    cleanupOutputDir(testOutputDir);
  });

  describe('constructor', () => {
    it('should create instance with default config', () => {
      const generator = new ReportGenerator();
      expect(generator).toBeInstanceOf(ReportGenerator);
    });

    it('should create instance with custom config', () => {
      const generator = new ReportGenerator({
        title: '测试报表',
        outputDir: testOutputDir,
        format: 'json'
      });
      expect(generator).toBeInstanceOf(ReportGenerator);
    });
  });

  describe('generateDailyReport', () => {
    it('should generate daily report for today', () => {
      const generator = new ReportGenerator({ outputDir: testOutputDir, format: 'json' });
      const timelines = [
        createMockTimeline('1', '内科', false, new Date()),
        createMockTimeline('2', '外科', true, new Date())
      ];

      const result = generator.generateDailyReport(timelines);

      expect(result.success).toBe(true);
      expect(result.reportType).toBe('daily');
      expect(fs.existsSync(result.outputPath)).toBe(true);
    });

    it('should generate daily report for specific date', () => {
      const generator = new ReportGenerator({ outputDir: testOutputDir, format: 'json' });
      const specificDate = dayjs('2024-01-15').toDate();
      const timelines = [
        createMockTimeline('1', '内科', false, specificDate)
      ];

      const result = generator.generateDailyReport(timelines, specificDate);

      expect(result.success).toBe(true);
      expect(result.outputPath).toContain('2024-01-15');
    });

    it('should filter timelines by date', () => {
      const generator = new ReportGenerator({ outputDir: testOutputDir, format: 'json' });
      const today = new Date();
      const yesterday = dayjs().subtract(1, 'day').toDate();

      const timelines = [
        createMockTimeline('1', '内科', false, today),
        createMockTimeline('2', '外科', false, yesterday)
      ];

      const result = generator.generateDailyReport(timelines, today);

      expect(result.success).toBe(true);
      // 读取生成的文件验证内容
      const content = fs.readFileSync(result.outputPath, 'utf-8');
      const reportData = JSON.parse(content) as ReportData;
      expect(reportData.statistics.totalCriticalValues).toBe(1);
    });
  });

  describe('generateWeeklyReport', () => {
    it('should generate weekly report', () => {
      const generator = new ReportGenerator({ outputDir: testOutputDir, format: 'json' });
      const timelines = [
        createMockTimeline('1', '内科', false, new Date()),
        createMockTimeline('2', '外科', true, new Date()),
        createMockTimeline('3', '儿科', false, new Date())
      ];

      const result = generator.generateWeeklyReport(timelines);

      expect(result.success).toBe(true);
      expect(result.reportType).toBe('weekly');
      expect(fs.existsSync(result.outputPath)).toBe(true);
    });

    it('should generate weekly report with correct filename', () => {
      const generator = new ReportGenerator({ outputDir: testOutputDir, format: 'json' });
      const timelines = [createMockTimeline('1', '内科', false, new Date())];

      const result = generator.generateWeeklyReport(timelines);

      expect(result.outputPath).toMatch(/weekly_\d{4}_W\d{2}\.json/);
    });
  });

  describe('generateMonthlyReport', () => {
    it('should generate monthly report', () => {
      const generator = new ReportGenerator({ outputDir: testOutputDir, format: 'json' });
      const timelines = [
        createMockTimeline('1', '内科', false, new Date()),
        createMockTimeline('2', '外科', false, new Date())
      ];

      const result = generator.generateMonthlyReport(timelines);

      expect(result.success).toBe(true);
      expect(result.reportType).toBe('monthly');
      expect(fs.existsSync(result.outputPath)).toBe(true);
    });

    it('should generate monthly report with correct filename', () => {
      const generator = new ReportGenerator({ outputDir: testOutputDir, format: 'json' });
      const timelines = [createMockTimeline('1', '内科', false, new Date())];

      const result = generator.generateMonthlyReport(timelines);

      expect(result.outputPath).toMatch(/monthly_\d{4}-\d{2}\.json/);
    });
  });

  describe('generateCustomReport', () => {
    it('should generate custom report with date range', () => {
      const generator = new ReportGenerator({ outputDir: testOutputDir, format: 'json' });
      const start = dayjs('2024-01-01').toDate();
      const end = dayjs('2024-01-31').toDate();
      const timelines = [
        createMockTimeline('1', '内科', false, dayjs('2024-01-15').toDate())
      ];

      const result = generator.generateCustomReport(timelines, start, end, '自定义月度报表');

      expect(result.success).toBe(true);
      expect(result.reportType).toBe('custom');
      expect(fs.existsSync(result.outputPath)).toBe(true);
    });

    it('should filter timelines by custom date range', () => {
      const generator = new ReportGenerator({ outputDir: testOutputDir, format: 'json' });
      const start = dayjs('2024-01-01').toDate();
      const end = dayjs('2024-01-31').toDate();

      const timelines = [
        createMockTimeline('1', '内科', false, dayjs('2024-01-15').toDate()),
        createMockTimeline('2', '外科', false, dayjs('2024-02-15').toDate())
      ];

      const result = generator.generateCustomReport(timelines, start, end);

      expect(result.success).toBe(true);
      const content = fs.readFileSync(result.outputPath, 'utf-8');
      const reportData = JSON.parse(content) as ReportData;
      expect(reportData.statistics.totalCriticalValues).toBe(1);
    });
  });

  describe('report formats', () => {
    it('should generate JSON format report', () => {
      const generator = new ReportGenerator({ outputDir: testOutputDir, format: 'json' });
      const timelines = [createMockTimeline('1', '内科', false, new Date())];

      const result = generator.generateDailyReport(timelines);

      expect(result.success).toBe(true);
      expect(result.outputPath.endsWith('.json')).toBe(true);

      const content = fs.readFileSync(result.outputPath, 'utf-8');
      const reportData = JSON.parse(content) as ReportData;
      expect(reportData.title).toBeDefined();
      expect(reportData.statistics).toBeDefined();
    });

    it('should generate CSV format report', () => {
      const generator = new ReportGenerator({ outputDir: testOutputDir, format: 'csv' });
      const timelines = [createMockTimeline('1', '内科', false, new Date())];

      const result = generator.generateDailyReport(timelines);

      expect(result.success).toBe(true);
      expect(result.outputPath.endsWith('.csv')).toBe(true);

      const content = fs.readFileSync(result.outputPath, 'utf-8');
      expect(content).toContain('报表标题');
      expect(content).toContain('基础统计');
    });

    it('should generate Excel format report', () => {
      const generator = new ReportGenerator({ outputDir: testOutputDir, format: 'xlsx' });
      const timelines = [createMockTimeline('1', '内科', false, new Date())];

      const result = generator.generateDailyReport(timelines);

      expect(result.success).toBe(true);
      expect(result.outputPath.endsWith('.xlsx')).toBe(true);
    });

    it('should generate HTML format report', () => {
      const generator = new ReportGenerator({ outputDir: testOutputDir, format: 'html' });
      const timelines = [createMockTimeline('1', '内科', false, new Date())];

      const result = generator.generateDailyReport(timelines);

      expect(result.success).toBe(true);
      expect(result.outputPath.endsWith('.html')).toBe(true);

      const content = fs.readFileSync(result.outputPath, 'utf-8');
      expect(content).toContain('<!DOCTYPE html>');
      expect(content).toContain('概览');
    });
  });

  describe('report data', () => {
    it('should include correct statistics', () => {
      const generator = new ReportGenerator({ outputDir: testOutputDir, format: 'json' });
      const timelines = [
        createMockTimeline('1', '内科', false, new Date()),
        createMockTimeline('2', '外科', true, new Date()),
        createMockTimeline('3', '儿科', true, new Date())
      ];

      const result = generator.generateDailyReport(timelines);
      const content = fs.readFileSync(result.outputPath, 'utf-8');
      const reportData = JSON.parse(content) as ReportData;

      expect(reportData.statistics.totalCriticalValues).toBe(3);
      expect(reportData.statistics.timeoutCount).toBe(2);
      expect(reportData.statistics.timeoutRate).toBeCloseTo(2/3, 2);
    });

    it('should include node duration stats', () => {
      const generator = new ReportGenerator({ outputDir: testOutputDir, format: 'json' });
      const timelines = [createMockTimeline('1', '内科', false, new Date())];

      const result = generator.generateDailyReport(timelines);
      const content = fs.readFileSync(result.outputPath, 'utf-8');
      const reportData = JSON.parse(content) as ReportData;

      expect(reportData.nodeDurationStats).toBeDefined();
      expect(reportData.nodeDurationStats.length).toBeGreaterThan(0);
    });

    it('should include bottlenecks when enabled', () => {
      const generator = new ReportGenerator({
        outputDir: testOutputDir,
        format: 'json',
        includeBottlenecks: true
      });
      const timelines = [createMockTimeline('1', '内科', true, new Date())];

      const result = generator.generateDailyReport(timelines);
      const content = fs.readFileSync(result.outputPath, 'utf-8');
      const reportData = JSON.parse(content) as ReportData;

      expect(reportData.bottlenecks).toBeDefined();
    });

    it('should exclude bottlenecks when disabled', () => {
      const generator = new ReportGenerator({
        outputDir: testOutputDir,
        format: 'json',
        includeBottlenecks: false
      });
      const timelines = [createMockTimeline('1', '内科', true, new Date())];

      const result = generator.generateDailyReport(timelines);
      const content = fs.readFileSync(result.outputPath, 'utf-8');
      const reportData = JSON.parse(content) as ReportData;

      expect(reportData.bottlenecks.length).toBe(0);
    });

    it('should include department ranking', () => {
      const generator = new ReportGenerator({ outputDir: testOutputDir, format: 'json' });
      const timelines = [
        createMockTimeline('1', '内科', false, new Date()),
        createMockTimeline('2', '外科', false, new Date()),
        createMockTimeline('3', '内科', true, new Date())
      ];

      const result = generator.generateDailyReport(timelines);
      const content = fs.readFileSync(result.outputPath, 'utf-8');
      const reportData = JSON.parse(content) as ReportData;

      expect(reportData.departmentRanking).toBeDefined();
      expect(reportData.departmentRanking.length).toBe(2);
      expect(reportData.departmentRanking[0].rank).toBe(1);
    });

    it('should include timeout distribution', () => {
      const generator = new ReportGenerator({ outputDir: testOutputDir, format: 'json' });
      const timelines = [
        createMockTimeline('1', '内科', true, new Date()),
        createMockTimeline('2', '外科', true, new Date())
      ];

      const result = generator.generateDailyReport(timelines);
      const content = fs.readFileSync(result.outputPath, 'utf-8');
      const reportData = JSON.parse(content) as ReportData;

      expect(reportData.timeoutDistribution).toBeDefined();
      expect(reportData.timeoutDistribution.length).toBe(5);
    });

    it('should include hourly distribution', () => {
      const generator = new ReportGenerator({ outputDir: testOutputDir, format: 'json' });
      const timelines = [createMockTimeline('1', '内科', false, new Date())];

      const result = generator.generateDailyReport(timelines);
      const content = fs.readFileSync(result.outputPath, 'utf-8');
      const reportData = JSON.parse(content) as ReportData;

      expect(reportData.hourlyDistribution).toBeDefined();
      expect(reportData.hourlyDistribution.length).toBe(24);
    });
  });

  describe('empty timelines', () => {
    it('should handle empty timelines', () => {
      const generator = new ReportGenerator({ outputDir: testOutputDir, format: 'json' });
      const timelines: Timeline[] = [];

      const result = generator.generateDailyReport(timelines);

      expect(result.success).toBe(true);
      const content = fs.readFileSync(result.outputPath, 'utf-8');
      const reportData = JSON.parse(content) as ReportData;
      expect(reportData.statistics.totalCriticalValues).toBe(0);
    });
  });

  describe('convenience functions', () => {
    it('should create report generator', () => {
      const generator = createReportGenerator({ outputDir: testOutputDir });
      expect(generator).toBeInstanceOf(ReportGenerator);
    });

    it('should generate daily report with convenience function', () => {
      const timelines = [createMockTimeline('1', '内科', false, new Date())];
      const result = generateDailyReport(timelines, { outputDir: testOutputDir, format: 'json' });
      expect(result.success).toBe(true);
    });

    it('should generate weekly report with convenience function', () => {
      const timelines = [createMockTimeline('1', '内科', false, new Date())];
      const result = generateWeeklyReport(timelines, { outputDir: testOutputDir, format: 'json' });
      expect(result.success).toBe(true);
    });

    it('should generate monthly report with convenience function', () => {
      const timelines = [createMockTimeline('1', '内科', false, new Date())];
      const result = generateMonthlyReport(timelines, { outputDir: testOutputDir, format: 'json' });
      expect(result.success).toBe(true);
    });

    it('should generate custom report with convenience function', () => {
      const start = dayjs('2024-01-01').toDate();
      const end = dayjs('2024-01-31').toDate();
      const timelines = [createMockTimeline('1', '内科', false, dayjs('2024-01-15').toDate())];
      const result = generateCustomReport(timelines, start, end, { outputDir: testOutputDir, format: 'json' });
      expect(result.success).toBe(true);
    });
  });

  describe('HTML report features', () => {
    it('should generate HTML with proper structure', () => {
      const generator = new ReportGenerator({ outputDir: testOutputDir, format: 'html' });
      const timelines = [createMockTimeline('1', '内科', false, new Date())];

      const result = generator.generateDailyReport(timelines);
      const content = fs.readFileSync(result.outputPath, 'utf-8');

      expect(content).toContain('<html');
      expect(content).toContain('</html>');
      expect(content).toContain('<head>');
      expect(content).toContain('<body>');
    });

    it('should include CSS styles in HTML', () => {
      const generator = new ReportGenerator({ outputDir: testOutputDir, format: 'html' });
      const timelines = [createMockTimeline('1', '内科', false, new Date())];

      const result = generator.generateDailyReport(timelines);
      const content = fs.readFileSync(result.outputPath, 'utf-8');

      expect(content).toContain('<style>');
      expect(content).toContain('.stat-card');
      expect(content).toContain('.data-table');
    });

    it('should include all sections in HTML', () => {
      const generator = new ReportGenerator({ outputDir: testOutputDir, format: 'html' });
      const timelines = [
        createMockTimeline('1', '内科', true, new Date()),
        createMockTimeline('2', '外科', false, new Date())
      ];

      const result = generator.generateDailyReport(timelines);
      const content = fs.readFileSync(result.outputPath, 'utf-8');

      expect(content).toContain('概览');
      expect(content).toContain('各环节耗时统计');
      expect(content).toContain('超时分布');
      expect(content).toContain('时段分布');
    });
  });

  describe('Excel report features', () => {
    it('should generate Excel with multiple sheets', () => {
      const generator = new ReportGenerator({ outputDir: testOutputDir, format: 'xlsx' });
      const timelines = [
        createMockTimeline('1', '内科', true, new Date()),
        createMockTimeline('2', '外科', false, new Date())
      ];

      const result = generator.generateDailyReport(timelines);

      expect(result.success).toBe(true);
      // 验证文件大小合理（Excel 文件应该有一定大小）
      const stats = fs.statSync(result.outputPath);
      expect(stats.size).toBeGreaterThan(1000);
    });
  });
});
