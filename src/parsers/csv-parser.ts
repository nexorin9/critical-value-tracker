/**
 * CSV 日志解析器
 * 用于解析 CSV 格式的 LIS 危急值日志
 */

import * as fs from 'fs';
import { parse } from 'csv-parse/sync';
import {
  CriticalValue,
  CriticalValueStatus,
  ParseResult,
  ParseError,
  CsvParserConfig,
} from '../types';
import { parseTimestamp, generateId, getLogger } from '../utils';

/**
 * 默认 CSV 解析配置
 */
const DEFAULT_CSV_CONFIG: Partial<CsvParserConfig> = {
  delimiter: ',',
  hasHeader: true,
  encoding: 'utf-8',
  dateFormat: 'YYYY-MM-DD HH:mm:ss',
  fieldMapping: {
    id: 'id',
    patientId: 'patient_id',
    patientName: 'patient_name',
    testCode: 'test_code',
    testName: 'test_name',
    resultValue: 'result_value',
    unit: 'unit',
    referenceLow: 'reference_low',
    referenceHigh: 'reference_high',
    criticalType: 'critical_type',
    specimenId: 'specimen_id',
    departmentCode: 'department_code',
    departmentName: 'department_name',
    wardCode: 'ward_code',
    wardName: 'ward_name',
    bedNo: 'bed_no',
    issuedAt: 'issued_at',
    receivedAt: 'received_at',
    receivedBy: 'received_by',
    receivedByName: 'received_by_name',
    viewedAt: 'viewed_at',
    viewedBy: 'viewed_by',
    viewedByName: 'viewed_by_name',
    confirmedAt: 'confirmed_at',
    confirmedBy: 'confirmed_by',
    confirmedByName: 'confirmed_by_name',
    handledAt: 'handled_at',
    handledBy: 'handled_by',
    handledByName: 'handled_by_name',
    closedAt: 'closed_at',
    status: 'status',
    remark: 'remark',
  },
};

/**
 * CSV 解析器类
 */
export class CsvParser {
  private config: CsvParserConfig;
  private logger = getLogger();

  constructor(config: Partial<CsvParserConfig> = {}) {
    this.config = {
      ...DEFAULT_CSV_CONFIG,
      ...config,
    } as CsvParserConfig;
  }

  /**
   * 解析 CSV 文件
   * @param filePath CSV 文件路径
   * @returns 解析结果
   */
  parseFile(filePath: string): ParseResult<CriticalValue> {
    const startTime = Date.now();
    const errors: ParseError[] = [];
    const warnings: string[] = [];
    const data: CriticalValue[] = [];

    // 检查文件是否存在
    if (!fs.existsSync(filePath)) {
      return {
        success: false,
        data: [],
        errors: [{ message: `文件不存在: ${filePath}` }],
        warnings: [],
        stats: {
          total: 0,
          successCount: 0,
          failCount: 0,
          duration: Date.now() - startTime,
        },
      };
    }

    // 读取文件内容
    let content: string;
    try {
      content = fs.readFileSync(filePath, { encoding: this.config.encoding as BufferEncoding });
    } catch (error) {
      return {
        success: false,
        data: [],
        errors: [
          { message: `文件读取失败: ${error instanceof Error ? error.message : String(error)}` },
        ],
        warnings: [],
        stats: {
          total: 0,
          successCount: 0,
          failCount: 0,
          duration: Date.now() - startTime,
        },
      };
    }

    // 解析 CSV
    let records: Record<string, string>[];
    try {
      records = parse(content, {
        columns: this.config.hasHeader,
        skip_empty_lines: true,
        trim: true,
        delimiter: this.config.delimiter,
        relax_quotes: true,
        relax_column_count: true,
      });
    } catch (error) {
      return {
        success: false,
        data: [],
        errors: [
          { message: `CSV 解析失败: ${error instanceof Error ? error.message : String(error)}` },
        ],
        warnings: [],
        stats: {
          total: 0,
          successCount: 0,
          failCount: 0,
          duration: Date.now() - startTime,
        },
      };
    }

    if (!Array.isArray(records) || records.length === 0) {
      return {
        success: true,
        data: [],
        errors: [],
        warnings: ['CSV 文件为空或无有效数据'],
        stats: {
          total: 0,
          successCount: 0,
          failCount: 0,
          duration: Date.now() - startTime,
        },
      };
    }

    // 转换每条记录
    for (let i = 0; i < records.length; i++) {
      const record = records[i];
      const lineNum = this.config.hasHeader ? i + 2 : i + 1; // 行号（考虑表头）

      try {
        const criticalValue = this.parseRecord(record, lineNum, errors);
        if (criticalValue) {
          data.push(criticalValue);
        }
      } catch (error) {
        errors.push({
          line: lineNum,
          message: `记录解析失败: ${error instanceof Error ? error.message : String(error)}`,
        });
      }
    }

    const duration = Date.now() - startTime;
    this.logger.info(
      `CSV 解析完成: ${data.length}/${records.length} 条记录成功, 耗时 ${duration}ms`
    );

    return {
      success: errors.length === 0,
      data,
      errors,
      warnings,
      stats: {
        total: records.length,
        successCount: data.length,
        failCount: records.length - data.length,
        duration,
      },
    };
  }

  /**
   * 解析 CSV 内容字符串
   * @param content CSV 内容
   * @returns 解析结果
   */
  parseString(content: string): ParseResult<CriticalValue> {
    const startTime = Date.now();
    const errors: ParseError[] = [];
    const warnings: string[] = [];
    const data: CriticalValue[] = [];

    // 解析 CSV
    let records: Record<string, string>[];
    try {
      records = parse(content, {
        columns: this.config.hasHeader,
        skip_empty_lines: true,
        trim: true,
        delimiter: this.config.delimiter,
        relax_quotes: true,
        relax_column_count: true,
      });
    } catch (error) {
      return {
        success: false,
        data: [],
        errors: [
          { message: `CSV 解析失败: ${error instanceof Error ? error.message : String(error)}` },
        ],
        warnings: [],
        stats: {
          total: 0,
          successCount: 0,
          failCount: 0,
          duration: Date.now() - startTime,
        },
      };
    }

    if (!Array.isArray(records) || records.length === 0) {
      return {
        success: true,
        data: [],
        errors: [],
        warnings: ['CSV 内容为空或无有效数据'],
        stats: {
          total: 0,
          successCount: 0,
          failCount: 0,
          duration: Date.now() - startTime,
        },
      };
    }

    // 转换每条记录
    for (let i = 0; i < records.length; i++) {
      const record = records[i];
      const lineNum = this.config.hasHeader ? i + 2 : i + 1;

      try {
        const criticalValue = this.parseRecord(record, lineNum, errors);
        if (criticalValue) {
          data.push(criticalValue);
        }
      } catch (error) {
        errors.push({
          line: lineNum,
          message: `记录解析失败: ${error instanceof Error ? error.message : String(error)}`,
        });
      }
    }

    const duration = Date.now() - startTime;

    return {
      success: errors.length === 0,
      data,
      errors,
      warnings,
      stats: {
        total: records.length,
        successCount: data.length,
        failCount: records.length - data.length,
        duration,
      },
    };
  }

  /**
   * 解析单条记录
   * @param record CSV 记录
   * @param lineNum 行号
   * @param errors 错误列表
   * @returns 危急值对象或 null
   */
  private parseRecord(
    record: Record<string, string>,
    lineNum: number,
    errors: ParseError[]
  ): CriticalValue | null {
    const mapping = this.config.fieldMapping;

    // 获取字段值
    const getFieldValue = (fieldName: string): string | undefined => {
      const csvField = mapping[fieldName];
      if (!csvField) return undefined;
      return record[csvField];
    };

    // 必填字段验证
    const requiredFields = ['id', 'patientId', 'patientName', 'testCode', 'testName', 'issuedAt'];
    for (const field of requiredFields) {
      const value = getFieldValue(field);
      if (!value) {
        errors.push({
          line: lineNum,
          field,
          message: `必填字段 ${field} 缺失或为空`,
          rawValue: value,
        });
        return null;
      }
    }

    // 解析危急值类型
    const criticalTypeValue = getFieldValue('criticalType')?.toLowerCase();
    let criticalType: 'high' | 'low' = 'high';
    if (criticalTypeValue === 'low' || criticalTypeValue === '低') {
      criticalType = 'low';
    } else if (criticalTypeValue === 'high' || criticalTypeValue === '高') {
      criticalType = 'high';
    }

    // 解析状态
    const statusValue = getFieldValue('status')?.toLowerCase();
    const status = this.parseStatus(statusValue);

    // 解析结果值
    const resultValueStr = getFieldValue('resultValue');
    let resultValue: number | string = resultValueStr || '';
    if (resultValueStr && !isNaN(Number(resultValueStr))) {
      resultValue = Number(resultValueStr);
    }

    // 解析参考范围
    const referenceLow = getFieldValue('referenceLow');
    const referenceHigh = getFieldValue('referenceHigh');

    // 解析时间字段
    const issuedAt = this.parseDateField(getFieldValue('issuedAt'), lineNum, 'issuedAt', errors);
    const receivedAt = this.parseDateField(
      getFieldValue('receivedAt'),
      lineNum,
      'receivedAt',
      errors
    );
    const viewedAt = this.parseDateField(getFieldValue('viewedAt'), lineNum, 'viewedAt', errors);
    const confirmedAt = this.parseDateField(
      getFieldValue('confirmedAt'),
      lineNum,
      'confirmedAt',
      errors
    );
    const handledAt = this.parseDateField(getFieldValue('handledAt'), lineNum, 'handledAt', errors);
    const closedAt = this.parseDateField(getFieldValue('closedAt'), lineNum, 'closedAt', errors);

    // 如果 issuedAt 解析失败，返回 null
    if (!issuedAt) {
      errors.push({
        line: lineNum,
        field: 'issuedAt',
        message: 'LIS 发出时间解析失败',
        rawValue: getFieldValue('issuedAt'),
      });
      return null;
    }

    // 构建危急值对象
    const criticalValue: CriticalValue = {
      id: getFieldValue('id') || generateId('cv'),
      patientId: getFieldValue('patientId') || '',
      patientName: getFieldValue('patientName') || '',
      testCode: getFieldValue('testCode') || '',
      testName: getFieldValue('testName') || '',
      resultValue,
      unit: getFieldValue('unit'),
      referenceLow: referenceLow ? Number(referenceLow) : undefined,
      referenceHigh: referenceHigh ? Number(referenceHigh) : undefined,
      criticalType,
      specimenId: getFieldValue('specimenId') || '',
      departmentCode: getFieldValue('departmentCode') || '',
      departmentName: getFieldValue('departmentName') || '',
      wardCode: getFieldValue('wardCode'),
      wardName: getFieldValue('wardName'),
      bedNo: getFieldValue('bedNo'),
      issuedAt,
      receivedAt,
      receivedBy: getFieldValue('receivedBy'),
      receivedByName: getFieldValue('receivedByName'),
      viewedAt,
      viewedBy: getFieldValue('viewedBy'),
      viewedByName: getFieldValue('viewedByName'),
      confirmedAt,
      confirmedBy: getFieldValue('confirmedBy'),
      confirmedByName: getFieldValue('confirmedByName'),
      handledAt,
      handledBy: getFieldValue('handledBy'),
      handledByName: getFieldValue('handledByName'),
      closedAt,
      status,
      remark: getFieldValue('remark'),
      raw: { ...record },
    };

    return criticalValue;
  }

  /**
   * 解析日期字段
   * @param value 日期字符串
   * @param lineNum 行号
   * @param fieldName 字段名
   * @param errors 错误列表
   * @returns Date 对象或 undefined
   */
  private parseDateField(
    value: string | undefined,
    _lineNum: number,
    _fieldName: string,
    _errors: ParseError[]
  ): Date | undefined {
    if (!value || value.trim() === '') {
      return undefined;
    }

    const date = parseTimestamp(value, this.config.dateFormat);
    if (!date) {
      // 尝试其他常见格式
      const alternativeFormats = [
        'YYYY/MM/DD HH:mm:ss',
        'YYYY-MM-DDTHH:mm:ss',
        'YYYYMMDDHHmmss',
        'YYYY-MM-DD',
        'YYYY/MM/DD',
      ];

      for (const fmt of alternativeFormats) {
        const altDate = parseTimestamp(value, fmt);
        if (altDate) {
          return altDate;
        }
      }

      // 所有格式都失败，记录警告但不阻断
      this.logger.debug(`日期解析失败: ${_fieldName}=${value} (行 ${_lineNum})`);
    }

    return date || undefined;
  }

  /**
   * 解析状态字段
   * @param value 状态字符串
   * @returns 状态枚举值
   */
  private parseStatus(value: string | undefined): CriticalValueStatus {
    if (!value) {
      return CriticalValueStatus.ISSUED;
    }

    const statusMap: Record<string, CriticalValueStatus> = {
      issued: CriticalValueStatus.ISSUED,
      已发出: CriticalValueStatus.ISSUED,
      received: CriticalValueStatus.RECEIVED,
      已接收: CriticalValueStatus.RECEIVED,
      viewed: CriticalValueStatus.VIEWED,
      已查看: CriticalValueStatus.VIEWED,
      confirmed: CriticalValueStatus.CONFIRMED,
      已确认: CriticalValueStatus.CONFIRMED,
      handled: CriticalValueStatus.HANDLED,
      已处理: CriticalValueStatus.HANDLED,
      closed: CriticalValueStatus.CLOSED,
      已关闭: CriticalValueStatus.CLOSED,
    };

    return statusMap[value.toLowerCase()] || CriticalValueStatus.ISSUED;
  }

  /**
   * 设置字段映射
   * @param mapping 字段映射配置
   */
  setFieldMapping(mapping: Record<string, string>): void {
    this.config.fieldMapping = {
      ...this.config.fieldMapping,
      ...mapping,
    };
  }

  /**
   * 设置日期格式
   * @param format 日期格式
   */
  setDateFormat(format: string): void {
    this.config.dateFormat = format;
  }

  /**
   * 设置分隔符
   * @param delimiter 分隔符
   */
  setDelimiter(delimiter: string): void {
    this.config.delimiter = delimiter;
  }
}

/**
 * 创建 CSV 解析器实例
 * @param config 解析器配置
 * @returns CSV 解析器实例
 */
export function createCsvParser(config?: Partial<CsvParserConfig>): CsvParser {
  return new CsvParser(config);
}

/**
 * 解析 CSV 文件（便捷函数）
 * @param filePath 文件路径
 * @param config 解析器配置
 * @returns 解析结果
 */
export function parseCsvFile(
  filePath: string,
  config?: Partial<CsvParserConfig>
): ParseResult<CriticalValue> {
  const parser = new CsvParser(config);
  return parser.parseFile(filePath);
}

/**
 * 解析 CSV 字符串（便捷函数）
 * @param content CSV 内容
 * @param config 解析器配置
 * @returns 解析结果
 */
export function parseCsvString(
  content: string,
  config?: Partial<CsvParserConfig>
): ParseResult<CriticalValue> {
  const parser = new CsvParser(config);
  return parser.parseString(content);
}
