/**
 * 解析器工厂
 * 根据配置自动选择合适的解析器
 */

import { CsvParser, createCsvParser, parseCsvFile, parseCsvString } from './csv-parser';
import { JsonParser, createJsonParser, parseJsonFile, parseJsonString } from './json-parser';
import { DbParser, createDbParser, parseFromDb } from './db-parser';
import {
  CriticalValue,
  ParseResult,
  ParserConfig,
  CsvParserConfig,
  JsonParserConfig,
  DbParserConfig,
} from '../types';
import { getLogger } from '../utils';

/**
 * 解析器类型枚举
 */
export enum ParserType {
  CSV = 'csv',
  JSON = 'json',
  DB = 'db',
}

/**
 * 解析器接口
 * 所有解析器必须实现此接口
 */
export interface IParser {
  /**
   * 解析文件（同步）
   * @param filePath 文件路径
   */
  parseFile?(filePath: string): ParseResult<CriticalValue>;

  /**
   * 解析内容字符串（同步）
   * @param content 内容
   */
  parseString?(content: string): ParseResult<CriticalValue>;

  /**
   * 解析（异步，用于数据库等）
   */
  parse?(): Promise<ParseResult<CriticalValue>>;
}

/**
 * 解析器构造函数类型
 * 使用 any 以支持不同签名的构造函数
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ParserConstructor<T = IParser> = new (...args: any[]) => T;

/**
 * 解析器注册表
 */
interface ParserRegistry {
  [key: string]: {
    constructor: ParserConstructor;
    defaultConfig: Record<string, unknown>;
  };
}

/**
 * 解析器工厂类
 */
export class ParserFactory {
  private registry: ParserRegistry = {};
  private logger = getLogger();

  constructor() {
    // 注册默认解析器
    this.registerDefaultParsers();
  }

  /**
   * 注册默认解析器
   */
  private registerDefaultParsers(): void {
    this.register(ParserType.CSV, CsvParser, {
      delimiter: ',',
      hasHeader: true,
      encoding: 'utf-8',
      dateFormat: 'YYYY-MM-DD HH:mm:ss',
    });

    this.register(ParserType.JSON, JsonParser, {
      dataPath: '$',
      dateFormat: 'YYYY-MM-DD HH:mm:ss',
    });

    this.register(ParserType.DB, DbParser, {
      type: 'sqlite',
      query: 'SELECT * FROM critical_values WHERE 1=1',
    });
  }

  /**
   * 注册解析器
   * @param type 解析器类型
   * @param constructor 解析器构造函数
   * @param defaultConfig 默认配置
   */
  register(
    type: string,
    constructor: ParserConstructor,
    defaultConfig: Record<string, unknown> = {}
  ): void {
    this.registry[type] = { constructor, defaultConfig };
    this.logger.debug(`解析器已注册: ${type}`);
  }

  /**
   * 注销解析器
   * @param type 解析器类型
   */
  unregister(type: string): boolean {
    if (type in this.registry) {
      delete this.registry[type];
      this.logger.debug(`解析器已注销: ${type}`);
      return true;
    }
    return false;
  }

  /**
   * 检查解析器是否已注册
   * @param type 解析器类型
   */
  has(type: string): boolean {
    return type in this.registry;
  }

  /**
   * 获取已注册的解析器类型列表
   */
  getRegisteredTypes(): string[] {
    return Object.keys(this.registry);
  }

  /**
   * 创建解析器实例
   * @param type 解析器类型
   * @param config 解析器配置
   */
  createParser<T extends IParser>(type: string, config?: Record<string, unknown>): T {
    const entry = this.registry[type];
    if (!entry) {
      throw new Error(`未注册的解析器类型: ${type}`);
    }

    const mergedConfig = {
      ...entry.defaultConfig,
      ...config,
    };

    return new entry.constructor(mergedConfig) as T;
  }

  /**
   * 创建 CSV 解析器
   * @param config CSV 解析器配置
   */
  createCsvParser(config?: Partial<CsvParserConfig>): CsvParser {
    return this.createParser<CsvParser>(ParserType.CSV, config);
  }

  /**
   * 创建 JSON 解析器
   * @param config JSON 解析器配置
   */
  createJsonParser(config?: Partial<JsonParserConfig>): JsonParser {
    return this.createParser<JsonParser>(ParserType.JSON, config);
  }

  /**
   * 创建数据库解析器
   * @param config 数据库解析器配置
   */
  createDbParser(config?: Partial<DbParserConfig>): DbParser {
    return this.createParser<DbParser>(ParserType.DB, config);
  }

  /**
   * 根据文件扩展名自动选择解析器
   * @param filePath 文件路径
   * @param config 解析器配置（可选）
   */
  createParserFromFile(filePath: string, config?: Record<string, unknown>): IParser {
    const ext = this.getFileExtension(filePath);

    switch (ext.toLowerCase()) {
      case '.csv':
        return this.createCsvParser(config as Partial<CsvParserConfig>);
      case '.json':
        return this.createJsonParser(config as Partial<JsonParserConfig>);
      default:
        throw new Error(`不支持的文件类型: ${ext}`);
    }
  }

  /**
   * 根据配置自动选择解析器
   * @param config 解析器配置
   */
  createParserFromConfig(config: ParserConfig): IParser {
    switch (config.defaultType) {
      case 'csv':
        return this.createCsvParser(config.csv);
      case 'json':
        return this.createJsonParser(config.json);
      case 'db':
        return this.createDbParser(config.db);
      default:
        throw new Error(`不支持的解析器类型: ${config.defaultType}`);
    }
  }

  /**
   * 自动检测并解析文件
   * @param filePath 文件路径
   * @param config 解析器配置（可选）
   */
  parseFile(filePath: string, config?: Record<string, unknown>): ParseResult<CriticalValue> {
    const parser = this.createParserFromFile(filePath, config);

    if (parser.parseFile) {
      return parser.parseFile(filePath);
    }

    throw new Error('解析器不支持文件解析');
  }

  /**
   * 解析内容字符串（自动检测类型）
   * @param content 内容字符串
   * @param type 解析器类型（可选，不提供则自动检测）
   * @param config 解析器配置（可选）
   */
  parseString(
    content: string,
    type?: string,
    config?: Record<string, unknown>
  ): ParseResult<CriticalValue> {
    // 如果指定了类型，使用指定类型
    if (type) {
      const parser = this.createParser(type, config);
      if (parser.parseString) {
        return parser.parseString(content);
      }
      throw new Error(`解析器 ${type} 不支持字符串解析`);
    }

    // 自动检测类型
    const detectedType = this.detectContentType(content);
    if (!detectedType) {
      return {
        success: false,
        data: [],
        errors: [{ message: '无法自动检测内容类型' }],
        warnings: [],
        stats: { total: 0, successCount: 0, failCount: 0, duration: 0 },
      };
    }

    const parser = this.createParser(detectedType, config);
    if (parser.parseString) {
      return parser.parseString(content);
    }

    throw new Error(`解析器 ${detectedType} 不支持字符串解析`);
  }

  /**
   * 从数据库解析
   * @param config 数据库配置
   * @param query SQL 查询（可选）
   * @param params 查询参数（可选）
   */
  async parseFromDatabase(
    config: Partial<DbParserConfig>,
    query?: string,
    params?: unknown[]
  ): Promise<ParseResult<CriticalValue>> {
    const parser = this.createDbParser(config);
    try {
      const result = await parser.parse(query, params);
      return result;
    } finally {
      await parser.close();
    }
  }

  /**
   * 获取文件扩展名
   * @param filePath 文件路径
   */
  private getFileExtension(filePath: string): string {
    const lastDot = filePath.lastIndexOf('.');
    if (lastDot === -1 || lastDot === 0) {
      return '';
    }
    return filePath.substring(lastDot).toLowerCase();
  }

  /**
   * 检测内容类型
   * @param content 内容字符串
   */
  private detectContentType(content: string): string | null {
    const trimmed = content.trim();

    // 检测 JSON
    if (
      (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
      (trimmed.startsWith('[') && trimmed.endsWith(']'))
    ) {
      try {
        JSON.parse(trimmed);
        return ParserType.JSON;
      } catch {
        // 不是有效的 JSON
      }
    }

    // 检测 CSV（简单判断：包含逗号或分号分隔的行）
    const lines = trimmed.split('\n');
    if (lines.length > 0) {
      const firstLine = lines[0];
      if (firstLine.includes(',') || firstLine.includes(';') || firstLine.includes('\t')) {
        return ParserType.CSV;
      }
    }

    return null;
  }
}

// 单例实例
let factoryInstance: ParserFactory | null = null;

/**
 * 获取解析器工厂单例
 */
export function getParserFactory(): ParserFactory {
  if (!factoryInstance) {
    factoryInstance = new ParserFactory();
  }
  return factoryInstance;
}

/**
 * 重置解析器工厂（用于测试）
 */
export function resetParserFactory(): void {
  factoryInstance = null;
}

// 导出所有解析器和便捷函数
export {
  CsvParser,
  createCsvParser,
  parseCsvFile,
  parseCsvString,
  JsonParser,
  createJsonParser,
  parseJsonFile,
  parseJsonString,
  DbParser,
  createDbParser,
  parseFromDb,
};

/**
 * 自动解析文件（便捷函数）
 * @param filePath 文件路径
 * @param config 解析器配置（可选）
 */
export function parseFile(
  filePath: string,
  config?: Record<string, unknown>
): ParseResult<CriticalValue> {
  return getParserFactory().parseFile(filePath, config);
}

/**
 * 自动解析内容字符串（便捷函数）
 * @param content 内容字符串
 * @param type 解析器类型（可选）
 * @param config 解析器配置（可选）
 */
export function parseString(
  content: string,
  type?: string,
  config?: Record<string, unknown>
): ParseResult<CriticalValue> {
  return getParserFactory().parseString(content, type, config);
}

/**
 * 从数据库解析（便捷函数）
 * @param config 数据库配置
 * @param query SQL 查询（可选）
 * @param params 查询参数（可选）
 */
export async function parseDatabase(
  config: Partial<DbParserConfig>,
  query?: string,
  params?: unknown[]
): Promise<ParseResult<CriticalValue>> {
  return getParserFactory().parseFromDatabase(config, query, params);
}
