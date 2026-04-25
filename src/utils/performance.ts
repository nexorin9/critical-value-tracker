/**
 * 性能优化模块
 * 提供流式处理、批量处理优化、缓存机制和并发处理
 */

import * as fs from 'fs';
import { pipeline } from 'stream/promises';
import { Transform } from 'stream';
import { parse } from 'csv-parse';
import { CriticalValue, ParseError } from '../types';
import { getLogger } from './logger';

// ============================================================================
// 流式处理（大文件）
// ============================================================================

/**
 * 流式 CSV 解析器配置
 */
export interface StreamParserConfig {
  /** 分隔符 */
  delimiter?: string;
  /** 是否有表头 */
  hasHeader?: boolean;
  /** 编码 */
  encoding?: BufferEncoding;
  /** 批处理大小 */
  batchSize?: number;
  /** 字段映射 */
  fieldMapping?: Record<string, string>;
}

/**
 * 流式 CSV 解析器
 * 用于处理大文件，避免内存溢出
 */
export class StreamCsvParser {
  private config: Required<StreamParserConfig>;
  private logger = getLogger();

  constructor(config: StreamParserConfig = {}) {
    this.config = {
      delimiter: config.delimiter || ',',
      hasHeader: config.hasHeader !== false,
      encoding: config.encoding || 'utf-8',
      batchSize: config.batchSize || 1000,
      fieldMapping: config.fieldMapping || {},
    };
  }

  /**
   * 流式解析 CSV 文件
   * @param filePath 文件路径
   * @param onBatch 批处理回调函数
   * @param onProgress 进度回调函数
   * @returns 解析统计信息
   */
  async parseFileStream(
    filePath: string,
    onBatch: (batch: CriticalValue[], batchIndex: number) => Promise<void> | void,
    onProgress?: (progress: { processed: number; total: number }) => void
  ): Promise<{ total: number; successCount: number; failCount: number; duration: number }> {
    const startTime = Date.now();
    let total = 0;
    let successCount = 0;
    let failCount = 0;
    let batchIndex = 0;
    const batch: CriticalValue[] = [];
    const errors: ParseError[] = [];

    // 获取文件大小用于进度计算
    const stats = fs.statSync(filePath);
    const fileSize = stats.size;

    // 创建可读流
    const fileStream = fs.createReadStream(filePath, { encoding: this.config.encoding });

    // 创建 CSV 解析流
    const csvStream = parse({
      columns: this.config.hasHeader,
      skip_empty_lines: true,
      trim: true,
      delimiter: this.config.delimiter,
      relax_quotes: true,
      relax_column_count: true,
    });

    // 创建批处理转换流
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const self = this;
    const batchTransform = new Transform({
      objectMode: true,
      async transform(record: Record<string, string>, _encoding: string, callback: () => void) {
        total++;
        try {
          // 简化解析，只提取基本字段
          const criticalValue = self.parseRecord(record, total, errors);
          if (criticalValue) {
            batch.push(criticalValue);
            successCount++;

            // 达到批处理大小时，调用回调
            if (batch.length >= self.config.batchSize) {
              await onBatch([...batch], batchIndex);
              batchIndex++;
              batch.length = 0; // 清空批次
            }
          } else {
            failCount++;
          }
        } catch (error) {
          failCount++;
          errors.push({
            line: total,
            message: error instanceof Error ? error.message : String(error),
          });
        }

        // 更新进度
        if (onProgress && fileStream.bytesRead) {
          onProgress({ processed: total, total: Math.round(fileSize / 200) }); // 估算总行数
        }

        callback();
      },
      async flush(callback: () => void) {
        // 处理剩余的批次
        if (batch.length > 0) {
          await onBatch([...batch], batchIndex);
        }
        callback();
      },
    });

    // 使用 pipeline 处理流
    await pipeline(fileStream, csvStream, batchTransform);

    const duration = Date.now() - startTime;
    this.logger.info(`流式 CSV 解析完成: ${successCount}/${total} 条记录成功, 耗时 ${duration}ms`);

    return { total, successCount, failCount, duration };
  }

  /**
   * 解析单条记录（简化版）
   */
  private parseRecord(
    record: Record<string, string>,
    lineNum: number,
    errors: ParseError[]
  ): CriticalValue | null {
    const mapping = this.config.fieldMapping;

    const getFieldValue = (fieldName: string): string | undefined => {
      const csvField = mapping[fieldName];
      if (!csvField) return undefined;
      return record[csvField];
    };

    // 必填字段验证
    const id = getFieldValue('id') || record['id'];
    const patientId = getFieldValue('patientId') || record['patient_id'];
    const patientName = getFieldValue('patientName') || record['patient_name'];
    const testCode = getFieldValue('testCode') || record['test_code'];
    const testName = getFieldValue('testName') || record['test_name'];
    const issuedAtStr = getFieldValue('issuedAt') || record['issued_at'];

    if (!id || !patientId || !patientName || !testCode || !testName || !issuedAtStr) {
      errors.push({
        line: lineNum,
        message: '必填字段缺失',
      });
      return null;
    }

    // 解析日期
    const issuedAt = new Date(issuedAtStr);
    if (isNaN(issuedAt.getTime())) {
      errors.push({
        line: lineNum,
        field: 'issuedAt',
        message: '日期解析失败',
        rawValue: issuedAtStr,
      });
      return null;
    }

    // 构建危急值对象
    return {
      id,
      patientId,
      patientName,
      testCode,
      testName,
      resultValue: getFieldValue('resultValue') || record['result_value'] || '',
      criticalType: (getFieldValue('criticalType') || record['critical_type'] || 'high') as
        | 'high'
        | 'low',
      specimenId: '',
      departmentCode: getFieldValue('departmentCode') || record['department_code'] || '',
      departmentName: getFieldValue('departmentName') || record['department_name'] || '',
      issuedAt,
      receivedAt: this.parseOptionalDate(getFieldValue('receivedAt') || record['received_at']),
      viewedAt: this.parseOptionalDate(getFieldValue('viewedAt') || record['viewed_at']),
      confirmedAt: this.parseOptionalDate(getFieldValue('confirmedAt') || record['confirmed_at']),
      handledAt: this.parseOptionalDate(getFieldValue('handledAt') || record['handled_at']),
      closedAt: this.parseOptionalDate(getFieldValue('closedAt') || record['closed_at']),
      status: 'issued',
      raw: { ...record },
    } as CriticalValue;
  }

  /**
   * 解析可选日期字段
   */
  private parseOptionalDate(value: string | undefined): Date | undefined {
    if (!value) return undefined;
    const date = new Date(value);
    return isNaN(date.getTime()) ? undefined : date;
  }
}

// ============================================================================
// 批量处理优化
// ============================================================================

/**
 * 批量处理器配置
 */
export interface BatchProcessorConfig {
  /** 批处理大小 */
  batchSize: number;
  /** 批处理间隔（毫秒） */
  batchInterval?: number;
  /** 最大并发批数 */
  maxConcurrentBatches?: number;
}

/**
 * 批量处理器
 * 优化大批量数据的处理效率
 */
export class BatchProcessor<T, R> {
  private config: Required<BatchProcessorConfig>;
  private logger = getLogger();

  constructor(config: BatchProcessorConfig) {
    this.config = {
      batchSize: config.batchSize,
      batchInterval: config.batchInterval || 0,
      maxConcurrentBatches: config.maxConcurrentBatches || 4,
    };
  }

  /**
   * 批量处理数据
   * @param items 数据项列表
   * @param processor 处理函数
   * @returns 处理结果列表
   */
  async process(
    items: T[],
    processor: (batch: T[], batchIndex: number) => Promise<R[]>
  ): Promise<R[]> {
    const results: R[] = [];
    const batches = this.createBatches(items);
    const totalBatches = batches.length;

    this.logger.info(`开始批量处理: ${items.length} 条数据, ${totalBatches} 个批次`);

    // 并发处理批次
    const activeBatches: Promise<void>[] = [];
    let batchIndex = 0;

    for (const batch of batches) {
      // 等待有空闲的并发槽位
      while (activeBatches.length >= this.config.maxConcurrentBatches) {
        await Promise.race(activeBatches);
      }

      const currentIndex = batchIndex++;
      const batchPromise = this.processBatch(batch, currentIndex, processor, results);
      activeBatches.push(batchPromise);

      // 清理已完成的批次
      batchPromise.finally(() => {
        const index = activeBatches.indexOf(batchPromise);
        if (index > -1) {
          activeBatches.splice(index, 1);
        }
      });

      // 批处理间隔
      if (this.config.batchInterval > 0) {
        await new Promise(resolve => setTimeout(resolve, this.config.batchInterval));
      }
    }

    // 等待所有批次完成
    await Promise.all(activeBatches);

    this.logger.info(`批量处理完成: ${results.length} 条结果`);
    return results;
  }

  /**
   * 处理单个批次
   */
  private async processBatch(
    batch: T[],
    batchIndex: number,
    processor: (batch: T[], batchIndex: number) => Promise<R[]>,
    results: R[]
  ): Promise<void> {
    const batchResults = await processor(batch, batchIndex);
    results.push(...batchResults);
  }

  /**
   * 创建批次
   */
  private createBatches(items: T[]): T[][] {
    const batches: T[][] = [];
    for (let i = 0; i < items.length; i += this.config.batchSize) {
      batches.push(items.slice(i, i + this.config.batchSize));
    }
    return batches;
  }
}

/**
 * 创建批量处理器
 */
export function createBatchProcessor<T, R>(config: BatchProcessorConfig): BatchProcessor<T, R> {
  return new BatchProcessor<T, R>(config);
}

// ============================================================================
// 缓存机制
// ============================================================================

/**
 * 缓存项
 */
interface CacheItem<T> {
  data: T;
  timestamp: number;
  ttl: number;
  hits: number;
}

/**
 * 缓存配置
 */
export interface CacheConfig {
  /** 最大缓存项数 */
  maxSize?: number;
  /** 默认 TTL（毫秒） */
  defaultTtl?: number;
  /** 清理间隔（毫秒） */
  cleanupInterval?: number;
}

/**
 * LRU 缓存
 * 带过期时间和大小限制的缓存
 */
export class LRUCache<T> {
  private cache = new Map<string, CacheItem<T>>();
  private config: Required<CacheConfig>;
  private logger = getLogger();
  private cleanupTimer?: NodeJS.Timeout;

  constructor(config: CacheConfig = {}) {
    this.config = {
      maxSize: config.maxSize || 1000,
      defaultTtl: config.defaultTtl || 5 * 60 * 1000, // 5 分钟
      cleanupInterval: config.cleanupInterval || 60 * 1000, // 1 分钟
    };

    // 启动定时清理
    this.startCleanup();
  }

  /**
   * 获取缓存
   */
  get(key: string): T | undefined {
    const item = this.cache.get(key);
    if (!item) {
      return undefined;
    }

    // 检查是否过期
    if (this.isExpired(item)) {
      this.cache.delete(key);
      return undefined;
    }

    // 更新命中次数
    item.hits++;
    return item.data;
  }

  /**
   * 设置缓存
   */
  set(key: string, data: T, ttl?: number): void {
    // 检查是否需要淘汰
    if (this.cache.size >= this.config.maxSize) {
      this.evict();
    }

    this.cache.set(key, {
      data,
      timestamp: Date.now(),
      ttl: ttl ?? this.config.defaultTtl,
      hits: 0,
    });
  }

  /**
   * 检查缓存是否存在
   */
  has(key: string): boolean {
    const item = this.cache.get(key);
    if (!item) {
      return false;
    }

    if (this.isExpired(item)) {
      this.cache.delete(key);
      return false;
    }

    return true;
  }

  /**
   * 删除缓存
   */
  delete(key: string): boolean {
    return this.cache.delete(key);
  }

  /**
   * 清空缓存
   */
  clear(): void {
    this.cache.clear();
  }

  /**
   * 获取缓存大小
   */
  get size(): number {
    return this.cache.size;
  }

  /**
   * 获取缓存统计信息
   */
  getStats(): {
    size: number;
    maxSize: number;
    totalHits: number;
    avgAge: number;
  } {
    let totalHits = 0;
    let totalAge = 0;
    const now = Date.now();

    for (const item of this.cache.values()) {
      totalHits += item.hits;
      totalAge += now - item.timestamp;
    }

    return {
      size: this.cache.size,
      maxSize: this.config.maxSize,
      totalHits,
      avgAge: this.cache.size > 0 ? totalAge / this.cache.size : 0,
    };
  }

  /**
   * 获取或设置缓存（带加载函数）
   */
  async getOrSet(key: string, loader: () => Promise<T>, ttl?: number): Promise<T> {
    const cached = this.get(key);
    if (cached !== undefined) {
      return cached;
    }

    const data = await loader();
    this.set(key, data, ttl);
    return data;
  }

  /**
   * 检查是否过期
   */
  private isExpired(item: CacheItem<T>): boolean {
    return Date.now() - item.timestamp > item.ttl;
  }

  /**
   * 淘汰最少使用的缓存项
   */
  private evict(): void {
    // 找到命中次数最少的项
    let minHits = Infinity;
    let oldestKey: string | undefined;
    let oldestTimestamp = Infinity;

    for (const [key, item] of this.cache.entries()) {
      if (item.hits < minHits || (item.hits === minHits && item.timestamp < oldestTimestamp)) {
        minHits = item.hits;
        oldestTimestamp = item.timestamp;
        oldestKey = key;
      }
    }

    if (oldestKey) {
      this.cache.delete(oldestKey);
      this.logger.debug(`缓存淘汰: ${oldestKey}`);
    }
  }

  /**
   * 清理过期缓存
   */
  private cleanup(): void {
    let cleaned = 0;

    for (const [key, item] of this.cache.entries()) {
      if (this.isExpired(item)) {
        this.cache.delete(key);
        cleaned++;
      }
    }

    if (cleaned > 0) {
      this.logger.debug(`缓存清理: ${cleaned} 个过期项`);
    }
  }

  /**
   * 启动定时清理
   */
  private startCleanup(): void {
    this.cleanupTimer = setInterval(() => {
      this.cleanup();
    }, this.config.cleanupInterval);
  }

  /**
   * 停止定时清理
   */
  stopCleanup(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = undefined;
    }
  }
}

/**
 * 创建 LRU 缓存
 */
export function createLRUCache<T>(config?: CacheConfig): LRUCache<T> {
  return new LRUCache<T>(config);
}

// ============================================================================
// 并发处理
// ============================================================================

/**
 * 并发执行器配置
 */
export interface ConcurrentExecutorConfig {
  /** 最大并发数 */
  maxConcurrency: number;
  /** 任务超时时间（毫秒） */
  timeout?: number;
  /** 失败重试次数 */
  retryCount?: number;
  /** 重试间隔（毫秒） */
  retryInterval?: number;
}

/**
 * 任务执行结果
 */
export interface TaskResult<T> {
  success: boolean;
  result?: T;
  error?: Error;
  retries: number;
  duration: number;
}

/**
 * 并发执行器
 * 控制任务的并发执行
 */
export class ConcurrentExecutor {
  private config: Required<ConcurrentExecutorConfig>;
  private logger = getLogger();

  constructor(config: ConcurrentExecutorConfig) {
    this.config = {
      maxConcurrency: config.maxConcurrency,
      timeout: config.timeout || 30000,
      retryCount: config.retryCount || 0,
      retryInterval: config.retryInterval || 1000,
    };
  }

  /**
   * 并发执行任务列表
   * @param tasks 任务函数列表
   * @returns 执行结果列表
   */
  async executeAll<T>(tasks: (() => Promise<T>)[]): Promise<TaskResult<T>[]> {
    const results: TaskResult<T>[] = [];
    const executing: Promise<void>[] = [];
    let taskIndex = 0;

    const runNext = async (): Promise<void> => {
      while (taskIndex < tasks.length) {
        const index = taskIndex++;
        const task = tasks[index];
        const result = await this.executeWithRetry(task);
        results[index] = result;
      }
    };

    // 启动并发执行
    for (let i = 0; i < Math.min(this.config.maxConcurrency, tasks.length); i++) {
      executing.push(runNext());
    }

    await Promise.all(executing);
    return results;
  }

  /**
   * 并发执行任务列表（带进度回调）
   */
  async executeWithProgress<T>(
    tasks: (() => Promise<T>)[],
    onProgress?: (completed: number, total: number) => void
  ): Promise<TaskResult<T>[]> {
    const results: TaskResult<T>[] = new Array(tasks.length);
    let completed = 0;
    const executing: Promise<void>[] = [];
    let taskIndex = 0;

    const runNext = async (): Promise<void> => {
      while (taskIndex < tasks.length) {
        const index = taskIndex++;
        const task = tasks[index];
        const result = await this.executeWithRetry(task);
        results[index] = result;
        completed++;
        if (onProgress) {
          onProgress(completed, tasks.length);
        }
      }
    };

    for (let i = 0; i < Math.min(this.config.maxConcurrency, tasks.length); i++) {
      executing.push(runNext());
    }

    await Promise.all(executing);
    return results;
  }

  /**
   * 执行单个任务（带重试和超时）
   */
  private async executeWithRetry<T>(task: () => Promise<T>): Promise<TaskResult<T>> {
    const startTime = Date.now();
    let retries = 0;
    let lastError: Error | undefined;

    for (let attempt = 0; attempt <= this.config.retryCount; attempt++) {
      try {
        const result = await this.executeWithTimeout(task);
        return {
          success: true,
          result,
          retries: attempt,
          duration: Date.now() - startTime,
        };
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        retries = attempt;

        if (attempt < this.config.retryCount) {
          this.logger.warn(
            `任务执行失败，准备重试 (${attempt + 1}/${this.config.retryCount}): ${lastError.message}`
          );
          await new Promise(resolve => setTimeout(resolve, this.config.retryInterval));
        }
      }
    }

    return {
      success: false,
      error: lastError,
      retries,
      duration: Date.now() - startTime,
    };
  }

  /**
   * 执行任务（带超时）
   */
  private async executeWithTimeout<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timeoutId = setTimeout(() => {
        reject(new Error(`任务执行超时 (${this.config.timeout}ms)`));
      }, this.config.timeout);

      task()
        .then(result => {
          clearTimeout(timeoutId);
          resolve(result);
        })
        .catch(error => {
          clearTimeout(timeoutId);
          reject(error);
        });
    });
  }
}

/**
 * 创建并发执行器
 */
export function createConcurrentExecutor(config: ConcurrentExecutorConfig): ConcurrentExecutor {
  return new ConcurrentExecutor(config);
}

// ============================================================================
// 性能监控
// ============================================================================

/**
 * 性能指标
 */
export interface PerformanceMetrics {
  /** 操作名称 */
  operation: string;
  /** 开始时间 */
  startTime: number;
  /** 结束时间 */
  endTime?: number;
  /** 持续时间 */
  duration?: number;
  /** 处理数量 */
  count: number;
  /** 成功数量 */
  successCount: number;
  /** 失败数量 */
  failCount: number;
  /** 内存使用（MB） */
  memoryUsage?: number;
}

/**
 * 性能监控器
 */
export class PerformanceMonitor {
  private metrics = new Map<string, PerformanceMetrics>();
  private logger = getLogger();

  /**
   * 开始监控
   */
  start(operation: string): void {
    this.metrics.set(operation, {
      operation,
      startTime: Date.now(),
      count: 0,
      successCount: 0,
      failCount: 0,
      memoryUsage: process.memoryUsage().heapUsed / 1024 / 1024,
    });
  }

  /**
   * 结束监控
   */
  end(
    operation: string,
    count: number,
    successCount: number,
    failCount: number
  ): PerformanceMetrics {
    const metric = this.metrics.get(operation);
    if (!metric) {
      throw new Error(`未找到操作: ${operation}`);
    }

    metric.endTime = Date.now();
    metric.duration = metric.endTime - metric.startTime;
    metric.count = count;
    metric.successCount = successCount;
    metric.failCount = failCount;
    metric.memoryUsage = process.memoryUsage().heapUsed / 1024 / 1024;

    this.logger.info(
      `性能统计 [${operation}]: 耗时 ${metric.duration}ms, ` +
        `处理 ${count} 条, 成功 ${successCount}, 失败 ${failCount}, ` +
        `内存 ${metric.memoryUsage.toFixed(2)}MB`
    );

    return metric;
  }

  /**
   * 获取所有指标
   */
  getMetrics(): PerformanceMetrics[] {
    return Array.from(this.metrics.values());
  }

  /**
   * 清除指标
   */
  clear(): void {
    this.metrics.clear();
  }
}

/**
 * 创建性能监控器
 */
export function createPerformanceMonitor(): PerformanceMonitor {
  return new PerformanceMonitor();
}

// ============================================================================
// 便捷函数
// ============================================================================

/**
 * 流式解析 CSV 文件
 */
export async function streamParseCsv(
  filePath: string,
  onBatch: (batch: CriticalValue[], batchIndex: number) => Promise<void> | void,
  config?: StreamParserConfig
): Promise<{ total: number; successCount: number; failCount: number; duration: number }> {
  const parser = new StreamCsvParser(config);
  return parser.parseFileStream(filePath, onBatch);
}

/**
 * 批量处理数据
 */
export async function batchProcess<T, R>(
  items: T[],
  processor: (batch: T[], batchIndex: number) => Promise<R[]>,
  batchSize: number = 100
): Promise<R[]> {
  const batchProcessor = new BatchProcessor<T, R>({ batchSize });
  return batchProcessor.process(items, processor);
}

/**
 * 并发执行任务
 */
export async function concurrentExecute<T>(
  tasks: (() => Promise<T>)[],
  maxConcurrency: number = 4
): Promise<TaskResult<T>[]> {
  const executor = new ConcurrentExecutor({ maxConcurrency });
  return executor.executeAll(tasks);
}
