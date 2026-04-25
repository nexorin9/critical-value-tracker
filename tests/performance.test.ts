/**
 * 性能优化模块单元测试
 */

import * as fs from 'fs';
import * as path from 'path';
import {
  StreamCsvParser,
  BatchProcessor,
  LRUCache,
  ConcurrentExecutor,
  createBatchProcessor,
  createLRUCache,
  createConcurrentExecutor,
  createPerformanceMonitor,
  batchProcess,
  concurrentExecute
} from '../src/utils/performance';

// 测试数据目录
const TEST_DATA_DIR = path.join(__dirname, 'test-data');

// 确保测试数据目录存在
beforeAll(() => {
  if (!fs.existsSync(TEST_DATA_DIR)) {
    fs.mkdirSync(TEST_DATA_DIR, { recursive: true });
  }
});

// 清理测试数据
afterAll(() => {
  if (fs.existsSync(TEST_DATA_DIR)) {
    fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true });
  }
});

describe('StreamCsvParser', () => {
  const createTestCsv = (filename: string, rowCount: number): string => {
    const filePath = path.join(TEST_DATA_DIR, filename);
    const lines = ['id,patient_id,patient_name,test_code,test_name,result_value,critical_type,issued_at,department_name'];
    for (let i = 1; i <= rowCount; i++) {
      lines.push(`CV${i},P${i},患者${i},TEST${i},检验项目${i},${100 + i},high,2024-01-01 08:00:00,内科`);
    }
    fs.writeFileSync(filePath, lines.join('\n'), 'utf-8');
    return filePath;
  };

  describe('parseFileStream', () => {
    it('应该正确解析 CSV 文件', async () => {
      const filePath = createTestCsv('test-small.csv', 10);
      const parser = new StreamCsvParser();
      const batches: any[][] = [];
      const batchIndexes: number[] = [];

      const result = await parser.parseFileStream(
        filePath,
        async (batch, batchIndex) => {
          batches.push(batch);
          batchIndexes.push(batchIndex);
        }
      );

      expect(result.successCount).toBe(10);
      expect(result.failCount).toBe(0);
      expect(batches.length).toBeGreaterThan(0);
      expect(batches.flat().length).toBe(10);
    });

    it('应该支持自定义批处理大小', async () => {
      const filePath = createTestCsv('test-batch.csv', 50);
      const parser = new StreamCsvParser({ batchSize: 10 });
      const batchSizes: number[] = [];

      await parser.parseFileStream(
        filePath,
        async (batch) => {
          batchSizes.push(batch.length);
        }
      );

      // 应该有 5 个批次，每批 10 条
      expect(batchSizes.length).toBe(5);
      expect(batchSizes.every(size => size === 10)).toBe(true);
    });

    it('应该支持进度回调', async () => {
      const filePath = createTestCsv('test-progress.csv', 20);
      const parser = new StreamCsvParser({ batchSize: 5 });
      const progressUpdates: { processed: number; total: number }[] = [];

      await parser.parseFileStream(
        filePath,
        async () => {},
        (progress) => {
          progressUpdates.push(progress);
        }
      );

      expect(progressUpdates.length).toBeGreaterThan(0);
    });

    it('应该处理空文件', async () => {
      const filePath = path.join(TEST_DATA_DIR, 'empty.csv');
      fs.writeFileSync(filePath, 'id,patient_id\n', 'utf-8');

      const parser = new StreamCsvParser();
      const result = await parser.parseFileStream(filePath, async () => {});

      expect(result.total).toBe(0);
      expect(result.successCount).toBe(0);
    });

    it('应该处理字段缺失的记录', async () => {
      const filePath = path.join(TEST_DATA_DIR, 'missing-fields.csv');
      const content = `id,patient_id,patient_name,test_code,test_name,issued_at
CV1,P1,患者1,TEST1,检验项目1,2024-01-01 08:00:00
,P2,患者2,TEST2,检验项目2,2024-01-01 08:00:00
CV3,P3,,TEST3,检验项目3,2024-01-01 08:00:00`;
      fs.writeFileSync(filePath, content, 'utf-8');

      const parser = new StreamCsvParser();
      const result = await parser.parseFileStream(filePath, async () => {});

      expect(result.successCount).toBe(1);
      expect(result.failCount).toBe(2);
    });
  });
});

describe('BatchProcessor', () => {
  describe('process', () => {
    it('应该正确批量处理数据', async () => {
      const items = Array.from({ length: 100 }, (_, i) => ({ id: i, value: `item${i}` }));
      const processor = createBatchProcessor<{ id: number; value: string }, { id: number; processed: boolean }>({
        batchSize: 20
      });

      const results = await processor.process(items, async (batch) => {
        return batch.map(item => ({ id: item.id, processed: true }));
      });

      expect(results.length).toBe(100);
      expect(results.every(r => r.processed)).toBe(true);
    });

    it('应该支持并发处理', async () => {
      const items = Array.from({ length: 50 }, (_, i) => ({ id: i }));
      const processor = new BatchProcessor<{ id: number }, { id: number; batch: number }>({
        batchSize: 10,
        maxConcurrentBatches: 2
      });

      const batchOrder: number[] = [];
      const results = await processor.process(items, async (batch, batchIndex) => {
        batchOrder.push(batchIndex);
        return batch.map(item => ({ id: item.id, batch: batchIndex }));
      });

      expect(results.length).toBe(50);
      expect(batchOrder.length).toBe(5);
    });

    it('应该处理空数据', async () => {
      const processor = createBatchProcessor({ batchSize: 10 });
      const results = await processor.process([], async () => []);
      expect(results.length).toBe(0);
    });

    it('应该支持批处理间隔', async () => {
      const items = Array.from({ length: 30 }, (_, i) => ({ id: i }));
      const processor = new BatchProcessor({ batchSize: 10, batchInterval: 50 });

      const startTime = Date.now();
      await processor.process(items, async (batch) => batch);
      const duration = Date.now() - startTime;

      // 3 个批次，间隔 50ms，总时间应该 >= 100ms
      expect(duration).toBeGreaterThanOrEqual(100);
    });
  });
});

describe('LRUCache', () => {
  describe('基本操作', () => {
    it('应该正确设置和获取缓存', () => {
      const cache = createLRUCache<string>();
      cache.set('key1', 'value1');
      expect(cache.get('key1')).toBe('value1');
    });

    it('应该返回 undefined 对于不存在的键', () => {
      const cache = createLRUCache<string>();
      expect(cache.get('nonexistent')).toBeUndefined();
    });

    it('应该正确检查缓存是否存在', () => {
      const cache = createLRUCache<string>();
      cache.set('key1', 'value1');
      expect(cache.has('key1')).toBe(true);
      expect(cache.has('key2')).toBe(false);
    });

    it('应该正确删除缓存', () => {
      const cache = createLRUCache<string>();
      cache.set('key1', 'value1');
      expect(cache.delete('key1')).toBe(true);
      expect(cache.get('key1')).toBeUndefined();
    });

    it('应该正确清空缓存', () => {
      const cache = createLRUCache<string>();
      cache.set('key1', 'value1');
      cache.set('key2', 'value2');
      cache.clear();
      expect(cache.size).toBe(0);
    });
  });

  describe('TTL 过期', () => {
    it('应该正确处理过期缓存', async () => {
      const cache = new LRUCache<string>({ defaultTtl: 100 });
      cache.set('key1', 'value1');

      expect(cache.get('key1')).toBe('value1');

      // 等待过期
      await new Promise(resolve => setTimeout(resolve, 150));

      expect(cache.get('key1')).toBeUndefined();
    });

    it('应该支持自定义 TTL', async () => {
      const cache = createLRUCache<string>({ defaultTtl: 1000 });
      cache.set('key1', 'value1', 100);

      await new Promise(resolve => setTimeout(resolve, 150));

      expect(cache.get('key1')).toBeUndefined();
    });
  });

  describe('大小限制和淘汰', () => {
    it('应该在达到最大大小时淘汰缓存', () => {
      const cache = new LRUCache<string>({ maxSize: 3 });
      cache.set('key1', 'value1');
      cache.set('key2', 'value2');
      cache.set('key3', 'value3');
      cache.set('key4', 'value4'); // 应该淘汰一个

      expect(cache.size).toBe(3);
    });
  });

  describe('getOrSet', () => {
    it('应该返回已缓存的值', async () => {
      const cache = createLRUCache<string>();
      cache.set('key1', 'value1');

      const result = await cache.getOrSet('key1', async () => 'newValue');
      expect(result).toBe('value1');
    });

    it('应该在缓存不存在时加载并缓存', async () => {
      const cache = createLRUCache<string>();

      const result = await cache.getOrSet('key1', async () => 'loadedValue');
      expect(result).toBe('loadedValue');
      expect(cache.get('key1')).toBe('loadedValue');
    });
  });

  describe('统计信息', () => {
    it('应该正确统计缓存信息', () => {
      const cache = createLRUCache<string>();
      cache.set('key1', 'value1');
      cache.set('key2', 'value2');
      cache.get('key1'); // 命中
      cache.get('key1'); // 再次命中

      const stats = cache.getStats();
      expect(stats.size).toBe(2);
      expect(stats.totalHits).toBe(2);
    });
  });
});

describe('ConcurrentExecutor', () => {
  describe('executeAll', () => {
    it('应该正确并发执行任务', async () => {
      const tasks = Array.from({ length: 10 }, (_, i) =>
        () => Promise.resolve(i * 2)
      );
      const executor = createConcurrentExecutor({ maxConcurrency: 4 });

      const results = await executor.executeAll(tasks);

      expect(results.length).toBe(10);
      expect(results.every(r => r.success)).toBe(true);
      expect(results.map(r => r.result)).toEqual([0, 2, 4, 6, 8, 10, 12, 14, 16, 18]);
    });

    it('应该限制并发数', async () => {
      let maxConcurrent = 0;
      let currentConcurrent = 0;

      const tasks = Array.from({ length: 10 }, () =>
        () => {
          currentConcurrent++;
          maxConcurrent = Math.max(maxConcurrent, currentConcurrent);
          return new Promise<number>(resolve => {
            setTimeout(() => {
              currentConcurrent--;
              resolve(1);
            }, 50);
          });
        }
      );

      const executor = new ConcurrentExecutor({ maxConcurrency: 3 });
      await executor.executeAll(tasks);

      expect(maxConcurrent).toBeLessThanOrEqual(3);
    });

    it('应该处理任务失败', async () => {
      const tasks = [
        () => Promise.resolve('success'),
        () => Promise.reject(new Error('failure')),
        () => Promise.resolve('success2')
      ];

      const executor = createConcurrentExecutor({ maxConcurrency: 2 });
      const results = await executor.executeAll(tasks);

      expect(results[0].success).toBe(true);
      expect(results[1].success).toBe(false);
      expect(results[1].error?.message).toBe('failure');
      expect(results[2].success).toBe(true);
    });

    it('应该支持重试', async () => {
      let attempts = 0;

      const tasks = [
        () => {
          attempts++;
          if (attempts < 3) {
            return Promise.reject(new Error('not yet'));
          }
          return Promise.resolve('success');
        }
      ];

      const executor = new ConcurrentExecutor({ maxConcurrency: 1, retryCount: 3 });
      const results = await executor.executeAll(tasks);

      expect(results[0].success).toBe(true);
      expect(results[0].retries).toBe(2);
    });

    it('应该支持超时', async () => {
      const tasks = [
        () => new Promise<string>(resolve => setTimeout(() => resolve('done'), 1000))
      ];

      const executor = new ConcurrentExecutor({ maxConcurrency: 1, timeout: 100 });
      const results = await executor.executeAll(tasks);

      expect(results[0].success).toBe(false);
      expect(results[0].error?.message).toContain('超时');
    });
  });

  describe('executeWithProgress', () => {
    it('应该正确报告进度', async () => {
      const tasks = Array.from({ length: 5 }, () =>
        () => Promise.resolve(1)
      );

      const progressUpdates: { completed: number; total: number }[] = [];
      const executor = createConcurrentExecutor({ maxConcurrency: 2 });

      await executor.executeWithProgress(tasks, (completed, total) => {
        progressUpdates.push({ completed, total });
      });

      expect(progressUpdates.length).toBe(5);
      expect(progressUpdates[progressUpdates.length - 1].completed).toBe(5);
    });
  });
});

describe('PerformanceMonitor', () => {
  describe('监控操作', () => {
    it('应该正确记录性能指标', () => {
      const monitor = createPerformanceMonitor();

      monitor.start('operation1');
      const metric = monitor.end('operation1', 100, 95, 5);

      expect(metric.operation).toBe('operation1');
      expect(metric.duration).toBeGreaterThanOrEqual(0);
      expect(metric.count).toBe(100);
      expect(metric.successCount).toBe(95);
      expect(metric.failCount).toBe(5);
    });

    it('应该正确获取所有指标', () => {
      const monitor = createPerformanceMonitor();

      monitor.start('op1');
      monitor.end('op1', 10, 10, 0);

      monitor.start('op2');
      monitor.end('op2', 20, 18, 2);

      const metrics = monitor.getMetrics();
      expect(metrics.length).toBe(2);
    });

    it('应该正确清除指标', () => {
      const monitor = createPerformanceMonitor();

      monitor.start('op1');
      monitor.end('op1', 10, 10, 0);

      monitor.clear();
      expect(monitor.getMetrics().length).toBe(0);
    });

    it('应该抛出错误对于未找到的操作', () => {
      const monitor = createPerformanceMonitor();

      expect(() => monitor.end('nonexistent', 10, 10, 0)).toThrow('未找到操作');
    });
  });
});

describe('便捷函数', () => {
  describe('batchProcess', () => {
    it('应该正确批量处理数据', async () => {
      const items = Array.from({ length: 50 }, (_, i) => ({ id: i }));

      const results = await batchProcess(items, async (batch) => {
        return batch.map(item => ({ ...item, processed: true }));
      }, 10);

      expect(results.length).toBe(50);
      expect(results.every(r => r.processed)).toBe(true);
    });
  });

  describe('concurrentExecute', () => {
    it('应该正确并发执行任务', async () => {
      const tasks = Array.from({ length: 5 }, (_, i) =>
        () => Promise.resolve(i)
      );

      const results = await concurrentExecute(tasks, 2);

      expect(results.length).toBe(5);
      expect(results.every(r => r.success)).toBe(true);
    });
  });
});
