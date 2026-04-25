/**
 * 解析器工厂单元测试
 */

import {
  ParserFactory,
  ParserType,
  getParserFactory,
  resetParserFactory,
  parseString,
  CsvParser,
  JsonParser,
  DbParser
} from '../src/parsers/index';

describe('ParserFactory', () => {
  let factory: ParserFactory;

  beforeEach(() => {
    resetParserFactory();
    factory = new ParserFactory();
  });

  describe('register', () => {
    it('应该成功注册解析器', () => {
      expect(factory.has(ParserType.CSV)).toBe(true);
      expect(factory.has(ParserType.JSON)).toBe(true);
      expect(factory.has(ParserType.DB)).toBe(true);
    });

    it('应该返回已注册的解析器类型列表', () => {
      const types = factory.getRegisteredTypes();
      expect(types).toContain(ParserType.CSV);
      expect(types).toContain(ParserType.JSON);
      expect(types).toContain(ParserType.DB);
    });
  });

  describe('unregister', () => {
    it('应该成功注销解析器', () => {
      const result = factory.unregister(ParserType.CSV);
      expect(result).toBe(true);
      expect(factory.has(ParserType.CSV)).toBe(false);
    });

    it('注销不存在的解析器应返回 false', () => {
      const result = factory.unregister('nonexistent');
      expect(result).toBe(false);
    });
  });

  describe('createParser', () => {
    it('应该创建 CSV 解析器', () => {
      const parser = factory.createParser<CsvParser>(ParserType.CSV);
      expect(parser).toBeInstanceOf(CsvParser);
    });

    it('应该创建 JSON 解析器', () => {
      const parser = factory.createParser<JsonParser>(ParserType.JSON);
      expect(parser).toBeInstanceOf(JsonParser);
    });

    it('应该创建数据库解析器', () => {
      const parser = factory.createParser<DbParser>(ParserType.DB);
      expect(parser).toBeInstanceOf(DbParser);
    });

    it('创建未注册的解析器应抛出错误', () => {
      expect(() => factory.createParser('nonexistent')).toThrow('未注册的解析器类型');
    });
  });

  describe('createCsvParser', () => {
    it('应该创建带默认配置的 CSV 解析器', () => {
      const parser = factory.createCsvParser();
      expect(parser).toBeInstanceOf(CsvParser);
    });

    it('应该创建带自定义配置的 CSV 解析器', () => {
      const parser = factory.createCsvParser({ delimiter: ';', hasHeader: false });
      expect(parser).toBeInstanceOf(CsvParser);
    });
  });

  describe('createJsonParser', () => {
    it('应该创建带默认配置的 JSON 解析器', () => {
      const parser = factory.createJsonParser();
      expect(parser).toBeInstanceOf(JsonParser);
    });

    it('应该创建带自定义配置的 JSON 解析器', () => {
      const parser = factory.createJsonParser({ dataPath: '$.data' });
      expect(parser).toBeInstanceOf(JsonParser);
    });
  });

  describe('createDbParser', () => {
    it('应该创建带默认配置的数据库解析器', () => {
      const parser = factory.createDbParser();
      expect(parser).toBeInstanceOf(DbParser);
    });

    it('应该创建带自定义配置的数据库解析器', () => {
      const parser = factory.createDbParser({ type: 'mysql' });
      expect(parser).toBeInstanceOf(DbParser);
    });
  });

  describe('createParserFromFile', () => {
    it('应该根据 .csv 扩展名创建 CSV 解析器', () => {
      const parser = factory.createParserFromFile('test.csv');
      expect(parser).toBeInstanceOf(CsvParser);
    });

    it('应该根据 .json 扩展名创建 JSON 解析器', () => {
      const parser = factory.createParserFromFile('test.json');
      expect(parser).toBeInstanceOf(JsonParser);
    });

    it('不支持的文件类型应抛出错误', () => {
      expect(() => factory.createParserFromFile('test.xml')).toThrow('不支持的文件类型');
    });
  });

  describe('createParserFromConfig', () => {
    it('应该根据配置创建 CSV 解析器', () => {
      const parser = factory.createParserFromConfig({
        defaultType: 'csv',
        csv: { delimiter: ',', hasHeader: true, encoding: 'utf-8', dateFormat: 'YYYY-MM-DD', fieldMapping: {} }
      });
      expect(parser).toBeInstanceOf(CsvParser);
    });

    it('应该根据配置创建 JSON 解析器', () => {
      const parser = factory.createParserFromConfig({
        defaultType: 'json',
        json: { dataPath: '$', dateFormat: 'YYYY-MM-DD', fieldMapping: {} }
      });
      expect(parser).toBeInstanceOf(JsonParser);
    });

    it('应该根据配置创建数据库解析器', () => {
      const parser = factory.createParserFromConfig({
        defaultType: 'db',
        db: { type: 'sqlite', connection: { database: 'test' }, query: 'SELECT 1', fieldMapping: {} }
      });
      expect(parser).toBeInstanceOf(DbParser);
    });
  });

  describe('parseString', () => {
    it('应该自动检测并解析 JSON 内容', () => {
      const jsonContent = JSON.stringify([
        {
          id: 'CV001',
          patient_id: 'P001',
          patient_name: '张三',
          test_code: 'K',
          test_name: '钾',
          result_value: '6.5',
          critical_type: 'high',
          issued_at: '2024-01-01 10:00:00',
          status: 'issued'
        }
      ]);

      const result = factory.parseString(jsonContent);
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data[0].id).toBe('CV001');
    });

    it('应该自动检测并解析 CSV 内容', () => {
      const csvContent = `id,patient_id,patient_name,test_code,test_name,result_value,critical_type,issued_at,status
CV001,P001,张三,K,钾,6.5,high,2024-01-01 10:00:00,issued`;

      const result = factory.parseString(csvContent);
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data[0].id).toBe('CV001');
    });

    it('使用指定类型解析', () => {
      const jsonContent = JSON.stringify([
        {
          id: 'CV001',
          patient_id: 'P001',
          patient_name: '张三',
          test_code: 'K',
          test_name: '钾',
          result_value: '6.5',
          critical_type: 'high',
          issued_at: '2024-01-01 10:00:00',
          status: 'issued'
        }
      ]);

      const result = factory.parseString(jsonContent, ParserType.JSON);
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
    });

    it('无法检测类型时应返回错误', () => {
      const result = factory.parseString('invalid content');
      expect(result.success).toBe(false);
      expect(result.errors[0].message).toBe('无法自动检测内容类型');
    });
  });

  describe('getFileExtension', () => {
    it('应该正确获取文件扩展名', () => {
      // 通过 createParserFromFile 间接测试
      expect(() => factory.createParserFromFile('test.csv')).not.toThrow();
      expect(() => factory.createParserFromFile('test.json')).not.toThrow();
    });

    it('应该处理无扩展名的文件', () => {
      expect(() => factory.createParserFromFile('test')).toThrow('不支持的文件类型');
    });
  });

  describe('detectContentType', () => {
    it('应该检测 JSON 对象', () => {
      const result = factory.parseString('{"key": "value"}');
      // JSON 对象会被检测为 JSON 类型，但解析会失败因为缺少必需字段
      // 或者返回空数据
      expect(result.data.length).toBe(0);
    });

    it('应该检测 JSON 数组格式', () => {
      // 简单数组会被检测为 JSON，但解析会失败因为缺少必需字段
      const result = factory.parseString('[1, 2, 3]');
      expect(result.errors.length).toBeGreaterThan(0);
    });

    it('应该检测 CSV 格式', () => {
      // 简单 CSV 会被检测为 CSV 类型，但解析会失败因为缺少必需字段
      const result = factory.parseString('a,b,c\n1,2,3');
      expect(result.errors.length).toBeGreaterThan(0);
    });
  });
});

describe('getParserFactory', () => {
  it('应该返回单例实例', () => {
    resetParserFactory();
    const factory1 = getParserFactory();
    const factory2 = getParserFactory();
    expect(factory1).toBe(factory2);
  });
});

describe('便捷函数', () => {
  beforeEach(() => {
    resetParserFactory();
  });

  describe('parseString', () => {
    it('应该解析 JSON 字符串', () => {
      const jsonContent = JSON.stringify([
        {
          id: 'CV001',
          patient_id: 'P001',
          patient_name: '张三',
          test_code: 'K',
          test_name: '钾',
          result_value: '6.5',
          critical_type: 'high',
          issued_at: '2024-01-01 10:00:00',
          status: 'issued'
        }
      ]);

      const result = parseString(jsonContent);
      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
    });
  });
});

describe('解析器工厂与解析器集成', () => {
  let factory: ParserFactory;

  beforeEach(() => {
    resetParserFactory();
    factory = new ParserFactory();
  });

  it('CSV 解析器应该能正确解析数据', () => {
    const csvContent = `id,patient_id,patient_name,test_code,test_name,result_value,critical_type,issued_at,status
CV001,P001,张三,K,钾,6.5,high,2024-01-01 10:00:00,issued
CV002,P002,李四,Na,钠,125,low,2024-01-01 11:00:00,received`;

    const result = factory.parseString(csvContent, ParserType.CSV);
    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(2);
    expect(result.data[0].id).toBe('CV001');
    expect(result.data[1].id).toBe('CV002');
  });

  it('JSON 解析器应该能正确解析数据', () => {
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
          issued_at: '2024-01-01 10:00:00',
          status: 'issued'
        }
      ]
    });

    const result = factory.parseString(jsonContent, ParserType.JSON);
    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(1);
    expect(result.data[0].resultValue).toBe(6.5);
  });

  it('应该支持自定义字段映射', () => {
    const csvContent = `cv_id,p_id,p_name,item_code,item_name,value,type,issue_time,state
CV001,P001,张三,K,钾,6.5,high,2024-01-01 10:00:00,issued`;

    const result = factory.parseString(csvContent, ParserType.CSV, {
      fieldMapping: {
        id: 'cv_id',
        patientId: 'p_id',
        patientName: 'p_name',
        testCode: 'item_code',
        testName: 'item_name',
        resultValue: 'value',
        criticalType: 'type',
        issuedAt: 'issue_time',
        status: 'state'
      }
    });

    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(1);
    expect(result.data[0].id).toBe('CV001');
  });
});
