/**
 * 工具函数模块
 * 提供时间计算、格式化、配置加载等通用功能
 */

import * as fs from 'fs';
import * as path from 'path';
import * as yaml from 'js-yaml';
import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat';
import duration from 'dayjs/plugin/duration';
import {
  Config,
  TimelineNodeType,
  AlertLevel,
  TimeoutRule,
  ParserConfig,
  RulesConfig,
  PushConfig,
  VisualizerConfig,
} from '../types';

// 导入并导出日志模块
export * from './logger';
import {
  Logger as LoggerClass,
  LogLevel,
  getLogger,
  setLogger,
  createLogger,
  initLogger,
  resetLogger,
  logger,
  LoggerConfig,
  LogRotationConfig,
} from './logger';
export {
  LoggerClass as Logger,
  LogLevel,
  getLogger,
  setLogger,
  createLogger,
  initLogger,
  resetLogger,
  logger,
  LoggerConfig,
  LogRotationConfig,
};

// 导入并导出错误处理模块
export * from './errors';
import {
  ErrorCode,
  ErrorSeverity,
  ErrorDetails,
  CriticalValueError,
  ParseError,
  ConfigError,
  PushError,
  TimelineError,
  RuleError,
  DatabaseError,
  FileSystemError,
  ErrorHandlerConfig,
  ErrorHandler,
  getErrorHandler,
  initErrorHandler,
  resetErrorHandler,
  createErrorHandler,
  handleError,
  withRetry,
  assert,
  isCriticalValueError,
  isRetryableError,
  getErrorCode,
  getErrorMessage,
  severityToAlertLevel,
} from './errors';
export {
  ErrorCode,
  ErrorSeverity,
  ErrorDetails,
  CriticalValueError,
  ParseError,
  ConfigError,
  PushError,
  TimelineError,
  RuleError,
  DatabaseError,
  FileSystemError,
  ErrorHandlerConfig,
  ErrorHandler,
  getErrorHandler,
  initErrorHandler,
  resetErrorHandler,
  createErrorHandler,
  handleError,
  withRetry,
  assert,
  isCriticalValueError,
  isRetryableError,
  getErrorCode,
  getErrorMessage,
  severityToAlertLevel,
};

// 导入并导出性能优化模块
export * from './performance';
import {
  StreamParserConfig,
  StreamCsvParser,
  BatchProcessorConfig,
  BatchProcessor,
  CacheConfig,
  LRUCache,
  ConcurrentExecutorConfig,
  TaskResult,
  ConcurrentExecutor,
  PerformanceMetrics,
  PerformanceMonitor,
  streamParseCsv,
  batchProcess,
  concurrentExecute,
  createBatchProcessor,
  createLRUCache,
  createConcurrentExecutor,
  createPerformanceMonitor,
} from './performance';
export {
  StreamParserConfig,
  StreamCsvParser,
  BatchProcessorConfig,
  BatchProcessor,
  CacheConfig,
  LRUCache,
  ConcurrentExecutorConfig,
  TaskResult,
  ConcurrentExecutor,
  PerformanceMetrics,
  PerformanceMonitor,
  streamParseCsv,
  batchProcess,
  concurrentExecute,
  createBatchProcessor,
  createLRUCache,
  createConcurrentExecutor,
  createPerformanceMonitor,
};

// 扩展 dayjs 插件
dayjs.extend(customParseFormat);
dayjs.extend(duration);

/**
 * 计算两个时间点之间的时间差（毫秒）
 * @param start 开始时间
 * @param end 结束时间
 * @returns 时间差（毫秒），如果任一时间为空则返回 null
 */
export function calculateTimeDiff(
  start: Date | string | null | undefined,
  end: Date | string | null | undefined
): number | null {
  if (!start || !end) {
    return null;
  }

  const startDate = typeof start === 'string' ? new Date(start) : start;
  const endDate = typeof end === 'string' ? new Date(end) : end;

  if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
    return null;
  }

  return endDate.getTime() - startDate.getTime();
}

/**
 * 格式化时长为可读字符串
 * @param ms 毫秒数
 * @param options 格式化选项
 * @returns 格式化后的字符串，如 "2小时30分钟15秒"
 */
export function formatDuration(
  ms: number | null | undefined,
  options: { compact?: boolean } = {}
): string {
  if (ms === null || ms === undefined || isNaN(ms)) {
    return '-';
  }

  if (ms < 0) {
    return '-';
  }

  const { compact = false } = options;
  const dur = dayjs.duration(ms);

  const days = Math.floor(dur.asDays());
  const hours = dur.hours();
  const minutes = dur.minutes();
  const seconds = dur.seconds();

  const parts: string[] = [];

  if (days > 0) {
    parts.push(compact ? `${days}天` : `${days}天`);
  }
  if (hours > 0 || days > 0) {
    parts.push(compact ? `${hours}时` : `${hours}小时`);
  }
  if (minutes > 0 || hours > 0 || days > 0) {
    parts.push(compact ? `${minutes}分` : `${minutes}分钟`);
  }
  parts.push(compact ? `${seconds}秒` : `${seconds}秒`);

  return parts.join('');
}

/**
 * 格式化时长为简短格式（HH:mm:ss）
 * @param ms 毫秒数
 * @returns 格式化后的字符串，如 "02:30:15"
 */
export function formatDurationShort(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || isNaN(ms)) {
    return '--:--:--';
  }

  if (ms < 0) {
    return '--:--:--';
  }

  const dur = dayjs.duration(ms);
  const hours = Math.floor(dur.asHours());
  const minutes = dur.minutes();
  const seconds = dur.seconds();

  return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
}

/**
 * 解析时间戳字符串为 Date 对象
 * 支持多种常见格式
 * @param timestamp 时间戳字符串或数字
 * @param format 可选的日期格式（用于字符串解析）
 * @returns Date 对象，解析失败返回 null
 */
export function parseTimestamp(
  timestamp: string | number | Date | null | undefined,
  format?: string
): Date | null {
  if (!timestamp) {
    return null;
  }

  // 已经是 Date 对象
  if (timestamp instanceof Date) {
    return isNaN(timestamp.getTime()) ? null : timestamp;
  }

  // 数字时间戳（毫秒或秒）
  if (typeof timestamp === 'number') {
    // 判断是秒还是毫秒（毫秒时间戳通常大于 1e12）
    const ms = timestamp > 1e12 ? timestamp : timestamp * 1000;
    const date = new Date(ms);
    return isNaN(date.getTime()) ? null : date;
  }

  // 字符串处理
  const str = timestamp.trim();
  if (!str) {
    return null;
  }

  // ISO 8601 格式
  const isoDate = dayjs(str);
  if (isoDate.isValid()) {
    return isoDate.toDate();
  }

  // 使用指定格式解析
  if (format) {
    const formattedDate = dayjs(str, format);
    if (formattedDate.isValid()) {
      return formattedDate.toDate();
    }
  }

  // 尝试常见格式
  const commonFormats = [
    'YYYY-MM-DD HH:mm:ss',
    'YYYY-MM-DD HH:mm:ss.SSS',
    'YYYY/MM/DD HH:mm:ss',
    'YYYY/MM/DD HH:mm:ss.SSS',
    'YYYY-MM-DDTHH:mm:ss',
    'YYYY-MM-DDTHH:mm:ss.SSS',
    'YYYY-MM-DDTHH:mm:ssZ',
    'YYYY-MM-DDTHH:mm:ss.SSSZ',
    'YYYYMMDDHHmmss',
    'YYYYMMDDHHmmssSSS',
  ];

  for (const fmt of commonFormats) {
    const parsedDate = dayjs(str, fmt);
    if (parsedDate.isValid()) {
      return parsedDate.toDate();
    }
  }

  return null;
}

/**
 * 格式化日期时间
 * @param date 日期对象或字符串
 * @param format 输出格式，默认 'YYYY-MM-DD HH:mm:ss'
 * @returns 格式化后的字符串
 */
export function formatDateTime(
  date: Date | string | null | undefined,
  format: string = 'YYYY-MM-DD HH:mm:ss'
): string {
  if (!date) {
    return '-';
  }

  const d = typeof date === 'string' ? dayjs(date) : dayjs(date);
  if (!d.isValid()) {
    return '-';
  }

  return d.format(format);
}

/**
 * 默认超时规则
 */
const DEFAULT_TIMEOUT_RULES: TimeoutRule[] = [
  {
    id: 'rule-001',
    name: 'LIS发出后30分钟未接收',
    description: '危急值从LIS发出后30分钟内护士站未接收',
    fromNodeType: TimelineNodeType.ISSUE,
    toNodeType: TimelineNodeType.RECEIVE,
    threshold: 30 * 60 * 1000, // 30分钟
    alertLevel: AlertLevel.WARNING,
    enabled: true,
    priority: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  {
    id: 'rule-002',
    name: '护士站接收后15分钟医生未查看',
    description: '危急值护士站接收后15分钟内医生未查看',
    fromNodeType: TimelineNodeType.RECEIVE,
    toNodeType: TimelineNodeType.VIEW,
    threshold: 15 * 60 * 1000, // 15分钟
    alertLevel: AlertLevel.WARNING,
    enabled: true,
    priority: 2,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  {
    id: 'rule-003',
    name: '医生查看后10分钟未确认',
    description: '医生查看危急值后10分钟内未确认',
    fromNodeType: TimelineNodeType.VIEW,
    toNodeType: TimelineNodeType.CONFIRM,
    threshold: 10 * 60 * 1000, // 10分钟
    alertLevel: AlertLevel.ERROR,
    enabled: true,
    priority: 3,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
];

/**
 * 默认解析器配置
 */
const DEFAULT_PARSER_CONFIG: ParserConfig = {
  defaultType: 'csv',
  csv: {
    delimiter: ',',
    hasHeader: true,
    encoding: 'utf-8',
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
    dateFormat: 'YYYY-MM-DD HH:mm:ss',
  },
  json: {
    dataPath: '$.data',
    fieldMapping: {},
    dateFormat: 'YYYY-MM-DD HH:mm:ss',
  },
  db: {
    type: 'sqlite',
    connection: {
      database: 'critical_values.db',
    },
    query: 'SELECT * FROM critical_values',
    fieldMapping: {},
  },
};

/**
 * 默认规则配置
 */
const DEFAULT_RULES_CONFIG: RulesConfig = {
  defaultRules: DEFAULT_TIMEOUT_RULES,
};

/**
 * 默认推送配置
 */
const DEFAULT_PUSH_CONFIG: PushConfig = {
  enabled: false,
};

/**
 * 默认可视化配置
 */
const DEFAULT_VISUALIZER_CONFIG: VisualizerConfig = {
  outputDir: './output',
  templateDir: './templates',
  enableCharts: true,
};

/**
 * 默认日志配置
 */
const DEFAULT_LOGGING_CONFIG = {
  level: 'info' as const,
  console: true,
  format: 'text' as const,
};

/**
 * 默认配置
 */
const DEFAULT_CONFIG: Config = {
  appName: 'critical-value-tracker',
  version: '1.0.0',
  parser: DEFAULT_PARSER_CONFIG,
  rules: DEFAULT_RULES_CONFIG,
  push: DEFAULT_PUSH_CONFIG,
  visualizer: DEFAULT_VISUALIZER_CONFIG,
  logging: DEFAULT_LOGGING_CONFIG,
};

/**
 * 深度合并配置对象
 */
function deepMergeConfig(target: Config, source: Partial<Config>): Config {
  const result = { ...target };

  if (source.appName !== undefined) {
    result.appName = source.appName;
  }
  if (source.version !== undefined) {
    result.version = source.version;
  }

  // 合并 parser 配置
  if (source.parser) {
    result.parser = {
      defaultType: source.parser.defaultType ?? target.parser.defaultType,
      csv: source.parser.csv ? { ...target.parser.csv, ...source.parser.csv } : target.parser.csv,
      json: source.parser.json
        ? { ...target.parser.json, ...source.parser.json }
        : target.parser.json,
      db: source.parser.db ? { ...target.parser.db, ...source.parser.db } : target.parser.db,
    };
  }

  // 合并 rules 配置
  if (source.rules) {
    result.rules = {
      rulesFile: source.rules.rulesFile ?? target.rules.rulesFile,
      defaultRules: source.rules.defaultRules ?? target.rules.defaultRules,
    };
  }

  // 合并 push 配置
  if (source.push) {
    result.push = {
      enabled: source.push.enabled ?? target.push.enabled,
      wechatWork: source.push.wechatWork
        ? {
            enabled: source.push.wechatWork.enabled ?? target.push.wechatWork?.enabled ?? false,
            webhookUrl:
              source.push.wechatWork.webhookUrl ?? target.push.wechatWork?.webhookUrl ?? '',
            messageTemplate:
              source.push.wechatWork.messageTemplate ?? target.push.wechatWork?.messageTemplate,
          }
        : target.push.wechatWork,
      email: source.push.email
        ? {
            enabled: source.push.email.enabled ?? target.push.email?.enabled ?? false,
            host: source.push.email.host ?? target.push.email?.host ?? '',
            port: source.push.email.port ?? target.push.email?.port ?? 465,
            secure: source.push.email.secure ?? target.push.email?.secure ?? true,
            username: source.push.email.username ?? target.push.email?.username ?? '',
            password: source.push.email.password ?? target.push.email?.password ?? '',
            from: source.push.email.from ?? target.push.email?.from ?? '',
            to: source.push.email.to ?? target.push.email?.to ?? [],
          }
        : target.push.email,
    };
  }

  // 合并 visualizer 配置
  if (source.visualizer) {
    result.visualizer = {
      outputDir: source.visualizer.outputDir ?? target.visualizer.outputDir,
      templateDir: source.visualizer.templateDir ?? target.visualizer.templateDir,
      enableCharts: source.visualizer.enableCharts ?? target.visualizer.enableCharts,
    };
  }

  // 合并 logging 配置
  if (source.logging) {
    result.logging = {
      level: source.logging.level ?? target.logging.level,
      file: source.logging.file ?? target.logging.file,
      console: source.logging.console ?? target.logging.console,
      format: source.logging.format ?? target.logging.format,
    };
  }

  return result;
}

/**
 * 从环境变量读取配置覆盖
 */
function getConfigFromEnv(): Partial<Config> {
  const envConfig: Partial<Config> = {};

  // 日志级别
  if (process.env.CVT_LOG_LEVEL) {
    envConfig.logging = {
      level: process.env.CVT_LOG_LEVEL as 'debug' | 'info' | 'warn' | 'error',
      console: true,
      format: 'text',
    };
  }

  // 日志文件
  if (process.env.CVT_LOG_FILE) {
    envConfig.logging = {
      ...(envConfig.logging || DEFAULT_LOGGING_CONFIG),
      file: process.env.CVT_LOG_FILE,
    };
  }

  // 推送开关
  if (process.env.CVT_PUSH_ENABLED) {
    envConfig.push = {
      enabled: process.env.CVT_PUSH_ENABLED === 'true',
    };
  }

  // 企业微信 Webhook
  if (process.env.CVT_WECHAT_WEBHOOK) {
    envConfig.push = {
      ...(envConfig.push || DEFAULT_PUSH_CONFIG),
      wechatWork: {
        enabled: true,
        webhookUrl: process.env.CVT_WECHAT_WEBHOOK,
      },
    };
  }

  return envConfig;
}

/**
 * 加载配置文件
 * @param configPath 配置文件路径（支持 .yaml、.yml、.json）
 * @returns 配置对象
 */
export function loadConfig(configPath?: string): Config {
  let fileConfig: Partial<Config> = {};

  // 确定配置文件路径
  const configPaths = configPath
    ? [configPath]
    : [
        path.join(process.cwd(), 'config', 'default.yaml'),
        path.join(process.cwd(), 'config', 'default.yml'),
        path.join(process.cwd(), 'config', 'default.json'),
        path.join(process.cwd(), 'config.yaml'),
        path.join(process.cwd(), 'config.yml'),
        path.join(process.cwd(), 'config.json'),
      ];

  // 尝试加载配置文件
  for (const p of configPaths) {
    if (fs.existsSync(p)) {
      try {
        const content = fs.readFileSync(p, 'utf-8');
        const ext = path.extname(p).toLowerCase();

        if (ext === '.yaml' || ext === '.yml') {
          fileConfig = yaml.load(content) as Partial<Config>;
        } else if (ext === '.json') {
          fileConfig = JSON.parse(content);
        }

        getLogger().info(`配置文件已加载: ${p}`);
        break;
      } catch (error) {
        getLogger().warn(`配置文件加载失败: ${p}`, { error: String(error) });
      }
    }
  }

  // 获取环境变量配置
  const envConfig = getConfigFromEnv();

  // 合并配置：默认 < 文件 < 环境变量
  let mergedConfig = deepMergeConfig(DEFAULT_CONFIG, fileConfig);
  mergedConfig = deepMergeConfig(mergedConfig, envConfig);

  return mergedConfig;
}

/**
 * 验证配置
 * @param config 配置对象
 * @returns 验证结果，包含是否有效和错误信息
 */
export function validateConfig(config: Config): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  // 验证应用名称
  if (!config.appName || typeof config.appName !== 'string') {
    errors.push('appName 必须是非空字符串');
  }

  // 验证解析器配置
  if (!config.parser || !config.parser.defaultType) {
    errors.push('parser.defaultType 是必填项');
  }

  // 验证推送配置
  if (config.push?.enabled) {
    if (config.push.wechatWork?.enabled && !config.push.wechatWork.webhookUrl) {
      errors.push('企业微信推送已启用但未配置 webhookUrl');
    }
    if (config.push.email?.enabled) {
      if (!config.push.email.host) {
        errors.push('邮件推送已启用但未配置 host');
      }
      if (!config.push.email.username || !config.push.email.password) {
        errors.push('邮件推送已启用但未配置认证信息');
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * 生成唯一ID
 * @param prefix ID前缀
 * @returns 唯一ID字符串
 */
export function generateId(prefix: string = ''): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 8);
  return prefix ? `${prefix}_${timestamp}${random}` : `${timestamp}${random}`;
}

/**
 * 延迟执行
 * @param ms 延迟毫秒数
 */
export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * 安全的 JSON 解析
 * @param str JSON 字符串
 * @param defaultValue 解析失败时的默认值
 */
export function safeJsonParse<T>(str: string, defaultValue: T): T {
  try {
    return JSON.parse(str);
  } catch {
    return defaultValue;
  }
}

/**
 * 批量处理数组（分块）
 * @param array 数组
 * @param size 每块大小
 */
export function chunk<T>(array: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < array.length; i += size) {
    result.push(array.slice(i, i + size));
  }
  return result;
}
