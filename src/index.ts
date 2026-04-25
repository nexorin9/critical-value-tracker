/**
 * 检验危急值流转时间轴追踪器 - 主程序入口
 * 整合所有模块，提供统一的 API 入口
 */

// 导出类型定义
export * from './types';

// 导出解析器模块
export {
  ParserFactory,
  ParserType,
  IParser,
  getParserFactory,
  resetParserFactory,
  parseFile,
  parseString,
  parseDatabase,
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
} from './parsers';

// 导出时间轴模块
export {
  TimelineBuilder,
  TimelineBuilderConfig,
  createTimelineBuilder,
  buildTimeline,
  buildTimelines,
} from './timeline/builder';

export {
  TimelineAnalyzer,
  NodeDurationStats,
  Bottleneck,
  TrendAnalysis,
  TrendDataPoint,
  AnalyzerConfig,
  createTimelineAnalyzer,
  analyzeTimelines,
  identifyBottlenecks,
  analyzeTrends,
} from './timeline/analyzer';

export {
  TimelineExporter,
  ExporterConfig,
  ExportResult,
  createTimelineExporter,
  exportTimelines,
  exportStatistics,
} from './timeline/exporter';

// 导出规则引擎模块
export {
  RuleEngine,
  RuleType,
  RuleContext,
  RuleResult,
  Rule,
  RuleEngineConfig,
  getRuleEngine,
  resetRuleEngine,
  createRuleEngine,
  timeoutRuleToRule,
  resultToAlert,
  createDefaultTimeoutRules,
} from './rules/engine';

export {
  TimeoutRuleConfig,
  createTimeoutRules,
  createTimeoutRule,
  createTimeoutRuleObjects,
  detectTimeouts,
  detectTimeoutsBatch,
  getTimeoutStatistics,
  sortTimeoutsBySeverity,
  createCustomTimeoutRule,
  mergeTimeoutConfig,
} from './rules/timeout-rules';

export {
  AlertGenerator,
  AlertLevelClassifier,
  AlertDeduplicator,
  AlertGeneratorConfig,
  LevelThresholds,
  getAlertGenerator,
  resetAlertGenerator,
  createAlertGenerator,
  generateAlert,
  generateAlerts,
} from './rules/alert-generator';

// 导出可视化模块
export {
  Visualizer,
  VisualizerConfig,
  TimelineVisualizationData,
  TimelineDisplayData,
  NodeDisplayData,
  StatisticsDisplayData,
  TrendDisplayData,
  createVisualizer,
  generateVisualization,
  generateAndSaveVisualization,
} from './visualizer/generator';

export {
  ReportGenerator,
  ReportType,
  ReportData,
  ReportConfig,
  DepartmentRanking,
  TimeoutDistribution,
  HourlyDistribution,
  createReportGenerator,
} from './visualizer/report-generator';

// 导出推送模块
export * from './push';

// 导出配置模块
export {
  ConfigManager,
  getConfigManager,
  initConfigManager,
  resetConfigManager,
  getConfig,
  loadConfig,
  validateConfig,
  getDefaultConfig,
  DEFAULT_CONFIG,
  DEFAULT_TIMEOUT_RULES,
} from './config';

// 导出工具函数
export {
  calculateTimeDiff,
  formatDuration,
  formatDurationShort,
  parseTimestamp,
  Logger,
  getLogger,
  generateId,
  sleep,
  safeJsonParse,
  chunk,
} from './utils';

// 导入必要的模块用于主程序逻辑
import { loadConfig, validateConfig, DEFAULT_CONFIG } from './config';
import { parseFile } from './parsers';
import { buildTimelines } from './timeline/builder';
import { TimelineAnalyzer, analyzeTimelines } from './timeline/analyzer';
import { getRuleEngine, timeoutRuleToRule, createDefaultTimeoutRules } from './rules/engine';
import { getAlertGenerator } from './rules/alert-generator';
import { initPushManager } from './push';
import { createVisualizer } from './visualizer/generator';
import { getLogger, Logger } from './utils';
import {
  Config,
  CriticalValue,
  Timeline,
  Alert,
  ParseError,
  WechatWorkConfig,
  EmailConfig,
} from './types';

/**
 * 应用程序类
 * 整合所有模块，提供统一的初始化和运行接口
 */
export class CriticalValueTracker {
  private config: Config;
  private logger: Logger;
  private initialized = false;

  constructor(config?: Partial<Config>) {
    this.config = config ? { ...DEFAULT_CONFIG, ...config } : DEFAULT_CONFIG;
    this.logger = getLogger();
  }

  /**
   * 初始化应用程序
   * @param configPath 配置文件路径
   */
  async initialize(configPath?: string): Promise<void> {
    if (this.initialized) {
      this.logger.warn('应用程序已初始化，跳过重复初始化');
      return;
    }

    try {
      // 加载配置文件
      if (configPath) {
        this.logger.info(`加载配置文件: ${configPath}`);
        const loadedConfig = await loadConfig(configPath);
        this.config = { ...DEFAULT_CONFIG, ...loadedConfig };
      }

      // 验证配置
      const validationResult = validateConfig(this.config);
      if (!validationResult.valid) {
        throw new Error(`配置验证失败: ${validationResult.errors.join(', ')}`);
      }

      // 初始化规则引擎
      this.logger.debug('初始化规则引擎');
      const ruleEngine = getRuleEngine();
      const defaultTimeoutRules = createDefaultTimeoutRules();
      const defaultRules = defaultTimeoutRules.map(timeoutRuleToRule);
      ruleEngine.registerAll(defaultRules);

      // 初始化推送管理器
      if (this.config.push?.enabled) {
        this.logger.debug('初始化推送管理器');
        const pushConfig = this.config.push;
        initPushManager({
          wechatWork: pushConfig.wechatWork as WechatWorkConfig | undefined,
          email: pushConfig.email as EmailConfig | undefined,
        });
      }

      this.initialized = true;
      this.logger.info('应用程序初始化完成');
    } catch (error) {
      this.logger.error('应用程序初始化失败', error);
      throw error;
    }
  }

  /**
   * 解析危急值数据
   * @param filePath 文件路径
   * @param options 解析选项
   */
  parse(
    filePath: string,
    options?: Record<string, unknown>
  ): {
    data: CriticalValue[];
    errors: ParseError[];
    warnings: string[];
  } {
    this.ensureInitialized();
    this.logger.info(`解析文件: ${filePath}`);

    const result = parseFile(filePath, options);

    return {
      data: result.data,
      errors: result.errors,
      warnings: result.warnings,
    };
  }

  /**
   * 构建时间轴
   * @param criticalValues 危急值记录列表
   */
  buildTimelines(criticalValues: CriticalValue[]): Timeline[] {
    this.ensureInitialized();
    this.logger.info(`构建时间轴: ${criticalValues.length} 条记录`);

    const timelines = buildTimelines(criticalValues);
    this.logger.info(`构建完成: ${timelines.length} 个时间轴`);

    return timelines;
  }

  /**
   * 分析时间轴
   * @param timelines 时间轴列表
   */
  analyze(timelines: Timeline[]): ReturnType<typeof analyzeTimelines> {
    this.ensureInitialized();
    this.logger.info(`分析时间轴: ${timelines.length} 个`);

    return analyzeTimelines(timelines);
  }

  /**
   * 检测超时
   * @param timelines 时间轴列表
   */
  detectTimeouts(timelines: Timeline[]): Alert[] {
    this.ensureInitialized();
    this.logger.info(`检测超时: ${timelines.length} 个时间轴`);

    const ruleEngine = getRuleEngine();
    const alertGenerator = getAlertGenerator();
    const alerts: Alert[] = [];

    for (const timeline of timelines) {
      const context = {
        timeline,
        nodes: timeline.nodes,
      };
      const results = ruleEngine.execute(context);
      for (const result of results) {
        if (result.triggered) {
          const alert = alertGenerator.generate(result, timeline);
          if (alert) {
            alerts.push(alert);
          }
        }
      }
    }

    this.logger.info(`检测到 ${alerts.length} 条预警`);
    return alerts;
  }

  /**
   * 推送预警
   * @param alerts 预警列表
   */
  async pushAlerts(alerts: Alert[]): Promise<void> {
    this.ensureInitialized();

    if (!this.config.push?.enabled) {
      this.logger.warn('推送未启用，跳过推送');
      return;
    }

    this.logger.info(`推送预警: ${alerts.length} 条`);
    const { getPushManager } = await import('./push');
    const pushManager = getPushManager();
    if (pushManager) {
      await pushManager.pushBatch(alerts);
    }
  }

  /**
   * 生成可视化
   * @param timelines 时间轴列表
   * @param outputPath 输出路径
   */
  async visualize(timelines: Timeline[], outputPath: string): Promise<string> {
    this.ensureInitialized();

    this.logger.info(`生成可视化: ${timelines.length} 个时间轴`);
    const visualizer = createVisualizer({
      templateDir: this.config.visualizer?.templateDir,
      outputDir: this.config.visualizer?.outputDir,
    });

    // 计算统计信息和趋势
    const analyzer = new TimelineAnalyzer();
    const statistics = analyzer.analyze(timelines);
    const trend = analyzer.analyzeTrends(timelines);

    const html = visualizer.generateAndSave(timelines, statistics, trend, outputPath);
    this.logger.info(`可视化已保存: ${outputPath}`);

    return html;
  }

  /**
   * 完整处理流程
   * @param filePath 输入文件路径
   * @param options 处理选项
   */
  async process(
    filePath: string,
    options?: {
      outputDir?: string;
      visualize?: boolean;
      pushAlerts?: boolean;
    }
  ): Promise<{
    criticalValues: CriticalValue[];
    timelines: Timeline[];
    alerts: Alert[];
    stats: ReturnType<typeof analyzeTimelines>;
    visualizationPath?: string;
  }> {
    this.ensureInitialized();
    const opts = {
      outputDir: './output',
      visualize: true,
      pushAlerts: false,
      ...options,
    };

    this.logger.info(`开始处理: ${filePath}`);

    // 1. 解析数据
    const { data: criticalValues, errors, warnings } = this.parse(filePath);
    if (errors.length > 0) {
      this.logger.error(`解析错误: ${errors.map(e => e.message).join(', ')}`);
    }
    if (warnings.length > 0) {
      this.logger.warn(`解析警告: ${warnings.join(', ')}`);
    }

    // 2. 构建时间轴
    const timelines = this.buildTimelines(criticalValues);

    // 3. 分析时间轴
    const stats = this.analyze(timelines);

    // 4. 检测超时
    const alerts = this.detectTimeouts(timelines);

    // 5. 推送预警
    if (opts.pushAlerts && alerts.length > 0) {
      await this.pushAlerts(alerts);
    }

    // 6. 生成可视化
    let visualizationPath: string | undefined;
    if (opts.visualize) {
      const fs = await import('fs');
      const path = await import('path');
      const outputPath = path.join(opts.outputDir, 'timeline.html');
      await fs.promises.mkdir(opts.outputDir, { recursive: true });
      await this.visualize(timelines, outputPath);
      visualizationPath = outputPath;
    }

    this.logger.info('处理完成');

    return {
      criticalValues,
      timelines,
      alerts,
      stats,
      visualizationPath,
    };
  }

  /**
   * 获取配置
   */
  getConfig(): Config {
    return { ...this.config };
  }

  /**
   * 更新配置
   * @param config 新配置（部分）
   */
  updateConfig(config: Partial<Config>): void {
    this.config = { ...this.config, ...config };
    this.logger.debug('配置已更新');
  }

  /**
   * 确保已初始化
   */
  private ensureInitialized(): void {
    if (!this.initialized) {
      throw new Error('应用程序未初始化，请先调用 initialize() 方法');
    }
  }

  /**
   * 关闭应用程序
   */
  async shutdown(): Promise<void> {
    this.logger.info('正在关闭应用程序...');
    this.initialized = false;
    this.logger.info('应用程序已关闭');
  }
}

// 单例实例
let appInstance: CriticalValueTracker | null = null;

/**
 * 获取应用程序单例
 * @param config 配置（可选）
 */
export function getApp(config?: Partial<Config>): CriticalValueTracker {
  if (!appInstance) {
    appInstance = new CriticalValueTracker(config);
  }
  return appInstance;
}

/**
 * 初始化应用程序
 * @param configPath 配置文件路径
 */
export async function initApp(configPath?: string): Promise<CriticalValueTracker> {
  const app = getApp();
  await app.initialize(configPath);
  return app;
}

/**
 * 重置应用程序（用于测试）
 */
export function resetApp(): void {
  if (appInstance) {
    appInstance.shutdown().catch(() => {});
  }
  appInstance = null;
}

/**
 * 创建应用程序实例
 * @param config 配置
 */
export function createApp(config?: Partial<Config>): CriticalValueTracker {
  return new CriticalValueTracker(config);
}

/**
 * 优雅退出处理
 */
export function setupGracefulShutdown(callback?: () => Promise<void>): void {
  const shutdown = async (signal: string) => {
    console.log(`\n收到 ${signal} 信号，正在优雅退出...`);
    try {
      if (callback) {
        await callback();
      }
      if (appInstance) {
        await appInstance.shutdown();
      }
      process.exit(0);
    } catch (error) {
      console.error('退出时发生错误:', error);
      process.exit(1);
    }
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  // Windows 平台不支持 SIGINT/SIGTERM，使用 beforeExit
  process.on('beforeExit', () => {
    if (appInstance) {
      appInstance.shutdown().catch(() => {});
    }
  });
}

// 默认导出
export default CriticalValueTracker;
