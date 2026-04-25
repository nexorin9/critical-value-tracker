/**
 * JSON 日志解析器
 * 用于解析 JSON 格式的危急值日志
 */

import * as fs from 'fs';
import {
  CriticalValue,
  CriticalValueStatus,
  ParseResult,
  ParseError,
  JsonParserConfig,
} from '../types';
import { parseTimestamp, generateId, getLogger } from '../utils';

/**
 * 默认 JSON 解析配置
 */
const DEFAULT_JSON_CONFIG: Partial<JsonParserConfig> = {
  dataPath: '$',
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
 * JSON 解析器类
 */
export class JsonParser {
  private config: JsonParserConfig;
  private logger = getLogger();

  constructor(config: Partial<JsonParserConfig> = {}) {
    this.config = {
      ...DEFAULT_JSON_CONFIG,
      ...config,
    } as JsonParserConfig;
  }

  /**
   * 解析 JSON 文件
   * @param filePath JSON 文件路径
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
      content = fs.readFileSync(filePath, { encoding: 'utf-8' });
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

    // 解析 JSON
    let jsonData: unknown;
    try {
      jsonData = JSON.parse(content);
    } catch (error) {
      return {
        success: false,
        data: [],
        errors: [
          { message: `JSON 解析失败: ${error instanceof Error ? error.message : String(error)}` },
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

    // 提取数据数组
    const records = this.extractDataArray(jsonData);

    if (!records || records.length === 0) {
      return {
        success: true,
        data: [],
        errors: [],
        warnings: ['JSON 文件为空或无有效数据'],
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
      const index = i + 1;

      try {
        const criticalValue = this.parseRecord(record, index, errors);
        if (criticalValue) {
          data.push(criticalValue);
        }
      } catch (error) {
        errors.push({
          line: index,
          message: `记录解析失败: ${error instanceof Error ? error.message : String(error)}`,
        });
      }
    }

    const duration = Date.now() - startTime;
    this.logger.info(
      `JSON 解析完成: ${data.length}/${records.length} 条记录成功, 耗时 ${duration}ms`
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
   * 解析 JSON 内容字符串
   * @param content JSON 内容
   * @returns 解析结果
   */
  parseString(content: string): ParseResult<CriticalValue> {
    const startTime = Date.now();
    const errors: ParseError[] = [];
    const warnings: string[] = [];
    const data: CriticalValue[] = [];

    // 解析 JSON
    let jsonData: unknown;
    try {
      jsonData = JSON.parse(content);
    } catch (error) {
      return {
        success: false,
        data: [],
        errors: [
          { message: `JSON 解析失败: ${error instanceof Error ? error.message : String(error)}` },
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

    // 提取数据数组
    const records = this.extractDataArray(jsonData);

    if (!records || records.length === 0) {
      return {
        success: true,
        data: [],
        errors: [],
        warnings: ['JSON 内容为空或无有效数据'],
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
      const index = i + 1;

      try {
        const criticalValue = this.parseRecord(record, index, errors);
        if (criticalValue) {
          data.push(criticalValue);
        }
      } catch (error) {
        errors.push({
          line: index,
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
   * 从 JSON 数据中提取数据数组
   * @param jsonData JSON 数据
   * @returns 数据数组或 null
   */
  private extractDataArray(jsonData: unknown): unknown[] | null {
    // 如果本身就是数组，直接返回
    if (Array.isArray(jsonData)) {
      return jsonData;
    }

    // 如果是对象，尝试根据 dataPath 提取
    if (typeof jsonData === 'object' && jsonData !== null) {
      const path = this.config.dataPath;
      const obj = jsonData as Record<string, unknown>;

      // 如果 dataPath 不是默认的 $，则按指定路径提取
      if (path !== '$' && path !== '') {
        if (path.startsWith('$.')) {
          const parts = path.substring(2).split('.');
          let current: unknown = jsonData;

          for (const part of parts) {
            if (current && typeof current === 'object' && part in current) {
              current = (current as Record<string, unknown>)[part];
            } else {
              this.logger.warn(`JSONPath 路径不存在: ${path}`);
              return null;
            }
          }

          if (Array.isArray(current)) {
            return current;
          } else if (current && typeof current === 'object') {
            return [current];
          }
        }
        return null;
      }

      // dataPath 为 $，尝试自动提取数据
      // 1. 先尝试常见的数组字段名
      const commonArrayFields = ['data', 'records', 'items', 'list', 'results'];
      for (const field of commonArrayFields) {
        if (field in obj) {
          const value = obj[field];
          if (Array.isArray(value)) {
            return value;
          }
        }
      }

      // 2. 检查对象本身是否包含危急值必需的字段
      const hasRequiredFields = this.hasCriticalValueFields(obj);
      if (hasRequiredFields) {
        return [jsonData];
      }
    }

    return null;
  }

  /**
   * 检查对象是否包含危急值必需的字段
   * @param obj 对象
   * @returns 是否包含必需字段
   */
  private hasCriticalValueFields(obj: Record<string, unknown>): boolean {
    const mapping = this.config.fieldMapping;
    const requiredFields = ['id', 'patientId', 'patientName', 'testCode', 'testName', 'issuedAt'];

    for (const field of requiredFields) {
      const jsonField = mapping[field];
      if (
        jsonField &&
        obj[jsonField] !== undefined &&
        obj[jsonField] !== null &&
        obj[jsonField] !== ''
      ) {
        continue;
      }
      return false;
    }
    return true;
  }

  /**
   * 解析单条记录
   * @param record JSON 记录
   * @param index 记录索引
   * @param errors 错误列表
   * @returns 危急值对象或 null
   */
  private parseRecord(record: unknown, index: number, errors: ParseError[]): CriticalValue | null {
    if (!record || typeof record !== 'object') {
      errors.push({
        line: index,
        message: '记录不是有效的对象',
      });
      return null;
    }

    const obj = record as Record<string, unknown>;
    const mapping = this.config.fieldMapping;

    // 获取字段值
    const getFieldValue = (fieldName: string): unknown => {
      const jsonField = mapping[fieldName];
      if (!jsonField) return undefined;
      return obj[jsonField];
    };

    // 获取字符串字段值
    const getStringValue = (fieldName: string): string | undefined => {
      const value = getFieldValue(fieldName);
      if (value === null || value === undefined) return undefined;
      return String(value);
    };

    // 必填字段验证
    const requiredFields = ['id', 'patientId', 'patientName', 'testCode', 'testName', 'issuedAt'];
    for (const field of requiredFields) {
      const value = getFieldValue(field);
      if (value === null || value === undefined || value === '') {
        errors.push({
          line: index,
          field,
          message: `必填字段 ${field} 缺失或为空`,
          rawValue: value,
        });
        return null;
      }
    }

    // 解析危急值类型
    const criticalTypeValue = String(getFieldValue('criticalType') || '').toLowerCase();
    let criticalType: 'high' | 'low' = 'high';
    if (criticalTypeValue === 'low' || criticalTypeValue === '低') {
      criticalType = 'low';
    } else if (criticalTypeValue === 'high' || criticalTypeValue === '高') {
      criticalType = 'high';
    }

    // 解析状态
    const statusValue = String(getFieldValue('status') || '').toLowerCase();
    const status = this.parseStatus(statusValue);

    // 解析结果值
    const resultValueRaw = getFieldValue('resultValue');
    let resultValue: number | string = '';
    if (resultValueRaw !== null && resultValueRaw !== undefined) {
      if (typeof resultValueRaw === 'number') {
        resultValue = resultValueRaw;
      } else if (!isNaN(Number(resultValueRaw))) {
        resultValue = Number(resultValueRaw);
      } else {
        resultValue = String(resultValueRaw);
      }
    }

    // 解析参考范围
    const referenceLowRaw = getFieldValue('referenceLow');
    const referenceHighRaw = getFieldValue('referenceHigh');
    const referenceLow =
      referenceLowRaw !== null && referenceLowRaw !== undefined
        ? Number(referenceLowRaw)
        : undefined;
    const referenceHigh =
      referenceHighRaw !== null && referenceHighRaw !== undefined
        ? Number(referenceHighRaw)
        : undefined;

    // 解析时间字段
    const issuedAt = this.parseDateField(getFieldValue('issuedAt'), index, 'issuedAt', errors);
    const receivedAt = this.parseDateField(
      getFieldValue('receivedAt'),
      index,
      'receivedAt',
      errors
    );
    const viewedAt = this.parseDateField(getFieldValue('viewedAt'), index, 'viewedAt', errors);
    const confirmedAt = this.parseDateField(
      getFieldValue('confirmedAt'),
      index,
      'confirmedAt',
      errors
    );
    const handledAt = this.parseDateField(getFieldValue('handledAt'), index, 'handledAt', errors);
    const closedAt = this.parseDateField(getFieldValue('closedAt'), index, 'closedAt', errors);

    // 如果 issuedAt 解析失败，返回 null
    if (!issuedAt) {
      errors.push({
        line: index,
        field: 'issuedAt',
        message: 'LIS 发出时间解析失败',
        rawValue: getFieldValue('issuedAt'),
      });
      return null;
    }

    // 构建危急值对象
    const criticalValue: CriticalValue = {
      id: getStringValue('id') || generateId('cv'),
      patientId: getStringValue('patientId') || '',
      patientName: getStringValue('patientName') || '',
      testCode: getStringValue('testCode') || '',
      testName: getStringValue('testName') || '',
      resultValue,
      unit: getStringValue('unit'),
      referenceLow,
      referenceHigh,
      criticalType,
      specimenId: getStringValue('specimenId') || '',
      departmentCode: getStringValue('departmentCode') || '',
      departmentName: getStringValue('departmentName') || '',
      wardCode: getStringValue('wardCode'),
      wardName: getStringValue('wardName'),
      bedNo: getStringValue('bedNo'),
      issuedAt,
      receivedAt,
      receivedBy: getStringValue('receivedBy'),
      receivedByName: getStringValue('receivedByName'),
      viewedAt,
      viewedBy: getStringValue('viewedBy'),
      viewedByName: getStringValue('viewedByName'),
      confirmedAt,
      confirmedBy: getStringValue('confirmedBy'),
      confirmedByName: getStringValue('confirmedByName'),
      handledAt,
      handledBy: getStringValue('handledBy'),
      handledByName: getStringValue('handledByName'),
      closedAt,
      status,
      remark: getStringValue('remark'),
      raw: { ...obj },
    };

    return criticalValue;
  }

  /**
   * 解析日期字段
   * @param value 日期值
   * @param index 记录索引
   * @param fieldName 字段名
   * @param errors 错误列表
   * @returns Date 对象或 undefined
   */
  private parseDateField(
    value: unknown,
    _index: number,
    _fieldName: string,
    _errors: ParseError[]
  ): Date | undefined {
    if (value === null || value === undefined || value === '') {
      return undefined;
    }

    // 如果已经是 Date 对象
    if (value instanceof Date) {
      return isNaN(value.getTime()) ? undefined : value;
    }

    // 如果是数字（时间戳）
    if (typeof value === 'number') {
      // 判断是秒还是毫秒
      const timestamp = value > 1e12 ? value : value * 1000;
      const date = new Date(timestamp);
      return isNaN(date.getTime()) ? undefined : date;
    }

    // 如果是字符串
    if (typeof value === 'string') {
      const date = parseTimestamp(value, this.config.dateFormat);
      if (date) {
        return date;
      }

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

      // 尝试 ISO 8601 格式
      const isoDate = new Date(value);
      if (!isNaN(isoDate.getTime())) {
        return isoDate;
      }

      this.logger.debug(`日期解析失败: ${_fieldName}=${value} (索引 ${_index})`);
    }

    return undefined;
  }

  /**
   * 解析状态字段
   * @param value 状态字符串
   * @returns 状态枚举值
   */
  private parseStatus(value: string): CriticalValueStatus {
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
   * 设置数据路径
   * @param path 数据路径（JSONPath）
   */
  setDataPath(path: string): void {
    this.config.dataPath = path;
  }
}

/**
 * 创建 JSON 解析器实例
 * @param config 解析器配置
 * @returns JSON 解析器实例
 */
export function createJsonParser(config?: Partial<JsonParserConfig>): JsonParser {
  return new JsonParser(config);
}

/**
 * 解析 JSON 文件（便捷函数）
 * @param filePath 文件路径
 * @param config 解析器配置
 * @returns 解析结果
 */
export function parseJsonFile(
  filePath: string,
  config?: Partial<JsonParserConfig>
): ParseResult<CriticalValue> {
  const parser = new JsonParser(config);
  return parser.parseFile(filePath);
}

/**
 * 解析 JSON 字符串（便捷函数）
 * @param content JSON 内容
 * @param config 解析器配置
 * @returns 解析结果
 */
export function parseJsonString(
  content: string,
  config?: Partial<JsonParserConfig>
): ParseResult<CriticalValue> {
  const parser = new JsonParser(config);
  return parser.parseString(content);
}
