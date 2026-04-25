/**
 * 错误处理机制模块
 * 提供统一的错误类型定义、错误捕获、错误恢复等功能
 */

import { AlertLevel } from '../types';
import { getLogger, Logger } from './logger';

/**
 * 错误代码枚举
 */
export enum ErrorCode {
  // 通用错误 (1xxx)
  UNKNOWN = 1000,
  INVALID_ARGUMENT = 1001,
  INVALID_CONFIG = 1002,
  OPERATION_FAILED = 1003,
  TIMEOUT = 1004,

  // 解析器错误 (2xxx)
  PARSE_ERROR = 2000,
  PARSE_FILE_NOT_FOUND = 2001,
  PARSE_INVALID_FORMAT = 2002,
  PARSE_MISSING_FIELD = 2003,
  PARSE_INVALID_DATA = 2004,
  PARSE_ENCODING_ERROR = 2005,

  // 时间轴错误 (3xxx)
  TIMELINE_ERROR = 3000,
  TIMELINE_BUILD_FAILED = 3001,
  TIMELINE_INVALID_NODE = 3002,
  TIMELINE_MISSING_DATA = 3003,

  // 规则引擎错误 (4xxx)
  RULE_ERROR = 4000,
  RULE_NOT_FOUND = 4001,
  RULE_EXECUTION_FAILED = 4002,
  RULE_INVALID_CONFIG = 4003,

  // 推送错误 (5xxx)
  PUSH_ERROR = 5000,
  PUSH_CHANNEL_NOT_FOUND = 5001,
  PUSH_FAILED = 5002,
  PUSH_NETWORK_ERROR = 5003,
  PUSH_AUTH_ERROR = 5004,
  PUSH_RATE_LIMIT = 5005,

  // 可视化错误 (6xxx)
  VISUALIZER_ERROR = 6000,
  VISUALIZER_TEMPLATE_NOT_FOUND = 6001,
  VISUALIZER_RENDER_FAILED = 6002,

  // 数据库错误 (7xxx)
  DB_ERROR = 7000,
  DB_CONNECTION_FAILED = 7001,
  DB_QUERY_FAILED = 7002,
  DB_TIMEOUT = 7003,

  // 文件系统错误 (8xxx)
  FS_ERROR = 8000,
  FS_FILE_NOT_FOUND = 8001,
  FS_PERMISSION_DENIED = 8002,
  FS_DISK_FULL = 8003,
}

/**
 * 错误严重程度
 */
export enum ErrorSeverity {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  CRITICAL = 'critical',
}

/**
 * 错误详情接口
 */
export interface ErrorDetails {
  /** 错误代码 */
  code: ErrorCode;
  /** 错误消息 */
  message: string;
  /** 错误严重程度 */
  severity: ErrorSeverity;
  /** 原始错误 */
  cause?: Error;
  /** 上下文信息 */
  context?: Record<string, unknown>;
  /** 时间戳 */
  timestamp: Date;
  /** 是否可重试 */
  retryable: boolean;
  /** 建议的操作 */
  suggestedAction?: string;
  /** 预警级别映射 */
  alertLevel?: AlertLevel;
}

/**
 * 基础错误类
 */
export class CriticalValueError extends Error {
  public readonly code: ErrorCode;
  public readonly severity: ErrorSeverity;
  public readonly cause?: Error;
  public readonly context?: Record<string, unknown>;
  public readonly timestamp: Date;
  public readonly retryable: boolean;
  public readonly suggestedAction?: string;
  public readonly alertLevel?: AlertLevel;

  constructor(details: ErrorDetails) {
    super(details.message);
    this.name = 'CriticalValueError';
    this.code = details.code;
    this.severity = details.severity;
    this.cause = details.cause;
    this.context = details.context;
    this.timestamp = details.timestamp;
    this.retryable = details.retryable;
    this.suggestedAction = details.suggestedAction;
    this.alertLevel = details.alertLevel;

    // 保持正确的原型链
    Object.setPrototypeOf(this, CriticalValueError.prototype);

    // 捕获堆栈跟踪
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }

  /**
   * 转换为 JSON 格式
   */
  toJSON(): Record<string, unknown> {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      severity: this.severity,
      cause: this.cause
        ? {
            name: this.cause.name,
            message: this.cause.message,
          }
        : undefined,
      context: this.context,
      timestamp: this.timestamp.toISOString(),
      retryable: this.retryable,
      suggestedAction: this.suggestedAction,
      stack: this.stack,
    };
  }

  /**
   * 转换为用户友好的消息
   */
  toUserMessage(): string {
    let msg = this.message;
    if (this.suggestedAction) {
      msg += ` 建议操作: ${this.suggestedAction}`;
    }
    return msg;
  }
}

/**
 * 解析错误类
 */
export class ParseError extends CriticalValueError {
  public readonly line?: number;
  public readonly field?: string;
  public readonly rawValue?: unknown;

  constructor(
    message: string,
    options: {
      code?: ErrorCode;
      line?: number;
      field?: string;
      rawValue?: unknown;
      cause?: Error;
      context?: Record<string, unknown>;
    } = {}
  ) {
    super({
      code: options.code ?? ErrorCode.PARSE_ERROR,
      message,
      severity: ErrorSeverity.MEDIUM,
      cause: options.cause,
      context: {
        ...options.context,
        line: options.line,
        field: options.field,
        rawValue: options.rawValue,
      },
      timestamp: new Date(),
      retryable: false,
      suggestedAction: '请检查数据格式是否正确',
    });

    this.name = 'ParseError';
    this.line = options.line;
    this.field = options.field;
    this.rawValue = options.rawValue;

    Object.setPrototypeOf(this, ParseError.prototype);
  }
}

/**
 * 配置错误类
 */
export class ConfigError extends CriticalValueError {
  constructor(
    message: string,
    options: {
      code?: ErrorCode;
      cause?: Error;
      context?: Record<string, unknown>;
      suggestedAction?: string;
    } = {}
  ) {
    super({
      code: options.code ?? ErrorCode.INVALID_CONFIG,
      message,
      severity: ErrorSeverity.HIGH,
      cause: options.cause,
      context: options.context,
      timestamp: new Date(),
      retryable: false,
      suggestedAction: options.suggestedAction ?? '请检查配置文件格式和内容',
    });

    this.name = 'ConfigError';
    Object.setPrototypeOf(this, ConfigError.prototype);
  }
}

/**
 * 推送错误类
 */
export class PushError extends CriticalValueError {
  public readonly channel?: string;

  constructor(
    message: string,
    options: {
      code?: ErrorCode;
      channel?: string;
      cause?: Error;
      context?: Record<string, unknown>;
      retryable?: boolean;
      suggestedAction?: string;
    } = {}
  ) {
    super({
      code: options.code ?? ErrorCode.PUSH_FAILED,
      message,
      severity: ErrorSeverity.MEDIUM,
      cause: options.cause,
      context: {
        ...options.context,
        channel: options.channel,
      },
      timestamp: new Date(),
      retryable: options.retryable ?? true,
      suggestedAction: options.suggestedAction ?? '请检查推送配置和网络连接',
    });

    this.name = 'PushError';
    this.channel = options.channel;
    Object.setPrototypeOf(this, PushError.prototype);
  }
}

/**
 * 时间轴错误类
 */
export class TimelineError extends CriticalValueError {
  public readonly timelineId?: string;
  public readonly criticalValueId?: string;

  constructor(
    message: string,
    options: {
      code?: ErrorCode;
      timelineId?: string;
      criticalValueId?: string;
      cause?: Error;
      context?: Record<string, unknown>;
    } = {}
  ) {
    super({
      code: options.code ?? ErrorCode.TIMELINE_ERROR,
      message,
      severity: ErrorSeverity.MEDIUM,
      cause: options.cause,
      context: {
        ...options.context,
        timelineId: options.timelineId,
        criticalValueId: options.criticalValueId,
      },
      timestamp: new Date(),
      retryable: false,
      suggestedAction: '请检查时间轴数据完整性',
    });

    this.name = 'TimelineError';
    this.timelineId = options.timelineId;
    this.criticalValueId = options.criticalValueId;
    Object.setPrototypeOf(this, TimelineError.prototype);
  }
}

/**
 * 规则引擎错误类
 */
export class RuleError extends CriticalValueError {
  public readonly ruleId?: string;

  constructor(
    message: string,
    options: {
      code?: ErrorCode;
      ruleId?: string;
      cause?: Error;
      context?: Record<string, unknown>;
    } = {}
  ) {
    super({
      code: options.code ?? ErrorCode.RULE_ERROR,
      message,
      severity: ErrorSeverity.MEDIUM,
      cause: options.cause,
      context: {
        ...options.context,
        ruleId: options.ruleId,
      },
      timestamp: new Date(),
      retryable: false,
      suggestedAction: '请检查规则配置',
    });

    this.name = 'RuleError';
    this.ruleId = options.ruleId;
    Object.setPrototypeOf(this, RuleError.prototype);
  }
}

/**
 * 数据库错误类
 */
export class DatabaseError extends CriticalValueError {
  constructor(
    message: string,
    options: {
      code?: ErrorCode;
      cause?: Error;
      context?: Record<string, unknown>;
      retryable?: boolean;
    } = {}
  ) {
    super({
      code: options.code ?? ErrorCode.DB_ERROR,
      message,
      severity: ErrorSeverity.HIGH,
      cause: options.cause,
      context: options.context,
      timestamp: new Date(),
      retryable: options.retryable ?? true,
      suggestedAction: '请检查数据库连接配置',
    });

    this.name = 'DatabaseError';
    Object.setPrototypeOf(this, DatabaseError.prototype);
  }
}

/**
 * 文件系统错误类
 */
export class FileSystemError extends CriticalValueError {
  public readonly filePath?: string;

  constructor(
    message: string,
    options: {
      code?: ErrorCode;
      filePath?: string;
      cause?: Error;
      context?: Record<string, unknown>;
    } = {}
  ) {
    super({
      code: options.code ?? ErrorCode.FS_ERROR,
      message,
      severity: ErrorSeverity.MEDIUM,
      cause: options.cause,
      context: {
        ...options.context,
        filePath: options.filePath,
      },
      timestamp: new Date(),
      retryable: false,
      suggestedAction: '请检查文件路径和权限',
    });

    this.name = 'FileSystemError';
    this.filePath = options.filePath;
    Object.setPrototypeOf(this, FileSystemError.prototype);
  }
}

/**
 * 错误处理器配置
 */
export interface ErrorHandlerConfig {
  /** 是否记录错误日志 */
  logErrors: boolean;
  /** 是否在控制台打印错误 */
  consoleErrors: boolean;
  /** 重试次数 */
  maxRetries: number;
  /** 重试间隔（毫秒） */
  retryDelay: number;
  /** 重试退避因子 */
  retryBackoffFactor: number;
  /** 最大重试间隔（毫秒） */
  maxRetryDelay: number;
  /** 错误回调 */
  onError?: (error: CriticalValueError) => void;
  /** 恢复回调 */
  onRecovery?: (error: CriticalValueError, attempt: number) => void;
}

/**
 * 默认错误处理器配置
 */
const DEFAULT_ERROR_HANDLER_CONFIG: ErrorHandlerConfig = {
  logErrors: true,
  consoleErrors: true,
  maxRetries: 3,
  retryDelay: 1000,
  retryBackoffFactor: 2,
  maxRetryDelay: 30000,
};

/**
 * 错误处理器类
 */
export class ErrorHandler {
  private config: ErrorHandlerConfig;
  private logger: Logger;
  private errorHistory: CriticalValueError[] = [];
  private maxHistorySize: number = 100;

  constructor(config: Partial<ErrorHandlerConfig> = {}) {
    this.config = { ...DEFAULT_ERROR_HANDLER_CONFIG, ...config };
    this.logger = getLogger();
  }

  /**
   * 处理错误
   * @param error 错误对象
   * @param context 上下文信息
   */
  handle(error: Error | CriticalValueError, context?: Record<string, unknown>): CriticalValueError {
    // 转换为 CriticalValueError
    const cvError = error instanceof CriticalValueError ? error : this.wrapError(error, context);

    // 记录错误历史
    this.addToHistory(cvError);

    // 记录日志
    if (this.config.logErrors) {
      this.logError(cvError);
    }

    // 控制台输出
    if (this.config.consoleErrors) {
      this.printError(cvError);
    }

    // 调用错误回调
    if (this.config.onError) {
      try {
        this.config.onError(cvError);
      } catch (e) {
        this.logger.error('错误回调执行失败', { error: String(e) });
      }
    }

    return cvError;
  }

  /**
   * 带重试的执行
   * @param fn 要执行的函数
   * @param options 重试选项
   */
  async withRetry<T>(
    fn: () => Promise<T>,
    options: {
      maxRetries?: number;
      retryDelay?: number;
      retryBackoffFactor?: number;
      maxRetryDelay?: number;
      shouldRetry?: (error: Error) => boolean;
    } = {}
  ): Promise<T> {
    const maxRetries = options.maxRetries ?? this.config.maxRetries;
    const retryDelay = options.retryDelay ?? this.config.retryDelay;
    const retryBackoffFactor = options.retryBackoffFactor ?? this.config.retryBackoffFactor;
    const maxRetryDelay = options.maxRetryDelay ?? this.config.maxRetryDelay;
    const shouldRetry =
      options.shouldRetry ??
      ((error: Error) => {
        if (error instanceof CriticalValueError) {
          return error.retryable;
        }
        return true;
      });

    let lastError: Error | null = null;
    let currentDelay = retryDelay;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await fn();
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));

        // 检查是否应该重试
        if (attempt === maxRetries || !shouldRetry(lastError)) {
          throw this.handle(lastError);
        }

        // 调用恢复回调
        if (this.config.onRecovery && lastError instanceof CriticalValueError) {
          this.config.onRecovery(lastError, attempt + 1);
        }

        // 等待后重试
        this.logger.warn(`操作失败，${currentDelay}ms 后重试 (尝试 ${attempt + 1}/${maxRetries})`, {
          error: lastError.message,
        });

        await this.sleep(currentDelay);

        // 计算下次延迟（指数退避）
        currentDelay = Math.min(currentDelay * retryBackoffFactor, maxRetryDelay);
      }
    }

    throw this.handle(lastError!);
  }

  /**
   * 包装普通错误为 CriticalValueError
   */
  private wrapError(error: Error, context?: Record<string, unknown>): CriticalValueError {
    // 根据错误类型选择合适的错误类
    if (error.message.includes('ENOENT') || error.message.includes('no such file')) {
      return new FileSystemError(error.message, {
        code: ErrorCode.FS_FILE_NOT_FOUND,
        cause: error,
        context,
      });
    }

    if (error.message.includes('EACCES') || error.message.includes('permission denied')) {
      return new FileSystemError(error.message, {
        code: ErrorCode.FS_PERMISSION_DENIED,
        cause: error,
        context,
      });
    }

    if (
      error.message.includes('network') ||
      error.message.includes('ECONNREFUSED') ||
      error.message.includes('ETIMEDOUT')
    ) {
      return new PushError(error.message, {
        code: ErrorCode.PUSH_NETWORK_ERROR,
        cause: error,
        context,
        retryable: true,
      });
    }

    // 默认包装为通用错误
    return new CriticalValueError({
      code: ErrorCode.UNKNOWN,
      message: error.message,
      severity: ErrorSeverity.MEDIUM,
      cause: error,
      context,
      timestamp: new Date(),
      retryable: false,
    });
  }

  /**
   * 记录错误日志
   */
  private logError(error: CriticalValueError): void {
    const logData = {
      code: error.code,
      severity: error.severity,
      message: error.message,
      context: error.context,
      stack: error.stack,
    };

    switch (error.severity) {
      case ErrorSeverity.CRITICAL:
        this.logger.error('严重错误', logData);
        break;
      case ErrorSeverity.HIGH:
        this.logger.error('高级别错误', logData);
        break;
      case ErrorSeverity.MEDIUM:
        this.logger.warn('中级别错误', logData);
        break;
      case ErrorSeverity.LOW:
        this.logger.info('低级别错误', logData);
        break;
    }
  }

  /**
   * 控制台打印错误
   */
  private printError(error: CriticalValueError): void {
    const severityColors = {
      [ErrorSeverity.CRITICAL]: '\x1b[31m', // 红色
      [ErrorSeverity.HIGH]: '\x1b[35m', // 紫色
      [ErrorSeverity.MEDIUM]: '\x1b[33m', // 黄色
      [ErrorSeverity.LOW]: '\x1b[36m', // 青色
    };
    const resetColor = '\x1b[0m';

    const color = severityColors[error.severity];
    const prefix = `[${error.severity.toUpperCase()}]`;

    console.error(`${color}${prefix} ${error.message}${resetColor}`);

    if (error.context && Object.keys(error.context).length > 0) {
      console.error('  上下文:', error.context);
    }

    if (error.suggestedAction) {
      console.error(`  建议: ${error.suggestedAction}`);
    }

    if (error.cause) {
      console.error(`  原因: ${error.cause.message}`);
    }
  }

  /**
   * 添加到错误历史
   */
  private addToHistory(error: CriticalValueError): void {
    this.errorHistory.push(error);
    if (this.errorHistory.length > this.maxHistorySize) {
      this.errorHistory.shift();
    }
  }

  /**
   * 延迟函数
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * 获取错误历史
   */
  getErrorHistory(): CriticalValueError[] {
    return [...this.errorHistory];
  }

  /**
   * 清空错误历史
   */
  clearErrorHistory(): void {
    this.errorHistory = [];
  }

  /**
   * 获取错误统计
   */
  getErrorStats(): {
    total: number;
    bySeverity: Record<ErrorSeverity, number>;
    byCode: Record<number, number>;
  } {
    const bySeverity: Record<ErrorSeverity, number> = {
      [ErrorSeverity.LOW]: 0,
      [ErrorSeverity.MEDIUM]: 0,
      [ErrorSeverity.HIGH]: 0,
      [ErrorSeverity.CRITICAL]: 0,
    };

    const byCode: Record<number, number> = {};

    for (const error of this.errorHistory) {
      bySeverity[error.severity]++;
      byCode[error.code] = (byCode[error.code] ?? 0) + 1;
    }

    return {
      total: this.errorHistory.length,
      bySeverity,
      byCode,
    };
  }

  /**
   * 更新配置
   */
  updateConfig(config: Partial<ErrorHandlerConfig>): void {
    this.config = { ...this.config, ...config };
  }
}

// 单例管理
let errorHandlerInstance: ErrorHandler | null = null;

/**
 * 获取错误处理器实例
 */
export function getErrorHandler(): ErrorHandler {
  if (!errorHandlerInstance) {
    errorHandlerInstance = new ErrorHandler();
  }
  return errorHandlerInstance;
}

/**
 * 初始化错误处理器
 */
export function initErrorHandler(config: Partial<ErrorHandlerConfig> = {}): ErrorHandler {
  errorHandlerInstance = new ErrorHandler(config);
  return errorHandlerInstance;
}

/**
 * 重置错误处理器
 */
export function resetErrorHandler(): void {
  errorHandlerInstance = null;
}

/**
 * 创建新的错误处理器
 */
export function createErrorHandler(config: Partial<ErrorHandlerConfig> = {}): ErrorHandler {
  return new ErrorHandler(config);
}

/**
 * 便捷函数：处理错误
 */
export function handleError(
  error: Error | CriticalValueError,
  context?: Record<string, unknown>
): CriticalValueError {
  return getErrorHandler().handle(error, context);
}

/**
 * 便捷函数：带重试执行
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  options?: {
    maxRetries?: number;
    retryDelay?: number;
    retryBackoffFactor?: number;
    maxRetryDelay?: number;
    shouldRetry?: (error: Error) => boolean;
  }
): Promise<T> {
  return getErrorHandler().withRetry(fn, options);
}

/**
 * 断言函数
 */
export function assert(
  condition: boolean,
  message: string,
  code: ErrorCode = ErrorCode.INVALID_ARGUMENT
): asserts condition {
  if (!condition) {
    throw new CriticalValueError({
      code,
      message,
      severity: ErrorSeverity.MEDIUM,
      timestamp: new Date(),
      retryable: false,
    });
  }
}

/**
 * 类型守卫：判断是否为 CriticalValueError
 */
export function isCriticalValueError(error: unknown): error is CriticalValueError {
  return error instanceof CriticalValueError;
}

/**
 * 类型守卫：判断是否为可重试错误
 */
export function isRetryableError(error: unknown): boolean {
  if (error instanceof CriticalValueError) {
    return error.retryable;
  }
  return false;
}

/**
 * 从错误中提取错误代码
 */
export function getErrorCode(error: unknown): ErrorCode {
  if (error instanceof CriticalValueError) {
    return error.code;
  }
  return ErrorCode.UNKNOWN;
}

/**
 * 从错误中提取错误消息
 */
export function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

/**
 * 错误严重程度到预警级别的映射
 */
export function severityToAlertLevel(severity: ErrorSeverity): AlertLevel {
  switch (severity) {
    case ErrorSeverity.CRITICAL:
      return AlertLevel.CRITICAL;
    case ErrorSeverity.HIGH:
      return AlertLevel.ERROR;
    case ErrorSeverity.MEDIUM:
      return AlertLevel.WARNING;
    case ErrorSeverity.LOW:
      return AlertLevel.INFO;
  }
}
