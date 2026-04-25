/**
 * CSV 解析器单元测试
 */

import * as fs from 'fs';
import * as path from 'path';
import { CsvParser, parseCsvFile, parseCsvString } from '../src/parsers/csv-parser';
import { CriticalValueStatus } from '../src/types';

// 测试数据目录
const testDataDir = path.join(__dirname, 'fixtures');

// 确保测试数据目录存在
beforeAll(() => {
  if (!fs.existsSync(testDataDir)) {
    fs.mkdirSync(testDataDir, { recursive: true });
  }
});

// 清理测试数据
afterAll(() => {
  if (fs.existsSync(testDataDir)) {
    const files = fs.readdirSync(testDataDir);
    files.forEach(file => {
      fs.unlinkSync(path.join(testDataDir, file));
    });
    fs.rmdirSync(testDataDir);
  }
});

describe('CsvParser', () => {
  describe('parseString', () => {
    it('应该正确解析标准 CSV 格式', () => {
      const csvContent = `id,patient_id,patient_name,test_code,test_name,result_value,unit,reference_low,reference_high,critical_type,specimen_id,department_code,department_name,ward_code,ward_name,bed_no,issued_at,received_at,received_by,received_by_name,viewed_at,viewed_by,viewed_by_name,confirmed_at,confirmed_by,confirmed_by_name,status,remark
CV001,P001,张三,K,钾,6.5,mmol/L,3.5,5.5,high,S001,DEPT001,内科,WARD001,一病区,01,2024-01-15 08:30:00,2024-01-15 08:35:00,N001,李护士,2024-01-15 08:40:00,D001,王医生,2024-01-15 08:45:00,D001,王医生,confirmed,已处理`;

      const result = parseCsvString(csvContent);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.stats.total).toBe(1);
      expect(result.stats.successCount).toBe(1);
      expect(result.stats.failCount).toBe(0);

      const cv = result.data[0];
      expect(cv.id).toBe('CV001');
      expect(cv.patientId).toBe('P001');
      expect(cv.patientName).toBe('张三');
      expect(cv.testCode).toBe('K');
      expect(cv.testName).toBe('钾');
      expect(cv.resultValue).toBe(6.5);
      expect(cv.unit).toBe('mmol/L');
      expect(cv.referenceLow).toBe(3.5);
      expect(cv.referenceHigh).toBe(5.5);
      expect(cv.criticalType).toBe('high');
      expect(cv.specimenId).toBe('S001');
      expect(cv.departmentCode).toBe('DEPT001');
      expect(cv.departmentName).toBe('内科');
      expect(cv.status).toBe(CriticalValueStatus.CONFIRMED);
    });

    it('应该正确解析多条记录', () => {
      const csvContent = `id,patient_id,patient_name,test_code,test_name,result_value,critical_type,specimen_id,department_code,department_name,issued_at,status
CV001,P001,张三,K,钾,6.5,high,S001,DEPT001,内科,2024-01-15 08:30:00,confirmed
CV002,P002,李四,Na,钠,125,low,S002,DEPT002,外科,2024-01-15 09:00:00,received
CV003,P003,王五,Glu,血糖,28,high,S003,DEPT001,内科,2024-01-15 09:30:00,issued`;

      const result = parseCsvString(csvContent);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(3);
      expect(result.stats.total).toBe(3);
      expect(result.stats.successCount).toBe(3);

      expect(result.data[0].patientName).toBe('张三');
      expect(result.data[0].criticalType).toBe('high');

      expect(result.data[1].patientName).toBe('李四');
      expect(result.data[1].criticalType).toBe('low');

      expect(result.data[2].patientName).toBe('王五');
      expect(result.data[2].criticalType).toBe('high');
    });

    it('应该正确处理中文危急值类型', () => {
      const csvContent = `id,patient_id,patient_name,test_code,test_name,result_value,critical_type,specimen_id,department_code,department_name,issued_at,status
CV001,P001,张三,K,钾,6.5,高,S001,DEPT001,内科,2024-01-15 08:30:00,issued
CV002,P002,李四,Na,钠,125,低,S002,DEPT002,外科,2024-01-15 09:00:00,issued`;

      const result = parseCsvString(csvContent);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data[0].criticalType).toBe('high');
      expect(result.data[1].criticalType).toBe('low');
    });

    it('应该正确处理中文状态', () => {
      const csvContent = `id,patient_id,patient_name,test_code,test_name,result_value,critical_type,specimen_id,department_code,department_name,issued_at,status
CV001,P001,张三,K,钾,6.5,high,S001,DEPT001,内科,2024-01-15 08:30:00,已确认
CV002,P002,李四,Na,钠,125,low,S002,DEPT002,外科,2024-01-15 09:00:00,已接收`;

      const result = parseCsvString(csvContent);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data[0].status).toBe(CriticalValueStatus.CONFIRMED);
      expect(result.data[1].status).toBe(CriticalValueStatus.RECEIVED);
    });

    it('应该正确处理多种日期格式', () => {
      const csvContent = `id,patient_id,patient_name,test_code,test_name,result_value,critical_type,specimen_id,department_code,department_name,issued_at,status
CV001,P001,张三,K,钾,6.5,high,S001,DEPT001,内科,2024/01/15 08:30:00,issued
CV002,P002,李四,Na,钠,125,low,S002,DEPT002,外科,2024-01-15T09:00:00,issued`;

      const result = parseCsvString(csvContent);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data[0].issuedAt).toBeInstanceOf(Date);
      expect(result.data[1].issuedAt).toBeInstanceOf(Date);
    });

    it('应该正确处理空 CSV', () => {
      const csvContent = '';
      const result = parseCsvString(csvContent);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(0);
      expect(result.warnings).toContain('CSV 内容为空或无有效数据');
    });

    it('应该正确处理只有表头的 CSV', () => {
      const csvContent = 'id,patient_id,patient_name,test_code,test_name,result_value,critical_type,specimen_id,department_code,department_name,issued_at,status';
      const result = parseCsvString(csvContent);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(0);
    });

    it('应该正确处理缺失必填字段的记录', () => {
      const csvContent = `id,patient_id,patient_name,test_code,test_name,result_value,critical_type,specimen_id,department_code,department_name,issued_at,status
CV001,P001,张三,K,钾,6.5,high,S001,DEPT001,内科,,issued`;

      const result = parseCsvString(csvContent);

      expect(result.success).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors[0].field).toBe('issuedAt');
    });

    it('应该正确处理无效日期', () => {
      const csvContent = `id,patient_id,patient_name,test_code,test_name,result_value,critical_type,specimen_id,department_code,department_name,issued_at,status
CV001,P001,张三,K,钾,6.5,high,S001,DEPT001,内科,invalid-date,issued`;

      const result = parseCsvString(csvContent);

      expect(result.success).toBe(false);
      expect(result.errors.some(e => e.field === 'issuedAt')).toBe(true);
    });

    it('应该正确处理自定义分隔符', () => {
      const csvContent = `id;patient_id;patient_name;test_code;test_name;result_value;critical_type;specimen_id;department_code;department_name;issued_at;status
CV001;P001;张三;K;钾;6.5;high;S001;DEPT001;内科;2024-01-15 08:30:00;issued`;

      const result = parseCsvString(csvContent, { delimiter: ';' });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data[0].patientName).toBe('张三');
    });
  });

  describe('parseFile', () => {
    it('应该正确解析文件', () => {
      const csvContent = `id,patient_id,patient_name,test_code,test_name,result_value,critical_type,specimen_id,department_code,department_name,issued_at,status
CV001,P001,张三,K,钾,6.5,high,S001,DEPT001,内科,2024-01-15 08:30:00,issued`;

      const filePath = path.join(testDataDir, 'test.csv');
      fs.writeFileSync(filePath, csvContent, 'utf-8');

      const result = parseCsvFile(filePath);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data[0].patientName).toBe('张三');
    });

    it('应该正确处理不存在的文件', () => {
      const result = parseCsvFile('/nonexistent/file.csv');

      expect(result.success).toBe(false);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0].message).toContain('文件不存在');
    });

    it('应该正确处理自定义编码', () => {
      const csvContent = `id,patient_id,patient_name,test_code,test_name,result_value,critical_type,specimen_id,department_code,department_name,issued_at,status
CV001,P001,张三,K,钾,6.5,high,S001,DEPT001,内科,2024-01-15 08:30:00,issued`;

      const filePath = path.join(testDataDir, 'test_encoding.csv');
      fs.writeFileSync(filePath, csvContent, 'utf-8');

      const result = parseCsvFile(filePath, { encoding: 'utf-8' });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data[0].patientName).toBe('张三');
    });
  });

  describe('字段映射', () => {
    it('应该正确使用自定义字段映射', () => {
      const csvContent = `危急值ID,患者ID,患者姓名,项目代码,项目名称,结果值,危急类型,标本号,科室代码,科室名称,发出时间,状态
CV001,P001,张三,K,钾,6.5,高,S001,DEPT001,内科,2024-01-15 08:30:00,已确认`;

      const customMapping = {
        id: '危急值ID',
        patientId: '患者ID',
        patientName: '患者姓名',
        testCode: '项目代码',
        testName: '项目名称',
        resultValue: '结果值',
        criticalType: '危急类型',
        specimenId: '标本号',
        departmentCode: '科室代码',
        departmentName: '科室名称',
        issuedAt: '发出时间',
        status: '状态'
      };

      const result = parseCsvString(csvContent, { fieldMapping: customMapping });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data[0].patientName).toBe('张三');
      expect(result.data[0].criticalType).toBe('high');
      expect(result.data[0].status).toBe(CriticalValueStatus.CONFIRMED);
    });
  });

  describe('统计信息', () => {
    it('应该正确计算解析统计', () => {
      const csvContent = `id,patient_id,patient_name,test_code,test_name,result_value,critical_type,specimen_id,department_code,department_name,issued_at,status
CV001,P001,张三,K,钾,6.5,high,S001,DEPT001,内科,2024-01-15 08:30:00,issued
CV002,P002,李四,Na,钠,125,low,S002,DEPT002,外科,2024-01-15 09:00:00,issued
CV003,P003,王五,Glu,血糖,28,high,S003,DEPT001,内科,2024-01-15 09:30:00,issued`;

      const result = parseCsvString(csvContent);

      expect(result.stats.total).toBe(3);
      expect(result.stats.successCount).toBe(3);
      expect(result.stats.failCount).toBe(0);
      expect(result.stats.duration).toBeGreaterThan(0);
    });
  });

  describe('原始数据保留', () => {
    it('应该保留原始数据', () => {
      const csvContent = `id,patient_id,patient_name,test_code,test_name,result_value,critical_type,specimen_id,department_code,department_name,issued_at,status,custom_field
CV001,P001,张三,K,钾,6.5,high,S001,DEPT001,内科,2024-01-15 08:30:00,issued,custom_value`;

      const result = parseCsvString(csvContent);

      expect(result.success).toBe(true);
      expect(result.data[0].raw).toBeDefined();
      expect(result.data[0].raw?.custom_field).toBe('custom_value');
    });
  });
});

describe('CsvParser 类方法', () => {
  let parser: CsvParser;

  beforeEach(() => {
    parser = new CsvParser();
  });

  it('setFieldMapping 应该更新字段映射', () => {
    parser.setFieldMapping({ patientName: '姓名' });
    const csvContent = `id,patient_id,姓名,test_code,test_name,result_value,critical_type,specimen_id,department_code,department_name,issued_at,status
CV001,P001,张三,K,钾,6.5,high,S001,DEPT001,内科,2024-01-15 08:30:00,issued`;

    const result = parser.parseString(csvContent);
    expect(result.success).toBe(true);
    expect(result.data[0].patientName).toBe('张三');
  });

  it('setDateFormat 应该更新日期格式', () => {
    parser.setDateFormat('YYYY/MM/DD HH:mm:ss');
    const csvContent = `id,patient_id,patient_name,test_code,test_name,result_value,critical_type,specimen_id,department_code,department_name,issued_at,status
CV001,P001,张三,K,钾,6.5,high,S001,DEPT001,内科,2024/01/15 08:30:00,issued`;

    const result = parser.parseString(csvContent);
    expect(result.success).toBe(true);
    expect(result.data[0].issuedAt).toBeInstanceOf(Date);
  });

  it('setDelimiter 应该更新分隔符', () => {
    parser.setDelimiter('\t');
    const csvContent = `id\tpatient_id\tpatient_name\ttest_code\ttest_name\tresult_value\tcritical_type\tspecimen_id\tdepartment_code\tdepartment_name\tissued_at\tstatus
CV001\tP001\t张三\tK\t钾\t6.5\thigh\tS001\tDEPT001\t内科\t2024-01-15 08:30:00\tissued`;

    const result = parser.parseString(csvContent);
    expect(result.success).toBe(true);
    expect(result.data[0].patientName).toBe('张三');
  });
});
