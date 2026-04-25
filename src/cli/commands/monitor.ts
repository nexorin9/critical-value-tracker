/**
 * monitor 子命令 - 实时监控
 */

import { watch, readdirSync, statSync } from 'fs';
import { join, basename } from 'path';
import { parseFile } from '../../parsers/index.js';
import { TimelineBuilder } from '../../timeline/builder.js';
import { createTimeoutRules, detectTimeouts } from '../../rules/timeout-rules.js';
import { getAlertGenerator } from '../../rules/alert-generator.js';
import { initPushManager, getPushManager } from '../../push/manager.js';
import { Timeline } from '../../types';

interface MonitorOptions {
  interval: string;
  pattern: string;
  format: string;
  rules?: string;
  push: boolean;
  pushChannels?: string;
  output?: string;
  history: string;
}

// 已处理的文件集合
const processedFiles = new Set<string>();

/**
 * 检查文件是否匹配模式（简单 glob 匹配）
 */
function matchesPattern(filename: string, pattern: string): boolean {
  // 处理常见的 glob 模式
  if (pattern === '*') return true;
  if (pattern.startsWith('*.')) {
    const ext = pattern.slice(1); // 例如 *.csv -> .csv
    return filename.endsWith(ext);
  }
  if (pattern.endsWith('.*')) {
    const prefix = pattern.slice(0, -2); // 例如 test.* -> test
    return filename.startsWith(prefix);
  }
  if (pattern.includes('*')) {
    // 简单的通配符匹配，如 data*.csv
    const parts = pattern.split('*');
    if (parts.length === 2) {
      return filename.startsWith(parts[0]) && filename.endsWith(parts[1]);
    }
  }
  // 精确匹配
  return filename === pattern;
}

/**
 * 扫描目录中的文件
 */
function scanDirectory(directory: string, pattern: string): string[] {
  try {
    const files = readdirSync(directory);
    return files
      .filter(file => matchesPattern(file, pattern))
      .map(file => join(directory, file))
      .filter(filePath => {
        try {
          return statSync(filePath).isFile();
        } catch {
          return false;
        }
      });
  } catch {
    return [];
  }
}

/**
 * 执行 monitor 命令
 */
export async function action(directory: string, options: MonitorOptions): Promise<void> {
  const intervalSeconds = parseInt(options.interval, 10);
  const historyCount = parseInt(options.history, 10);

  console.log(`开始监控目录: ${directory}`);
  console.log(`监控间隔: ${intervalSeconds} 秒`);
  console.log(`文件模式: ${options.pattern}`);
  console.log(`历史文件数: ${historyCount}`);
  console.log('');

  if (options.push) {
    console.log('预警推送: 已启用');
    if (options.pushChannels) {
      console.log(`推送渠道: ${options.pushChannels}`);
    }
  }

  console.log('按 Ctrl+C 停止监控...\n');

  // 初始化推送管理器
  if (options.push) {
    initPushManager({});
    console.log('推送管理器已初始化（未配置实际推送渠道）');
  }

  // 初始扫描
  console.log(`[${new Date().toLocaleString()}] 初始扫描...`);
  const initialFiles = scanDirectory(directory, options.pattern);
  console.log(`  发现 ${initialFiles.length} 个匹配文件`);

  // 处理初始文件
  for (const filePath of initialFiles) {
    if (!processedFiles.has(filePath)) {
      console.log(`  处理文件: ${basename(filePath)}`);
      await processFile(filePath, options);
    }
  }
  console.log('');

  // 监控目录变化
  const watcher = watch(directory, { persistent: true }, (eventType, filename) => {
    if (filename && (eventType === 'change' || eventType === 'rename')) {
      const filePath = join(directory, filename);

      // 检查文件模式
      if (!matchesPattern(filename, options.pattern)) {
        return;
      }

      // 避免重复处理
      if (processedFiles.has(filePath)) {
        return;
      }

      console.log(`[${new Date().toLocaleString()}] 检测到新文件: ${filename}`);
      processFile(filePath, options);
    }
  });

  // 定期扫描
  const scanInterval = setInterval(async () => {
    console.log(`[${new Date().toLocaleString()}] 定期扫描...`);
    const files = scanDirectory(directory, options.pattern);
    let newCount = 0;
    for (const filePath of files) {
      if (!processedFiles.has(filePath)) {
        newCount++;
        console.log(`  发现新文件: ${basename(filePath)}`);
        await processFile(filePath, options);
      }
    }
    if (newCount === 0) {
      console.log('  无新文件');
    }
  }, intervalSeconds * 1000);

  // 处理退出
  process.on('SIGINT', () => {
    console.log('\n停止监控...');
    watcher.close();
    clearInterval(scanInterval);
    process.exit(0);
  });
}

/**
 * 处理单个文件
 */
async function processFile(filePath: string, options: MonitorOptions): Promise<void> {
  try {
    // 解析文件
    const result = await parseFile(filePath, {
      format: options.format === 'auto' ? undefined : options.format,
    });

    if (result.errors.length > 0) {
      console.error(`  解析错误: ${result.errors.length} 条`);
    }

    console.log(`  解析成功: ${result.data.length} 条记录`);

    // 构建时间轴
    const builder = new TimelineBuilder({ calculateTimeout: true });
    const timelines = builder.buildFromCriticalValues(result.data);
    console.log(`  时间轴: ${timelines.length} 个`);

    // 检测超时
    const timeoutRules = createTimeoutRules();
    const allResults: Array<{ timeline: Timeline; results: ReturnType<typeof detectTimeouts> }> =
      [];

    for (const timeline of timelines) {
      const results = detectTimeouts(timeline, timeoutRules);
      allResults.push({ timeline, results });
    }

    const timeoutCount = allResults.reduce(
      (sum, { results }) => sum + results.filter(r => r.triggered).length,
      0
    );
    console.log(`  超时预警: ${timeoutCount} 条`);

    // 生成预警
    if (timeoutCount > 0) {
      const alertGenerator = getAlertGenerator();
      const alerts: ReturnType<typeof alertGenerator.generateBatch>[] = [];

      for (const { timeline, results } of allResults) {
        const triggeredResults = results.filter(r => r.triggered);
        if (triggeredResults.length > 0) {
          const timelineAlerts = alertGenerator.generateBatch(triggeredResults, timeline);
          alerts.push(timelineAlerts);
        }
      }

      const allAlerts = alerts.flat();

      if (options.push) {
        // 推送预警
        const pushManager = getPushManager();
        if (pushManager.hasAvailableChannels()) {
          await pushManager.pushBatch(allAlerts);
          console.log(`  已推送预警: ${allAlerts.length} 条`);
        } else {
          console.log('  未配置推送渠道，跳过推送');
        }
      }

      // 显示预警摘要
      console.log('\n  预警详情:');
      allAlerts.slice(0, 5).forEach((alert, i) => {
        console.log(`    ${i + 1}. [${alert.level}] ${alert.ruleName}`);
        console.log(`       危急值ID: ${alert.criticalValueId}`);
        console.log(
          `       超时时长: ${alert.timeoutDuration ? (alert.timeoutDuration / 60000).toFixed(0) : 0} 分钟`
        );
      });

      if (allAlerts.length > 5) {
        console.log(`    ... 还有 ${allAlerts.length - 5} 条预警`);
      }
    }

    // 标记为已处理
    processedFiles.add(filePath);

    // 清理旧记录
    if (processedFiles.size > parseInt(options.history, 10)) {
      const iterator = processedFiles.values();
      const first = iterator.next().value;
      if (first) {
        processedFiles.delete(first);
      }
    }
  } catch (error) {
    console.error(`  处理失败: ${error}`);
  }
}
