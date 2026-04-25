/**
 * JSON 解析器单元测试
 */

import { JsonParser, parseJsonString, parseJsonFile } from '../src/parsers/json-parser';
import { CriticalValueStatus } from '../src/types';
import * as fs from 'fs';
import * as path from 'path';

// 测试数据目录
const testDataDir = path.join(__dirname, 'test-data');

// 确保测试数据目录存在
beforeAll(() => {
  if (!fs.existsSync(testDataDir)) {
    fs.mkdirSync(testDataDir, { recursive: true });
  }
});

// 清理测试数据
afterAll(() => {
  if (fs.existsSync(testDataDir)) {
    fs.rmSync(testDataDir, { recursive: true, force: true });
  }
});

describe('JsonParser', () => {
  describe('parseString', () => {
    it('应该正确解析标准 JSON 数据', () => {
      const jsonContent = JSON.stringify([
        {
          id: 'CV001',
          patient_id: 'P001',
          patient_name: '张三',
          test_code: 'K',
          test_name: '钾',
          result_value: 6.5,
          unit: 'mmol/L',
          reference_low: 3.5,
          reference_high: 5.5,
          critical_type: 'high',
          specimen_id: 'S001',
          department_code: 'ICU',
          department_name: '重症监护室',
          ward_code: 'ICU01',
          ward_name: 'ICU一区',
          bed_no: '01',
          issued_at: '2024-01-15 08:30:00',
          status: 'issued'
        }
      ]);

      const result = parseJsonString(jsonContent);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data[0].id).toBe('CV001');
      expect(result.data[0].patientName).toBe('张三');
      expect(result.data[0].testName).toBe('钾');
      expect(result.data[0].resultValue).toBe(6.5);
      expect(result.data[0].criticalType).toBe('high');
      expect(result.data[0].status).toBe(CriticalValueStatus.ISSUED);
    });

    it('应该正确解析多条记录', () => {
      const jsonContent = JSON.stringify([
        {
          id: 'CV001',
          patient_id: 'P001',
          patient_name: '张三',
          test_code: 'K',
          test_name: '钾',
          result_value: 6.5,
          critical_type: 'high',
          specimen_id: 'S001',
          department_code: 'ICU',
          department_name: '重症监护室',
          issued_at: '2024-01-15 08:30:00',
          status: 'issued'
        },
        {
          id: 'CV002',
          patient_id: 'P002',
          patient_name: '李四',
          test_code: 'NA',
          test_name: '钠',
          result_value: 125,
          critical_type: 'low',
          specimen_id: 'S002',
          department_code: 'ER',
          department_name: '急诊科',
          issued_at: '2024-01-15 09:00:00',
          status: 'received'
        }
      ]);

      const result = parseJsonString(jsonContent);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data[0].patientName).toBe('张三');
      expect(result.data[1].patientName).toBe('李四');
      expect(result.data[1].criticalType).toBe('low');
    });

    it('应该正确解析中文危急值类型', () => {
      const jsonContent = JSON.stringify([
        {
          id: 'CV001',
          patient_id: 'P001',
          patient_name: '张三',
          test_code: 'K',
          test_name: '钾',
          result_value: 2.5,
          critical_type: '低',
          specimen_id: 'S001',
          department_code: 'ICU',
          department_name: '重症监护室',
          issued_at: '2024-01-15 08:30:00',
          status: '已发出'
        }
      ]);

      const result = parseJsonString(jsonContent);

      expect(result.success).toBe(true);
      expect(result.data[0].criticalType).toBe('low');
      expect(result.data[0].status).toBe(CriticalValueStatus.ISSUED);
    });

    it('应该正确解析中文状态', () => {
      const jsonContent = JSON.stringify([
        {
          id: 'CV001',
          patient_id: 'P001',
          patient_name: '张三',
          test_code: 'K',
          test_name: '钾',
          result_value: 6.5,
          critical_type: 'high',
          specimen_id: 'S001',
          department_code: 'ICU',
          department_name: '重症监护室',
          issued_at: '2024-01-15 08:30:00',
          received_at: '2024-01-15 08:35:00',
          viewed_at: '2024-01-15 08:40:00',
          confirmed_at: '2024-01-15 08:45:00',
          status: '已确认'
        }
      ]);

      const result = parseJsonString(jsonContent);

      expect(result.success).toBe(true);
      expect(result.data[0].status).toBe(CriticalValueStatus.CONFIRMED);
      expect(result.data[0].receivedAt).toBeInstanceOf(Date);
      expect(result.data[0].viewedAt).toBeInstanceOf(Date);
      expect(result.data[0].confirmedAt).toBeInstanceOf(Date);
    });

    it('应该正确解析多种日期格式', () => {
      const testCases = [
        { date: '2024-01-15 08:30:00', desc: '标准格式' },
        { date: '2024/01/15 08:30:00', desc: '斜线格式' },
        { date: '2024-01-15T08:30:00', desc: 'ISO 格式' },
        { date: '2024-01-15', desc: '仅日期' }
      ];

      for (const tc of testCases) {
        const jsonContent = JSON.stringify([
          {
            id: 'CV001',
            patient_id: 'P001',
            patient_name: '张三',
            test_code: 'K',
            test_name: '钾',
            result_value: 6.5,
            critical_type: 'high',
            specimen_id: 'S001',
            department_code: 'ICU',
            department_name: '重症监护室',
            issued_at: tc.date,
            status: 'issued'
          }
        ]);

        const result = parseJsonString(jsonContent);
        expect(result.success).toBe(true);
        expect(result.data[0].issuedAt).toBeInstanceOf(Date);
      }
    });

    it('应该正确解析数字时间戳', () => {
      const timestamp = 1705288200000; // 2024-01-15 01:30:00 UTC
      const jsonContent = JSON.stringify([
        {
          id: 'CV001',
          patient_id: 'P001',
          patient_name: '张三',
          test_code: 'K',
          test_name: '钾',
          result_value: 6.5,
          critical_type: 'high',
          specimen_id: 'S001',
          department_code: 'ICU',
          department_name: '重症监护室',
          issued_at: timestamp,
          status: 'issued'
        }
      ]);

      const result = parseJsonString(jsonContent);

      expect(result.success).toBe(true);
      expect(result.data[0].issuedAt).toBeInstanceOf(Date);
    });

    it('应该正确处理空数组', () => {
      const result = parseJsonString('[]');

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(0);
      expect(result.warnings).toContain('JSON 内容为空或无有效数据');
    });

    it('应该正确处理空对象', () => {
      const result = parseJsonString('{}');

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(0);
    });

    it('应该正确处理带 data 字段的对象', () => {
      const jsonContent = JSON.stringify({
        data: [
          {
            id: 'CV001',
            patient_id: 'P001',
            patient_name: '张三',
            test_code: 'K',
            test_name: '钾',
            result_value: 6.5,
            critical_type: 'high',
            specimen_id: 'S001',
            department_code: 'ICU',
            department_name: '重症监护室',
            issued_at: '2024-01-15 08:30:00',
            status: 'issued'
          }
        ]
      });

      const result = parseJsonString(jsonContent);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
    });

    it('应该正确处理缺失字段', () => {
      const jsonContent = JSON.stringify([
        {
          id: 'CV001',
          patient_id: 'P001',
          patient_name: '张三',
          test_code: 'K',
          test_name: '钾',
          critical_type: 'high',
          specimen_id: 'S001',
          department_code: 'ICU',
          department_name: '重症监护室',
          issued_at: '2024-01-15 08:30:00',
          status: 'issued'
          // 缺少 result_value
        }
      ]);

      const result = parseJsonString(jsonContent);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data[0].resultValue).toBe('');
    });

    it('应该正确处理无效 JSON', () => {
      const result = parseJsonString('invalid json');

      expect(result.success).toBe(false);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0].message).toContain('JSON 解析失败');
    });

    it('应该正确处理缺失必填字段', () => {
      const jsonContent = JSON.stringify([
        {
          id: 'CV001',
          patient_id: 'P001',
          // 缺少 patient_name
          test_code: 'K',
          test_name: '钾',
          critical_type: 'high',
          specimen_id: 'S001',
          department_code: 'ICU',
          department_name: '重症监护室',
          issued_at: '2024-01-15 08:30:00',
          status: 'issued'
        }
      ]);

      const result = parseJsonString(jsonContent);

      expect(result.success).toBe(false);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0].message).toContain('必填字段');
    });

    it('应该正确保留原始数据', () => {
      const jsonContent = JSON.stringify([
        {
          id: 'CV001',
          patient_id: 'P001',
          patient_name: '张三',
          test_code: 'K',
          test_name: '钾',
          result_value: 6.5,
          critical_type: 'high',
          specimen_id: 'S001',
          department_code: 'ICU',
          department_name: '重症监护室',
          issued_at: '2024-01-15 08:30:00',
          status: 'issued',
          custom_field: 'custom_value'
        }
      ]);

      const result = parseJsonString(jsonContent);

      expect(result.success).toBe(true);
      expect(result.data[0].raw).toBeDefined();
      expect(result.data[0].raw?.custom_field).toBe('custom_value');
    });
  });

  describe('parseFile', () => {
    it('应该正确读取并解析 JSON 文件', () => {
      const filePath = path.join(testDataDir, 'test.json');
      const jsonContent = JSON.stringify([
        {
          id: 'CV001',
          patient_id: 'P001',
          patient_name: '张三',
          test_code: 'K',
          test_name: '钾',
          result_value: 6.5,
          critical_type: 'high',
          specimen_id: 'S001',
          department_code: 'ICU',
          department_name: '重症监护室',
          issued_at: '2024-01-15 08:30:00',
          status: 'issued'
        }
      ]);

      fs.writeFileSync(filePath, jsonContent);
      const result = parseJsonFile(filePath);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data[0].patientName).toBe('张三');
    });

    it('应该正确处理文件不存在', () => {
      const result = parseJsonFile('/nonexistent/path/file.json');

      expect(result.success).toBe(false);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0].message).toContain('文件不存在');
    });
  });

  describe('配置', () => {
    it('应该正确使用自定义字段映射', () => {
      const parser = new JsonParser({
        fieldMapping: {
          id: 'cv_id',
          patientId: 'pid',
          patientName: 'pname',
          testCode: 'code',
          testName: 'name',
          resultValue: 'value',
          criticalType: 'type',
          specimenId: 'sid',
          departmentCode: 'dept',
          departmentName: 'dept_name',
          issuedAt: 'time',
          status: 'state'
        }
      });

      const jsonContent = JSON.stringify([
        {
          cv_id: 'CV001',
          pid: 'P001',
          pname: '张三',
          code: 'K',
          name: '钾',
          value: 6.5,
          type: 'high',
          sid: 'S001',
          dept: 'ICU',
          dept_name: '重症监护室',
          time: '2024-01-15 08:30:00',
          state: 'issued'
        }
      ]);

      const result = parser.parseString(jsonContent);

      expect(result.success).toBe(true);
      expect(result.data[0].id).toBe('CV001');
      expect(result.data[0].patientName).toBe('张三');
    });

    it('应该正确使用自定义数据路径', () => {
      const parser = new JsonParser({
        dataPath: '$.records'
      });

      const jsonContent = JSON.stringify({
        records: [
          {
            id: 'CV001',
            patient_id: 'P001',
            patient_name: '张三',
            test_code: 'K',
            test_name: '钾',
            result_value: 6.5,
            critical_type: 'high',
            specimen_id: 'S001',
            department_code: 'ICU',
            department_name: '重症监护室',
            issued_at: '2024-01-15 08:30:00',
            status: 'issued'
          }
        ]
      });

      const result = parser.parseString(jsonContent);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
    });
  });

  describe('统计信息', () => {
    it('应该正确计算解析统计', () => {
      const jsonContent = JSON.stringify([
        {
          id: 'CV001',
          patient_id: 'P001',
          patient_name: '张三',
          test_code: 'K',
          test_name: '钾',
          result_value: 6.5,
          critical_type: 'high',
          specimen_id: 'S001',
          department_code: 'ICU',
          department_name: '重症监护室',
          issued_at: '2024-01-15 08:30:00',
          status: 'issued'
        },
        {
          id: 'CV002',
          patient_id: 'P002',
          patient_name: '李四',
          test_code: 'NA',
          test_name: '钠',
          result_value: 125,
          critical_type: 'low',
          specimen_id: 'S002',
          department_code: 'ER',
          department_name: '急诊科',
          issued_at: '2024-01-15 09:00:00',
          status: 'received'
        }
      ]);

      const result = parseJsonString(jsonContent);

      expect(result.stats.total).toBe(2);
      expect(result.stats.successCount).toBe(2);
      expect(result.stats.failCount).toBe(0);
      expect(result.stats.duration).toBeGreaterThanOrEqual(0);
    });
  });

  describe('方法', () => {
    it('setFieldMapping 应该正确更新字段映射', () => {
      const parser = new JsonParser();
      parser.setFieldMapping({
        patientName: 'name_cn'
      });

      const jsonContent = JSON.stringify([
        {
          id: 'CV001',
          patient_id: 'P001',
          name_cn: '张三',
          test_code: 'K',
          test_name: '钾',
          result_value: 6.5,
          critical_type: 'high',
          specimen_id: 'S001',
          department_code: 'ICU',
          department_name: '重症监护室',
          issued_at: '2024-01-15 08:30:00',
          status: 'issued'
        }
      ]);

      const result = parser.parseString(jsonContent);

      expect(result.success).toBe(true);
      expect(result.data[0].patientName).toBe('张三');
    });

    it('setDateFormat 应该正确更新日期格式', () => {
      const parser = new JsonParser();
      parser.setDateFormat('YYYY/MM/DD HH:mm:ss');

      const jsonContent = JSON.stringify([
        {
          id: 'CV001',
          patient_id: 'P001',
          patient_name: '张三',
          test_code: 'K',
          test_name: '钾',
          result_value: 6.5,
          critical_type: 'high',
          specimen_id: 'S001',
          department_code: 'ICU',
          department_name: '重症监护室',
          issued_at: '2024/01/15 08:30:00',
          status: 'issued'
        }
      ]);

      const result = parser.parseString(jsonContent);

      expect(result.success).toBe(true);
      expect(result.data[0].issuedAt).toBeInstanceOf(Date);
    });

    it('setDataPath 应该正确更新数据路径', () => {
      const parser = new JsonParser();
      parser.setDataPath('$.items');

      const jsonContent = JSON.stringify({
        items: [
          {
            id: 'CV001',
            patient_id: 'P001',
            patient_name: '张三',
            test_code: 'K',
            test_name: '钾',
            result_value: 6.5,
            critical_type: 'high',
            specimen_id: 'S001',
            department_code: 'ICU',
            department_name: '重症监护室',
            issued_at: '2024-01-15 08:30:00',
            status: 'issued'
          }
        ]
      });

      const result = parser.parseString(jsonContent);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
    });
  });
});
