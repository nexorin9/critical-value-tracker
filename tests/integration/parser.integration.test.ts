/**
 * 解析器集成测试
 * 测试解析器工厂、CSV/JSON 解析器的完整流程
 */

import * as fs from 'fs';
import * as path from 'path';
import {
  ParserFactory,
  ParserType,
  parseFile,
  parseString,
  getParserFactory,
  resetParserFactory
} from '../../src/parsers';

describe('Parser Integration Tests', () => {
  const testDataDir = path.join(__dirname, '../../data');
  let factory: ParserFactory;

  beforeEach(() => {
    resetParserFactory();
    factory = getParserFactory();
  });

  describe('CSV Parser Integration', () => {
    const sampleCsvPath = path.join(testDataDir, 'sample-lis.csv');

    it('should parse sample CSV file successfully', () => {
      if (!fs.existsSync(sampleCsvPath)) {
        console.log('Sample CSV file not found, skipping test');
        return;
      }

      const result = parseFile(sampleCsvPath);

      expect(result.success).toBe(true);
      expect(result.data.length).toBeGreaterThan(0);
      expect(result.errors.length).toBe(0);
    });

    it('should parse CSV with custom config', () => {
      if (!fs.existsSync(sampleCsvPath)) {
        console.log('Sample CSV file not found, skipping test');
        return;
      }

      const result = factory.parseFile(sampleCsvPath, {
        delimiter: ',',
        hasHeader: true,
        encoding: 'utf-8'
      });

      expect(result.success).toBe(true);
      expect(result.stats.total).toBeGreaterThan(0);
      expect(result.stats.successCount).toBe(result.stats.total);
    });

    it('should correctly map CSV fields to CriticalValue', () => {
      if (!fs.existsSync(sampleCsvPath)) {
        console.log('Sample CSV file not found, skipping test');
        return;
      }

      const result = parseFile(sampleCsvPath);
      const firstRecord = result.data[0];

      expect(firstRecord).toBeDefined();
      expect(firstRecord.id).toBeDefined();
      expect(firstRecord.patientId).toBeDefined();
      expect(firstRecord.patientName).toBeDefined();
      expect(firstRecord.testName).toBeDefined();
      expect(firstRecord.resultValue).toBeDefined();
      expect(firstRecord.issuedAt).toBeInstanceOf(Date);
    });
  });

  describe('JSON Parser Integration', () => {
    it('should parse JSON string successfully', () => {
      const jsonData = JSON.stringify([
        {
          id: 'CV001',
          patient_id: 'P001',
          patient_name: '张三',
          test_code: 'K',
          test_name: '血钾',
          result_value: '6.5',
          unit: 'mmol/L',
          critical_type: 'high',
          specimen_id: 'S001',
          department_code: 'D001',
          department_name: '内科',
          issued_at: '2026-04-25T10:00:00',
          status: 'issued'
        }
      ]);

      const parser = factory.createJsonParser();
      const result = parser.parseString(jsonData);

      expect(result.success).toBe(true);
      expect(result.data.length).toBe(1);
      expect(result.data[0].patientName).toBe('张三');
    });

    it('should parse JSON with data wrapper', () => {
      const jsonData = JSON.stringify({
        data: [
          {
            id: 'CV001',
            patient_id: 'P001',
            patient_name: '李四',
            test_code: 'NA',
            test_name: '血钠',
            result_value: '120',
            unit: 'mmol/L',
            critical_type: 'low',
            specimen_id: 'S002',
            department_code: 'D002',
            department_name: '外科',
            issued_at: '2026-04-25T11:00:00',
            status: 'received'
          }
        ]
      });

      const parser = factory.createJsonParser();
      const result = parser.parseString(jsonData);

      expect(result.success).toBe(true);
      expect(result.data.length).toBe(1);
      expect(result.data[0].patientName).toBe('李四');
    });
  });

  describe('Parser Factory Integration', () => {
    it('should create CSV parser from factory', () => {
      const parser = factory.createCsvParser({
        delimiter: ',',
        hasHeader: true
      });

      expect(parser).toBeDefined();
    });

    it('should create JSON parser from factory', () => {
      const parser = factory.createJsonParser({
        dataPath: '$'
      });

      expect(parser).toBeDefined();
    });

    it('should list registered parsers', () => {
      const types = factory.getRegisteredTypes();

      expect(types).toContain(ParserType.CSV);
      expect(types).toContain(ParserType.JSON);
      expect(types).toContain(ParserType.DB);
    });

    it('should throw error for unsupported file type', () => {
      expect(() => {
        factory.createParserFromFile('test.xyz');
      }).toThrow('不支持的文件类型');
    });
  });

  describe('Error Handling Integration', () => {
    it('should handle invalid JSON gracefully', () => {
      const result = parseString('not a valid json', 'json');

      expect(result.success).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
    });

    it('should handle empty content', () => {
      const result = parseString('');

      expect(result.success).toBe(false);
    });
  });

  describe('Statistics Integration', () => {
    it('should provide parsing statistics', () => {
      const jsonData = JSON.stringify([
        {
          id: 'CV001',
          patient_id: 'P001',
          patient_name: '测试1',
          test_code: 'K',
          test_name: '血钾',
          result_value: '6.5',
          unit: 'mmol/L',
          critical_type: 'high',
          specimen_id: 'S001',
          department_code: 'D001',
          department_name: '内科',
          issued_at: '2026-04-25T10:00:00',
          status: 'issued'
        },
        {
          id: 'CV002',
          patient_id: 'P002',
          patient_name: '测试2',
          test_code: 'NA',
          test_name: '血钠',
          result_value: '120',
          unit: 'mmol/L',
          critical_type: 'low',
          specimen_id: 'S002',
          department_code: 'D002',
          department_name: '外科',
          issued_at: '2026-04-25T11:00:00',
          status: 'received'
        }
      ]);

      const parser = factory.createJsonParser();
      const result = parser.parseString(jsonData);

      expect(result.stats.total).toBe(2);
      expect(result.stats.successCount).toBe(2);
      expect(result.stats.failCount).toBe(0);
      expect(result.stats.duration).toBeGreaterThanOrEqual(0);
    });
  });
});
