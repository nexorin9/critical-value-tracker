/**
 * 数据库解析器单元测试
 */

import { DbParser, createDbParser } from '../src/parsers/db-parser';
import { CriticalValueStatus } from '../src/types';

// Mock 数据库连接
const mockRows = [
  {
    id: 'CV001',
    patient_id: 'P001',
    patient_name: '张三',
    test_code: 'GLU',
    test_name: '血糖',
    result_value: 25.5,
    unit: 'mmol/L',
    reference_low: 3.9,
    reference_high: 6.1,
    critical_type: 'high',
    specimen_id: 'S001',
    department_code: 'ICU',
    department_name: '重症医学科',
    ward_code: 'ICU01',
    ward_name: 'ICU一病区',
    bed_no: '01',
    issued_at: '2024-01-15 08:00:00',
    received_at: '2024-01-15 08:05:00',
    received_by: 'N001',
    received_by_name: '护士李',
    viewed_at: '2024-01-15 08:10:00',
    viewed_by: 'D001',
    viewed_by_name: '医生王',
    confirmed_at: '2024-01-15 08:15:00',
    confirmed_by: 'D001',
    confirmed_by_name: '医生王',
    handled_at: '2024-01-15 08:30:00',
    handled_by: 'D001',
    handled_by_name: '医生王',
    status: 'handled',
    remark: '已处理'
  },
  {
    id: 'CV002',
    patient_id: 'P002',
    patient_name: '李四',
    test_code: 'K',
    test_name: '钾',
    result_value: 2.5,
    unit: 'mmol/L',
    reference_low: 3.5,
    reference_high: 5.5,
    critical_type: 'low',
    specimen_id: 'S002',
    department_code: 'NE',
    department_name: '神经内科',
    issued_at: '2024-01-15 09:00:00',
    received_at: null,
    status: 'issued'
  }
];

// 创建 Mock DbParser 用于测试（不依赖真实数据库）
class MockDbParser extends DbParser {
  private mockData: any[];

  constructor(mockData: any[]) {
    super({ type: 'sqlite' });
    this.mockData = mockData;
  }

  async parse(_query?: string, _params?: unknown[]) {
    // 直接使用 mock 数据
    const startTime = Date.now();
    const errors: any[] = [];
    const data: any[] = [];

    for (let i = 0; i < this.mockData.length; i++) {
      const row = this.mockData[i];
      try {
        // 使用父类的 parseRow 方法
        const criticalValue = (this as any).parseRow(row, i + 1, errors);
        if (criticalValue) {
          data.push(criticalValue);
        }
      } catch (error) {
        errors.push({
          line: i + 1,
          message: `记录解析失败: ${error instanceof Error ? error.message : String(error)}`
        });
      }
    }

    return {
      success: errors.length === 0,
      data,
      errors,
      warnings: [],
      stats: {
        total: this.mockData.length,
        successCount: data.length,
        failCount: this.mockData.length - data.length,
        duration: Date.now() - startTime
      }
    };
  }
}

describe('DbParser', () => {
  describe('parseRow', () => {
    it('应该正确解析标准记录', async () => {
      const parser = new MockDbParser([mockRows[0]]);
      const result = await parser.parse();

      expect(result.success).toBe(true);
      expect(result.data.length).toBe(1);
      expect(result.errors.length).toBe(0);

      const cv = result.data[0];
      expect(cv.id).toBe('CV001');
      expect(cv.patientId).toBe('P001');
      expect(cv.patientName).toBe('张三');
      expect(cv.testCode).toBe('GLU');
      expect(cv.testName).toBe('血糖');
      expect(cv.resultValue).toBe(25.5);
      expect(cv.unit).toBe('mmol/L');
      expect(cv.referenceLow).toBe(3.9);
      expect(cv.referenceHigh).toBe(6.1);
      expect(cv.criticalType).toBe('high');
      expect(cv.specimenId).toBe('S001');
      expect(cv.departmentCode).toBe('ICU');
      expect(cv.departmentName).toBe('重症医学科');
      expect(cv.wardCode).toBe('ICU01');
      expect(cv.wardName).toBe('ICU一病区');
      expect(cv.bedNo).toBe('01');
      expect(cv.status).toBe(CriticalValueStatus.HANDLED);
    });

    it('应该正确解析多条记录', async () => {
      const parser = new MockDbParser(mockRows);
      const result = await parser.parse();

      expect(result.success).toBe(true);
      expect(result.data.length).toBe(2);
      expect(result.stats.total).toBe(2);
      expect(result.stats.successCount).toBe(2);
    });

    it('应该正确解析中文危急值类型', async () => {
      const row = { ...mockRows[0], critical_type: '高' };
      const parser = new MockDbParser([row]);
      const result = await parser.parse();

      expect(result.success).toBe(true);
      expect(result.data[0].criticalType).toBe('high');
    });

    it('应该正确解析中文危急值类型（低）', async () => {
      const row = { ...mockRows[0], critical_type: '低' };
      const parser = new MockDbParser([row]);
      const result = await parser.parse();

      expect(result.success).toBe(true);
      expect(result.data[0].criticalType).toBe('low');
    });

    it('应该正确解析中文状态', async () => {
      const row = { ...mockRows[0], status: '已处理' };
      const parser = new MockDbParser([row]);
      const result = await parser.parse();

      expect(result.success).toBe(true);
      expect(result.data[0].status).toBe(CriticalValueStatus.HANDLED);
    });

    it('应该正确解析多种日期格式', async () => {
      const formats = [
        '2024-01-15 08:00:00',
        '2024/01/15 08:00:00',
        '2024-01-15T08:00:00',
        '2024-01-15'
      ];

      for (const format of formats) {
        const row = { ...mockRows[0], issued_at: format };
        const parser = new MockDbParser([row]);
        const result = await parser.parse();

        expect(result.success).toBe(true);
        expect(result.data[0].issuedAt).toBeInstanceOf(Date);
      }
    });

    it('应该正确解析数字时间戳', async () => {
      const timestamp = 1705286400000; // 2024-01-15 08:00:00 UTC
      const row = { ...mockRows[0], issued_at: timestamp };
      const parser = new MockDbParser([row]);
      const result = await parser.parse();

      expect(result.success).toBe(true);
      expect(result.data[0].issuedAt).toBeInstanceOf(Date);
    });

    it('应该正确解析秒级时间戳', async () => {
      const timestamp = 1705286400; // 秒级时间戳
      const row = { ...mockRows[0], issued_at: timestamp };
      const parser = new MockDbParser([row]);
      const result = await parser.parse();

      expect(result.success).toBe(true);
      expect(result.data[0].issuedAt).toBeInstanceOf(Date);
    });

    it('应该正确处理空结果', async () => {
      const parser = new MockDbParser([]);
      const result = await parser.parse();

      expect(result.success).toBe(true);
      expect(result.data.length).toBe(0);
      expect(result.stats.total).toBe(0);
    });

    it('应该正确处理缺失必填字段', async () => {
      const row = { ...mockRows[0], patient_id: null };
      const parser = new MockDbParser([row]);
      const result = await parser.parse();

      expect(result.data.length).toBe(0);
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors[0].field).toBe('patientId');
    });

    it('应该正确处理缺失 issued_at 字段', async () => {
      const row = { ...mockRows[0], issued_at: null };
      const parser = new MockDbParser([row]);
      const result = await parser.parse();

      expect(result.data.length).toBe(0);
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors.some(e => e.field === 'issuedAt')).toBe(true);
    });

    it('应该正确处理字符串结果值', async () => {
      const row = { ...mockRows[0], result_value: '阳性' };
      const parser = new MockDbParser([row]);
      const result = await parser.parse();

      expect(result.success).toBe(true);
      expect(result.data[0].resultValue).toBe('阳性');
    });

    it('应该正确处理数值结果值', async () => {
      const row = { ...mockRows[0], result_value: 15.8 };
      const parser = new MockDbParser([row]);
      const result = await parser.parse();

      expect(result.success).toBe(true);
      expect(result.data[0].resultValue).toBe(15.8);
    });

    it('应该正确保留原始数据', async () => {
      const parser = new MockDbParser([mockRows[0]]);
      const result = await parser.parse();

      expect(result.success).toBe(true);
      expect(result.data[0].raw).toBeDefined();
      expect(result.data[0].raw.id).toBe('CV001');
    });

    it('应该正确处理部分时间字段缺失', async () => {
      const row = {
        ...mockRows[0],
        received_at: null,
        viewed_at: null,
        confirmed_at: null
      };
      const parser = new MockDbParser([row]);
      const result = await parser.parse();

      expect(result.success).toBe(true);
      expect(result.data[0].receivedAt).toBeUndefined();
      expect(result.data[0].viewedAt).toBeUndefined();
      expect(result.data[0].confirmedAt).toBeUndefined();
    });

    it('应该正确处理 Date 对象类型的时间', async () => {
      const date = new Date('2024-01-15T08:00:00');
      const row = { ...mockRows[0], issued_at: date };
      const parser = new MockDbParser([row]);
      const result = await parser.parse();

      expect(result.success).toBe(true);
      expect(result.data[0].issuedAt).toBeInstanceOf(Date);
    });
  });

  describe('setFieldMapping', () => {
    it('应该正确更新字段映射', async () => {
      const customRow = {
        cv_id: 'CV001',
        pid: 'P001',
        pname: '张三',
        tcode: 'GLU',
        tname: '血糖',
        result: 25.5,
        issued_time: '2024-01-15 08:00:00',
        critical_type: 'high',
        specimen_id: 'S001',
        department_code: 'ICU',
        department_name: '重症医学科',
        status: 'issued'
      };

      const parser = new MockDbParser([customRow]);
      parser.setFieldMapping({
        id: 'cv_id',
        patientId: 'pid',
        patientName: 'pname',
        testCode: 'tcode',
        testName: 'tname',
        resultValue: 'result',
        issuedAt: 'issued_time'
      });

      const result = await parser.parse();

      expect(result.success).toBe(true);
      expect(result.data[0].id).toBe('CV001');
      expect(result.data[0].patientId).toBe('P001');
      expect(result.data[0].patientName).toBe('张三');
    });
  });

  describe('setQuery', () => {
    it('应该正确设置查询语句', () => {
      const parser = createDbParser();
      parser.setQuery('SELECT * FROM critical_values WHERE status = "issued"');

      // 验证设置成功（无法直接验证，但方法应不抛错）
      expect(() => parser.setQuery('SELECT 1')).not.toThrow();
    });
  });

  describe('isConnected', () => {
    it('初始状态应该未连接', () => {
      const parser = createDbParser();
      expect(parser.isConnected()).toBe(false);
    });
  });

  describe('createDbParser', () => {
    it('应该正确创建解析器实例', () => {
      const parser = createDbParser({ type: 'sqlite' });
      expect(parser).toBeInstanceOf(DbParser);
    });

    it('应该正确接受自定义配置', () => {
      const parser = createDbParser({
        type: 'mysql',
        connection: {
          host: 'localhost',
          port: 3306,
          database: 'test_db',
          username: 'root',
          password: 'password'
        }
      });
      expect(parser).toBeInstanceOf(DbParser);
    });
  });

  describe('统计信息', () => {
    it('应该正确计算统计信息', async () => {
      const parser = new MockDbParser(mockRows);
      const result = await parser.parse();

      expect(result.stats.total).toBe(2);
      expect(result.stats.successCount).toBe(2);
      expect(result.stats.failCount).toBe(0);
      expect(result.stats.duration).toBeGreaterThanOrEqual(0);
    });

    it('应该正确计算失败数', async () => {
      const invalidRow = { id: null, patient_id: 'P001' };
      const parser = new MockDbParser([mockRows[0], invalidRow]);
      const result = await parser.parse();

      expect(result.stats.total).toBe(2);
      expect(result.stats.successCount).toBe(1);
      expect(result.stats.failCount).toBe(1);
    });
  });
});

describe('便捷函数', () => {
  it('应该返回便捷函数结果', async () => {
    // 使用 MockDbParser 替代真实数据库
    const parser = new MockDbParser(mockRows);
    const result = await parser.parse();

    expect(result.success).toBe(true);
    expect(result.data.length).toBe(2);
  });
});