/**
 * 数据库日志解析器
 * 支持从 SQLite/MySQL/PostgreSQL 数据库读取危急值记录
 */

import {
  CriticalValue,
  CriticalValueStatus,
  ParseResult,
  ParseError,
  DbParserConfig,
} from '../types';
import { parseTimestamp, generateId, getLogger } from '../utils';

/**
 * 数据库连接接口（抽象层）
 */
interface DbConnection {
  query(sql: string, params?: unknown[]): Promise<DbRow[]>;
  close(): Promise<void>;
}

/**
 * 数据库行记录类型
 */
type DbRow = Record<string, unknown>;

/**
 * 默认数据库解析配置
 */
const DEFAULT_DB_CONFIG: Partial<DbParserConfig> = {
  type: 'sqlite',
  connection: {
    database: 'critical_values',
    filename: ':memory:',
  },
  query: 'SELECT * FROM critical_values WHERE 1=1',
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
 * 数据库解析器类
 */
export class DbParser {
  private config: DbParserConfig;
  private logger = getLogger();
  private connection: DbConnection | null = null;

  constructor(config: Partial<DbParserConfig> = {}) {
    this.config = {
      ...DEFAULT_DB_CONFIG,
      ...config,
      connection: {
        ...DEFAULT_DB_CONFIG.connection!,
        ...config.connection,
      },
    } as DbParserConfig;
  }

  /**
   * 连接数据库
   */
  async connect(): Promise<void> {
    switch (this.config.type) {
      case 'sqlite':
        this.connection = await this.connectSQLite();
        break;
      case 'mysql':
        this.connection = await this.connectMySQL();
        break;
      case 'postgresql':
        this.connection = await this.connectPostgreSQL();
        break;
      default:
        throw new Error(`不支持的数据库类型: ${this.config.type}`);
    }
  }

  /**
   * 连接 SQLite 数据库
   */
  private async connectSQLite(): Promise<DbConnection> {
    const filename = this.config.connection.filename || ':memory:';

    // 尝试加载 better-sqlite3（同步 API）
    try {
      const Database = require('better-sqlite3');
      const db = new Database(filename);

      return {
        query: async (sql: string, params?: unknown[]) => {
          try {
            if (params && params.length > 0) {
              const stmt = db.prepare(sql);
              const rows = stmt.all(...params);
              return rows as DbRow[];
            } else {
              const rows = db.prepare(sql).all();
              return rows as DbRow[];
            }
          } catch (error) {
            throw new Error(
              `SQLite 查询失败: ${error instanceof Error ? error.message : String(error)}`
            );
          }
        },
        close: async () => {
          db.close();
        },
      };
    } catch {
      // better-sqlite3 不可用，尝试 sqlite3
      this.logger.debug('better-sqlite3 不可用，尝试 sqlite3');
    }

    // 尝试加载 sqlite3（异步 API）
    try {
      const sqlite3 = require('sqlite3');
      const db = new sqlite3.Database(filename);

      return {
        query: (sql: string, params?: unknown[]) => {
          return new Promise((resolve, reject) => {
            db.all(sql, params || [], (err: Error | null, rows: DbRow[]) => {
              if (err) {
                reject(new Error(`SQLite 查询失败: ${err.message}`));
              } else {
                resolve(rows || []);
              }
            });
          });
        },
        close: () => {
          return new Promise<void>((resolve, reject) => {
            db.close((err: Error | null) => {
              if (err) {
                reject(err);
              } else {
                resolve();
              }
            });
          });
        },
      };
    } catch {
      throw new Error(
        'SQLite 驱动未安装。请安装 better-sqlite3 或 sqlite3: npm install better-sqlite3 或 npm install sqlite3'
      );
    }
  }

  /**
   * 连接 MySQL 数据库
   */
  private async connectMySQL(): Promise<DbConnection> {
    try {
      const mysql = require('mysql2/promise');
      const conn = this.config.connection;

      const pool = mysql.createPool({
        host: conn.host || 'localhost',
        port: conn.port || 3306,
        database: conn.database,
        user: conn.username,
        password: conn.password,
      });

      return {
        query: async (sql: string, params?: unknown[]) => {
          try {
            const [rows] = await pool.execute(sql, params || []);
            return rows as DbRow[];
          } catch (error) {
            throw new Error(
              `MySQL 查询失败: ${error instanceof Error ? error.message : String(error)}`
            );
          }
        },
        close: async () => {
          await pool.end();
        },
      };
    } catch {
      throw new Error('MySQL 驱动未安装。请安装 mysql2: npm install mysql2');
    }
  }

  /**
   * 连接 PostgreSQL 数据库
   */
  private async connectPostgreSQL(): Promise<DbConnection> {
    try {
      const { Pool } = require('pg');
      const conn = this.config.connection;

      const pool = new Pool({
        host: conn.host || 'localhost',
        port: conn.port || 5432,
        database: conn.database,
        user: conn.username,
        password: conn.password,
      });

      return {
        query: async (sql: string, params?: unknown[]) => {
          try {
            const result = await pool.query(sql, params || []);
            return result.rows as DbRow[];
          } catch (error) {
            throw new Error(
              `PostgreSQL 查询失败: ${error instanceof Error ? error.message : String(error)}`
            );
          }
        },
        close: async () => {
          await pool.end();
        },
      };
    } catch {
      throw new Error('PostgreSQL 驱动未安装。请安装 pg: npm install pg');
    }
  }

  /**
   * 解析数据库查询结果
   * @param customQuery 自定义 SQL 查询（可选）
   * @param params 查询参数（可选）
   * @returns 解析结果
   */
  async parse(customQuery?: string, params?: unknown[]): Promise<ParseResult<CriticalValue>> {
    const startTime = Date.now();
    const errors: ParseError[] = [];
    const warnings: string[] = [];
    const data: CriticalValue[] = [];

    // 确保已连接
    if (!this.connection) {
      try {
        await this.connect();
      } catch (error) {
        return {
          success: false,
          data: [],
          errors: [
            {
              message: `数据库连接失败: ${error instanceof Error ? error.message : String(error)}`,
            },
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
    }

    // 执行查询
    const query = customQuery || this.config.query;
    let rows: DbRow[];

    try {
      rows = await this.connection!.query(query, params);
    } catch (error) {
      return {
        success: false,
        data: [],
        errors: [
          { message: `查询执行失败: ${error instanceof Error ? error.message : String(error)}` },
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

    if (!Array.isArray(rows) || rows.length === 0) {
      return {
        success: true,
        data: [],
        errors: [],
        warnings: ['查询结果为空'],
        stats: {
          total: 0,
          successCount: 0,
          failCount: 0,
          duration: Date.now() - startTime,
        },
      };
    }

    // 转换每行记录
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const rowNum = i + 1;

      try {
        const criticalValue = this.parseRow(row, rowNum, errors);
        if (criticalValue) {
          data.push(criticalValue);
        }
      } catch (error) {
        errors.push({
          line: rowNum,
          message: `记录解析失败: ${error instanceof Error ? error.message : String(error)}`,
        });
      }
    }

    const duration = Date.now() - startTime;
    this.logger.info(
      `数据库解析完成: ${data.length}/${rows.length} 条记录成功, 耗时 ${duration}ms`
    );

    return {
      success: errors.length === 0,
      data,
      errors,
      warnings,
      stats: {
        total: rows.length,
        successCount: data.length,
        failCount: rows.length - data.length,
        duration,
      },
    };
  }

  /**
   * 解析单行记录
   * @param row 数据库行
   * @param rowNum 行号
   * @param errors 错误列表
   * @returns 危急值对象或 null
   */
  private parseRow(row: DbRow, rowNum: number, errors: ParseError[]): CriticalValue | null {
    const mapping = this.config.fieldMapping;

    // 获取字段值
    const getFieldValue = (fieldName: string): unknown => {
      const dbField = mapping[fieldName];
      if (!dbField) return undefined;
      return row[dbField];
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
          line: rowNum,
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
    const referenceLow = getFieldValue('referenceLow');
    const referenceHigh = getFieldValue('referenceHigh');

    // 解析时间字段
    const issuedAt = this.parseDateField(getFieldValue('issuedAt'), rowNum, 'issuedAt', errors);
    const receivedAt = this.parseDateField(
      getFieldValue('receivedAt'),
      rowNum,
      'receivedAt',
      errors
    );
    const viewedAt = this.parseDateField(getFieldValue('viewedAt'), rowNum, 'viewedAt', errors);
    const confirmedAt = this.parseDateField(
      getFieldValue('confirmedAt'),
      rowNum,
      'confirmedAt',
      errors
    );
    const handledAt = this.parseDateField(getFieldValue('handledAt'), rowNum, 'handledAt', errors);
    const closedAt = this.parseDateField(getFieldValue('closedAt'), rowNum, 'closedAt', errors);

    // 如果 issuedAt 解析失败，返回 null
    if (!issuedAt) {
      errors.push({
        line: rowNum,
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
      referenceLow: referenceLow != null ? Number(referenceLow) : undefined,
      referenceHigh: referenceHigh != null ? Number(referenceHigh) : undefined,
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
      raw: { ...row },
    };

    return criticalValue;
  }

  /**
   * 解析日期字段
   * @param value 日期值（字符串、Date 或数字时间戳）
   * @param rowNum 行号
   * @param fieldName 字段名
   * @param errors 错误列表
   * @returns Date 对象或 undefined
   */
  private parseDateField(
    value: unknown,
    _rowNum: number,
    _fieldName: string,
    _errors: ParseError[]
  ): Date | undefined {
    if (value === null || value === undefined || value === '') {
      return undefined;
    }

    // 已经是 Date 对象
    if (value instanceof Date) {
      return isNaN(value.getTime()) ? undefined : value;
    }

    // 数字时间戳
    if (typeof value === 'number') {
      // 判断是秒还是毫秒
      const timestamp = value > 1e12 ? value : value * 1000;
      const date = new Date(timestamp);
      return isNaN(date.getTime()) ? undefined : date;
    }

    // 字符串解析
    if (typeof value === 'string') {
      const date = parseTimestamp(value);
      if (date) {
        return date;
      }

      // 尝试 ISO 8601 格式
      const isoDate = new Date(value);
      if (!isNaN(isoDate.getTime())) {
        return isoDate;
      }

      this.logger.debug(`日期解析失败: ${_fieldName}=${value} (行 ${_rowNum})`);
    }

    return undefined;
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
   * 关闭数据库连接
   */
  async close(): Promise<void> {
    if (this.connection) {
      await this.connection.close();
      this.connection = null;
    }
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
   * 设置查询 SQL
   * @param query SQL 查询语句
   */
  setQuery(query: string): void {
    this.config.query = query;
  }

  /**
   * 获取当前连接状态
   */
  isConnected(): boolean {
    return this.connection !== null;
  }
}

/**
 * 创建数据库解析器实例
 * @param config 解析器配置
 * @returns 数据库解析器实例
 */
export function createDbParser(config?: Partial<DbParserConfig>): DbParser {
  return new DbParser(config);
}

/**
 * 从数据库解析危急值记录（便捷函数）
 * @param config 数据库配置
 * @param query SQL 查询（可选）
 * @param params 查询参数（可选）
 * @returns 解析结果
 */
export async function parseFromDb(
  config: Partial<DbParserConfig>,
  query?: string,
  params?: unknown[]
): Promise<ParseResult<CriticalValue>> {
  const parser = new DbParser(config);
  try {
    const result = await parser.parse(query, params);
    return result;
  } finally {
    await parser.close();
  }
}
