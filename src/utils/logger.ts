/**
 * 日志系统模块
 * 提供完善的日志记录功能，支持日志级别、文件输出、日志轮转
 */

import * as fs from 'fs';
import * as path from 'path';
import dayjs from 'dayjs';

/**
 * 日志级别枚举
 */
export enum LogLevel {
  DEBUG = 'debug',
  INFO = 'info',
  WARN = 'warn',
  ERROR = 'error',
}

/**
 * 日志级别优先级映射
 */
const LOG_LEVEL_PRIORITY: Record<LogLevel, number> = {
  [LogLevel.DEBUG]: 0,
  [LogLevel.INFO]: 1,
  [LogLevel.WARN]: 2,
  [LogLevel.ERROR]: 3,
};

/**
 * 日志轮转配置
 */
export interface LogRotationConfig {
  /** 是否启用日志轮转 */
  enabled: boolean;
  /** 单个日志文件最大大小（字节），默认 10MB */
  maxSize: number;
  /** 保留的日志文件最大数量，默认 5 */
  maxFiles: number;
  /** 是否压缩旧日志文件 */
  compress?: boolean;
}

/**
 * 日志配置接口
 */
export interface LoggerConfig {
  /** 日志级别 */
  level?: 'debug' | 'info' | 'warn' | 'error';
  /** 日志文件路径 */
  file?: string;
  /** 是否输出到控制台 */
  console?: boolean;
  /** 日志格式 */
  format?: 'text' | 'json';
  /** 日志轮转配置 */
  rotation?: Partial<LogRotationConfig>;
  /** 日志前缀 */
  prefix?: string;
  /** 是否包含时间戳 */
  timestamp?: boolean;
}

/**
 * 日志条目接口
 */
interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  context?: Record<string, unknown>;
  error?: {
    message: string;
    stack?: string;
    name: string;
  };
}

/**
 * 默认日志轮转配置
 */
const DEFAULT_ROTATION_CONFIG: LogRotationConfig = {
  enabled: true,
  maxSize: 10 * 1024 * 1024, // 10MB
  maxFiles: 5,
  compress: false,
};

/**
 * 日志输出器类
 * 支持日志级别、文件输出、日志轮转
 */
export class Logger {
  private level: LogLevel;
  private enableConsole: boolean;
  private file?: string;
  private format: 'text' | 'json';
  private rotation: LogRotationConfig;
  private prefix: string;
  private includeTimestamp: boolean;
  private currentFileSize: number = 0;

  constructor(config?: LoggerConfig) {
    this.level = this.parseLogLevel(config?.level ?? 'info');
    this.enableConsole = config?.console ?? true;
    this.file = config?.file;
    this.format = config?.format ?? 'text';
    this.prefix = config?.prefix ?? '';
    this.includeTimestamp = config?.timestamp ?? true;
    this.rotation = {
      ...DEFAULT_ROTATION_CONFIG,
      ...config?.rotation,
    };

    // 初始化日志文件
    if (this.file) {
      this.initLogFile();
    }
  }

  /**
   * 解析日志级别
   */
  private parseLogLevel(level: string): LogLevel {
    switch (level.toLowerCase()) {
      case 'debug':
        return LogLevel.DEBUG;
      case 'info':
        return LogLevel.INFO;
      case 'warn':
        return LogLevel.WARN;
      case 'error':
        return LogLevel.ERROR;
      default:
        return LogLevel.INFO;
    }
  }

  /**
   * 初始化日志文件
   */
  private initLogFile(): void {
    if (!this.file) return;

    const dir = path.dirname(this.file);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    // 获取当前文件大小
    if (fs.existsSync(this.file)) {
      const stats = fs.statSync(this.file);
      this.currentFileSize = stats.size;
    } else {
      this.currentFileSize = 0;
    }
  }

  /**
   * 判断是否应该输出该级别的日志
   */
  private shouldLog(level: LogLevel): boolean {
    return LOG_LEVEL_PRIORITY[level] >= LOG_LEVEL_PRIORITY[this.level];
  }

  /**
   * 格式化日志消息
   */
  private formatMessage(entry: LogEntry): string {
    if (this.format === 'json') {
      return JSON.stringify(entry);
    }

    let output = '';
    if (this.includeTimestamp) {
      output += `[${entry.timestamp}] `;
    }
    output += `[${entry.level.toUpperCase().padEnd(5)}]`;
    if (this.prefix) {
      output += ` [${this.prefix}]`;
    }
    output += ` ${entry.message}`;

    if (entry.context && Object.keys(entry.context).length > 0) {
      output += ` ${JSON.stringify(entry.context)}`;
    }

    if (entry.error) {
      output += ` | Error: ${entry.error.message}`;
      if (entry.error.stack) {
        output += `\n${entry.error.stack}`;
      }
    }

    return output;
  }

  /**
   * 创建日志条目
   */
  private createEntry(
    level: LogLevel,
    message: string,
    context?: Record<string, unknown>,
    error?: Error
  ): LogEntry {
    const entry: LogEntry = {
      timestamp: dayjs().format('YYYY-MM-DD HH:mm:ss.SSS'),
      level,
      message,
      context,
    };

    if (error) {
      entry.error = {
        message: error.message,
        stack: error.stack,
        name: error.name,
      };
    }

    return entry;
  }

  /**
   * 检查并执行日志轮转
   */
  private checkRotation(): void {
    if (!this.file || !this.rotation.enabled) return;

    if (this.currentFileSize >= this.rotation.maxSize) {
      this.rotateLog();
    }
  }

  /**
   * 执行日志轮转
   */
  private rotateLog(): void {
    if (!this.file) return;

    try {
      const dir = path.dirname(this.file);
      const ext = path.extname(this.file);
      const base = path.basename(this.file, ext);

      // 删除最旧的日志文件
      const oldestFile = path.join(dir, `${base}.${this.rotation.maxFiles}${ext}`);
      if (fs.existsSync(oldestFile)) {
        fs.unlinkSync(oldestFile);
      }

      // 重命名现有日志文件
      for (let i = this.rotation.maxFiles - 1; i >= 1; i--) {
        const oldFile = path.join(dir, `${base}.${i}${ext}`);
        const newFile = path.join(dir, `${base}.${i + 1}${ext}`);
        if (fs.existsSync(oldFile)) {
          fs.renameSync(oldFile, newFile);
        }
      }

      // 重命名当前日志文件
      const firstBackup = path.join(dir, `${base}.1${ext}`);
      if (fs.existsSync(this.file)) {
        fs.renameSync(this.file, firstBackup);
      }

      // 创建新的日志文件
      this.currentFileSize = 0;
    } catch (err) {
      // 轮转失败时继续写入当前文件
      console.error('日志轮转失败:', err);
    }
  }

  /**
   * 写入日志到文件
   */
  private writeToFile(formattedMessage: string): void {
    if (!this.file) return;

    try {
      this.checkRotation();
      const messageWithNewline = formattedMessage + '\n';
      fs.appendFileSync(this.file, messageWithNewline, 'utf-8');
      this.currentFileSize += Buffer.byteLength(messageWithNewline, 'utf-8');
    } catch (err) {
      // 文件写入失败时输出到控制台
      console.error('日志文件写入失败:', err);
    }
  }

  /**
   * 输出日志
   */
  private log(
    level: LogLevel,
    message: string,
    context?: Record<string, unknown>,
    error?: Error
  ): void {
    if (!this.shouldLog(level)) {
      return;
    }

    const entry = this.createEntry(level, message, context, error);
    const formattedMessage = this.formatMessage(entry);

    if (this.enableConsole) {
      switch (level) {
        case LogLevel.DEBUG:
          console.debug(formattedMessage);
          break;
        case LogLevel.INFO:
          console.info(formattedMessage);
          break;
        case LogLevel.WARN:
          console.warn(formattedMessage);
          break;
        case LogLevel.ERROR:
          console.error(formattedMessage);
          break;
      }
    }

    this.writeToFile(formattedMessage);
  }

  /**
   * 输出调试日志
   */
  debug(message: string, context?: Record<string, unknown>): void {
    this.log(LogLevel.DEBUG, message, context);
  }

  /**
   * 输出信息日志
   */
  info(message: string, context?: Record<string, unknown>): void {
    this.log(LogLevel.INFO, message, context);
  }

  /**
   * 输出警告日志
   */
  warn(message: string, context?: Record<string, unknown>): void {
    this.log(LogLevel.WARN, message, context);
  }

  /**
   * 输出错误日志
   */
  error(message: string, error?: Error | unknown, context?: Record<string, unknown>): void {
    const errorObj = error instanceof Error ? error : undefined;
    const contextObj = error instanceof Error ? context : { ...context, error };
    this.log(LogLevel.ERROR, message, contextObj, errorObj);
  }

  /**
   * 设置日志级别
   */
  setLevel(level: LogLevel | string): void {
    this.level = typeof level === 'string' ? this.parseLogLevel(level) : level;
  }

  /**
   * 获取当前日志级别
   */
  getLevel(): LogLevel {
    return this.level;
  }

  /**
   * 设置日志文件
   */
  setFile(file: string): void {
    this.file = file;
    this.initLogFile();
  }

  /**
   * 启用/禁用控制台输出
   */
  setConsole(enabled: boolean): void {
    this.enableConsole = enabled;
  }

  /**
   * 设置日志格式
   */
  setFormat(format: 'text' | 'json'): void {
    this.format = format;
  }

  /**
   * 设置日志前缀
   */
  setPrefix(prefix: string): void {
    this.prefix = prefix;
  }

  /**
   * 清理旧日志文件
   */
  cleanOldLogs(): void {
    if (!this.file || !this.rotation.enabled) return;

    const dir = path.dirname(this.file);
    const ext = path.extname(this.file);
    const base = path.basename(this.file, ext);

    // 删除超过 maxFiles 的日志文件
    for (let i = this.rotation.maxFiles + 1; i <= 100; i++) {
      const oldFile = path.join(dir, `${base}.${i}${ext}`);
      if (fs.existsSync(oldFile)) {
        try {
          fs.unlinkSync(oldFile);
        } catch {
          // 忽略删除失败
        }
      }
    }
  }

  /**
   * 获取日志文件列表
   */
  getLogFiles(): string[] {
    if (!this.file) return [];

    const dir = path.dirname(this.file);
    const ext = path.extname(this.file);
    const base = path.basename(this.file, ext);

    const files: string[] = [];
    if (fs.existsSync(this.file)) {
      files.push(this.file);
    }

    for (let i = 1; i <= this.rotation.maxFiles; i++) {
      const backupFile = path.join(dir, `${base}.${i}${ext}`);
      if (fs.existsSync(backupFile)) {
        files.push(backupFile);
      }
    }

    return files.sort();
  }

  /**
   * 创建子日志器
   */
  child(prefix: string): Logger {
    return new Logger({
      level: this.level as 'debug' | 'info' | 'warn' | 'error',
      file: this.file,
      console: this.enableConsole,
      format: this.format,
      rotation: this.rotation,
      prefix: this.prefix ? `${this.prefix}:${prefix}` : prefix,
      timestamp: this.includeTimestamp,
    });
  }
}

// 默认日志实例
let defaultLogger: Logger = new Logger();

/**
 * 获取默认日志实例
 */
export function getLogger(): Logger {
  return defaultLogger;
}

/**
 * 设置默认日志实例
 */
export function setLogger(logger: Logger): void {
  defaultLogger = logger;
}

/**
 * 创建日志实例
 */
export function createLogger(config?: LoggerConfig): Logger {
  return new Logger(config);
}

/**
 * 初始化默认日志器
 */
export function initLogger(config?: LoggerConfig): Logger {
  defaultLogger = new Logger(config);
  return defaultLogger;
}

/**
 * 重置默认日志器
 */
export function resetLogger(): void {
  defaultLogger = new Logger();
}

// 便捷方法：直接使用默认日志器
export const logger = {
  debug: (message: string, context?: Record<string, unknown>) =>
    defaultLogger.debug(message, context),
  info: (message: string, context?: Record<string, unknown>) =>
    defaultLogger.info(message, context),
  warn: (message: string, context?: Record<string, unknown>) =>
    defaultLogger.warn(message, context),
  error: (message: string, error?: Error | unknown, context?: Record<string, unknown>) =>
    defaultLogger.error(message, error, context),
  setLevel: (level: LogLevel | string) => defaultLogger.setLevel(level),
  getLevel: () => defaultLogger.getLevel(),
  setFile: (file: string) => defaultLogger.setFile(file),
  setConsole: (enabled: boolean) => defaultLogger.setConsole(enabled),
  setFormat: (format: 'text' | 'json') => defaultLogger.setFormat(format),
  setPrefix: (prefix: string) => defaultLogger.setPrefix(prefix),
  child: (prefix: string) => defaultLogger.child(prefix),
};

export default Logger;
