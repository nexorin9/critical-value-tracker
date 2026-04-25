/**
 * 配置管理模块
 * 提供配置文件加载、验证、环境变量覆盖等功能
 */

import * as fs from 'fs';
import * as path from 'path';
import * as yaml from 'js-yaml';
import {
  Config,
  LoggingConfig,
  TimelineNodeType,
  AlertLevel,
  TimeoutRule,
  ParserConfig,
  RulesConfig,
  PushConfig,
  VisualizerConfig,
  CsvParserConfig,
  JsonParserConfig,
  DbParserConfig,
  WechatWorkConfig,
  EmailConfig,
} from '../types';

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
  {
    id: 'rule-004',
    name: '医生确认后30分钟未处理',
    description: '医生确认危急值后30分钟内未处理',
    fromNodeType: TimelineNodeType.CONFIRM,
    toNodeType: TimelineNodeType.HANDLE,
    threshold: 30 * 60 * 1000, // 30分钟
    alertLevel: AlertLevel.WARNING,
    enabled: true,
    priority: 4,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  {
    id: 'rule-005',
    name: '处理后60分钟未关闭',
    description: '危急值处理后60分钟内未关闭',
    fromNodeType: TimelineNodeType.HANDLE,
    toNodeType: TimelineNodeType.CLOSE,
    threshold: 60 * 60 * 1000, // 60分钟
    alertLevel: AlertLevel.INFO,
    enabled: true,
    priority: 5,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
];

/**
 * 默认 CSV 字段映射
 */
const DEFAULT_CSV_FIELD_MAPPING: Record<string, string> = {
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
};

/**
 * 默认解析器配置
 */
const DEFAULT_PARSER_CONFIG: ParserConfig = {
  defaultType: 'csv',
  csv: {
    delimiter: ',',
    hasHeader: true,
    encoding: 'utf-8',
    fieldMapping: DEFAULT_CSV_FIELD_MAPPING,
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
const DEFAULT_LOGGING_CONFIG: LoggingConfig = {
  level: 'info',
  console: true,
  format: 'text',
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
 * 配置管理器类
 */
export class ConfigManager {
  private config: Config;
  private configPath?: string;
  private configDir: string;

  constructor(configPath?: string) {
    this.configPath = configPath;
    this.configDir = configPath ? path.dirname(configPath) : process.cwd();
    this.config = this.loadConfig();
  }

  /**
   * 加载配置文件
   */
  private loadConfig(): Config {
    let fileConfig: Partial<Config> = {};

    // 确定配置文件路径
    const configPaths = this.configPath
      ? [this.configPath]
      : [
          path.join(this.configDir, 'config', 'default.yaml'),
          path.join(this.configDir, 'config', 'default.yml'),
          path.join(this.configDir, 'config', 'default.json'),
          path.join(this.configDir, 'config.yaml'),
          path.join(this.configDir, 'config.yml'),
          path.join(this.configDir, 'config.json'),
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

          this.configPath = p;
          break;
        } catch (error) {
          // 继续尝试下一个配置文件
        }
      }
    }

    // 获取环境变量配置
    const envConfig = this.getConfigFromEnv();

    // 合并配置：默认 < 文件 < 环境变量
    let mergedConfig = this.deepMergeConfig(DEFAULT_CONFIG, fileConfig);
    mergedConfig = this.deepMergeConfig(mergedConfig, envConfig);

    return mergedConfig;
  }

  /**
   * 深度合并配置对象
   */
  private deepMergeConfig(target: Config, source: Partial<Config>): Config {
    const result = { ...target };

    if (source.appName !== undefined) {
      result.appName = source.appName;
    }
    if (source.version !== undefined) {
      result.version = source.version;
    }

    // 合并 parser 配置
    if (source.parser) {
      result.parser = this.mergeParserConfig(target.parser, source.parser);
    }

    // 合并 rules 配置
    if (source.rules) {
      result.rules = this.mergeRulesConfig(target.rules, source.rules);
    }

    // 合并 push 配置
    if (source.push) {
      result.push = this.mergePushConfig(target.push, source.push);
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
   * 合并解析器配置
   */
  private mergeParserConfig(target: ParserConfig, source: Partial<ParserConfig>): ParserConfig {
    return {
      defaultType: source.defaultType ?? target.defaultType,
      csv: source.csv ? this.mergeCsvParserConfig(target.csv!, source.csv) : target.csv,
      json: source.json ? this.mergeJsonParserConfig(target.json!, source.json) : target.json,
      db: source.db ? this.mergeDbParserConfig(target.db!, source.db) : target.db,
    };
  }

  /**
   * 合并 CSV 解析器配置
   */
  private mergeCsvParserConfig(
    target: CsvParserConfig,
    source: Partial<CsvParserConfig>
  ): CsvParserConfig {
    return {
      delimiter: source.delimiter ?? target.delimiter,
      hasHeader: source.hasHeader ?? target.hasHeader,
      encoding: source.encoding ?? target.encoding,
      fieldMapping: {
        ...target.fieldMapping,
        ...source.fieldMapping,
      },
      dateFormat: source.dateFormat ?? target.dateFormat,
    };
  }

  /**
   * 合并 JSON 解析器配置
   */
  private mergeJsonParserConfig(
    target: JsonParserConfig,
    source: Partial<JsonParserConfig>
  ): JsonParserConfig {
    return {
      dataPath: source.dataPath ?? target.dataPath,
      fieldMapping: {
        ...target.fieldMapping,
        ...source.fieldMapping,
      },
      dateFormat: source.dateFormat ?? target.dateFormat,
    };
  }

  /**
   * 合并数据库解析器配置
   */
  private mergeDbParserConfig(
    target: DbParserConfig,
    source: Partial<DbParserConfig>
  ): DbParserConfig {
    return {
      type: source.type ?? target.type,
      connection: {
        ...target.connection,
        ...source.connection,
      },
      query: source.query ?? target.query,
      fieldMapping: {
        ...target.fieldMapping,
        ...source.fieldMapping,
      },
    };
  }

  /**
   * 合并规则配置
   */
  private mergeRulesConfig(target: RulesConfig, source: Partial<RulesConfig>): RulesConfig {
    return {
      rulesFile: source.rulesFile ?? target.rulesFile,
      defaultRules: source.defaultRules ?? target.defaultRules,
    };
  }

  /**
   * 合并推送配置
   */
  private mergePushConfig(target: PushConfig, source: Partial<PushConfig>): PushConfig {
    return {
      enabled: source.enabled ?? target.enabled,
      wechatWork: source.wechatWork
        ? this.mergeWechatWorkConfig(target.wechatWork, source.wechatWork)
        : target.wechatWork,
      email: source.email ? this.mergeEmailConfig(target.email, source.email) : target.email,
    };
  }

  /**
   * 合并企业微信配置
   */
  private mergeWechatWorkConfig(
    target: WechatWorkConfig | undefined,
    source: Partial<WechatWorkConfig>
  ): WechatWorkConfig | undefined {
    if (!target && !source.enabled) {
      return undefined;
    }
    return {
      enabled: source.enabled ?? target?.enabled ?? false,
      webhookUrl: source.webhookUrl ?? target?.webhookUrl ?? '',
      messageTemplate: source.messageTemplate ?? target?.messageTemplate,
    };
  }

  /**
   * 合并邮件配置
   */
  private mergeEmailConfig(
    target: EmailConfig | undefined,
    source: Partial<EmailConfig>
  ): EmailConfig | undefined {
    if (!target && !source.enabled) {
      return undefined;
    }
    return {
      enabled: source.enabled ?? target?.enabled ?? false,
      host: source.host ?? target?.host ?? '',
      port: source.port ?? target?.port ?? 465,
      secure: source.secure ?? target?.secure ?? true,
      username: source.username ?? target?.username ?? '',
      password: source.password ?? target?.password ?? '',
      from: source.from ?? target?.from ?? '',
      to: source.to ?? target?.to ?? [],
    };
  }

  /**
   * 从环境变量读取配置覆盖
   */
  private getConfigFromEnv(): Partial<Config> {
    const envConfig: Partial<Config> = {};

    // 应用名称
    if (process.env.CVT_APP_NAME) {
      envConfig.appName = process.env.CVT_APP_NAME;
    }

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

    // 邮件配置
    if (process.env.CVT_EMAIL_HOST) {
      envConfig.push = {
        ...(envConfig.push || DEFAULT_PUSH_CONFIG),
        email: {
          enabled: true,
          host: process.env.CVT_EMAIL_HOST,
          port: process.env.CVT_EMAIL_PORT ? parseInt(process.env.CVT_EMAIL_PORT, 10) : 465,
          secure: process.env.CVT_EMAIL_SECURE !== 'false',
          username: process.env.CVT_EMAIL_USERNAME || '',
          password: process.env.CVT_EMAIL_PASSWORD || '',
          from: process.env.CVT_EMAIL_FROM || '',
          to: process.env.CVT_EMAIL_TO ? process.env.CVT_EMAIL_TO.split(',') : [],
        },
      };
    }

    // 解析器默认类型
    if (process.env.CVT_PARSER_TYPE) {
      envConfig.parser = {
        ...(envConfig.parser || DEFAULT_PARSER_CONFIG),
        defaultType: process.env.CVT_PARSER_TYPE as 'csv' | 'json' | 'db',
      };
    }

    // 输出目录
    if (process.env.CVT_OUTPUT_DIR) {
      envConfig.visualizer = {
        ...(envConfig.visualizer || DEFAULT_VISUALIZER_CONFIG),
        outputDir: process.env.CVT_OUTPUT_DIR,
      };
    }

    // 模板目录
    if (process.env.CVT_TEMPLATE_DIR) {
      envConfig.visualizer = {
        ...(envConfig.visualizer || DEFAULT_VISUALIZER_CONFIG),
        templateDir: process.env.CVT_TEMPLATE_DIR,
      };
    }

    return envConfig;
  }

  /**
   * 获取完整配置
   */
  getConfig(): Config {
    return { ...this.config };
  }

  /**
   * 获取解析器配置
   */
  getParserConfig(): ParserConfig {
    return { ...this.config.parser };
  }

  /**
   * 获取规则配置
   */
  getRulesConfig(): RulesConfig {
    return { ...this.config.rules };
  }

  /**
   * 获取推送配置
   */
  getPushConfig(): PushConfig {
    return { ...this.config.push };
  }

  /**
   * 获取可视化配置
   */
  getVisualizerConfig(): VisualizerConfig {
    return { ...this.config.visualizer };
  }

  /**
   * 获取日志配置
   */
  getLoggingConfig(): LoggingConfig {
    return { ...this.config.logging };
  }

  /**
   * 更新配置
   */
  updateConfig(partialConfig: Partial<Config>): void {
    this.config = this.deepMergeConfig(this.config, partialConfig);
  }

  /**
   * 重置配置为默认值
   */
  resetConfig(): void {
    this.config = { ...DEFAULT_CONFIG };
  }

  /**
   * 重新加载配置文件
   */
  reloadConfig(): void {
    this.config = this.loadConfig();
  }

  /**
   * 获取配置文件路径
   */
  getConfigPath(): string | undefined {
    return this.configPath;
  }

  /**
   * 保存配置到文件
   */
  saveConfig(filePath?: string): void {
    const savePath =
      filePath || this.configPath || path.join(this.configDir, 'config', 'default.yaml');
    const dir = path.dirname(savePath);

    // 确保目录存在
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    const ext = path.extname(savePath).toLowerCase();
    let content: string;

    if (ext === '.yaml' || ext === '.yml') {
      content = yaml.dump(this.config, {
        indent: 2,
        lineWidth: -1,
        noRefs: true,
      });
    } else {
      content = JSON.stringify(this.config, null, 2);
    }

    fs.writeFileSync(savePath, content, 'utf-8');
  }

  /**
   * 验证配置
   */
  validate(): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    // 验证应用名称
    if (!this.config.appName || typeof this.config.appName !== 'string') {
      errors.push('appName 必须是非空字符串');
    }

    // 验证解析器配置
    if (!this.config.parser || !this.config.parser.defaultType) {
      errors.push('parser.defaultType 是必填项');
    }

    // 验证推送配置
    if (this.config.push?.enabled) {
      if (this.config.push.wechatWork?.enabled && !this.config.push.wechatWork.webhookUrl) {
        errors.push('企业微信推送已启用但未配置 webhookUrl');
      }
      if (this.config.push.email?.enabled) {
        if (!this.config.push.email.host) {
          errors.push('邮件推送已启用但未配置 host');
        }
        if (!this.config.push.email.username || !this.config.push.email.password) {
          errors.push('邮件推送已启用但未配置认证信息');
        }
      }
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }
}

// 默认配置管理器实例
let defaultConfigManager: ConfigManager | null = null;

/**
 * 获取默认配置管理器实例
 */
export function getConfigManager(): ConfigManager {
  if (!defaultConfigManager) {
    defaultConfigManager = new ConfigManager();
  }
  return defaultConfigManager;
}

/**
 * 初始化配置管理器
 */
export function initConfigManager(configPath?: string): ConfigManager {
  defaultConfigManager = new ConfigManager(configPath);
  return defaultConfigManager;
}

/**
 * 重置配置管理器
 */
export function resetConfigManager(): void {
  defaultConfigManager = null;
}

/**
 * 创建配置管理器实例
 */
export function createConfigManager(configPath?: string): ConfigManager {
  return new ConfigManager(configPath);
}

/**
 * 获取配置（便捷函数）
 */
export function getConfig(): Config {
  return getConfigManager().getConfig();
}

/**
 * 加载配置文件（便捷函数）
 */
export function loadConfig(configPath?: string): Config {
  const manager = new ConfigManager(configPath);
  return manager.getConfig();
}

/**
 * 验证配置（便捷函数）
 */
export function validateConfig(config: Config): { valid: boolean; errors: string[] } {
  const manager = new ConfigManager();
  manager.updateConfig(config);
  return manager.validate();
}

/**
 * 获取默认配置
 */
export function getDefaultConfig(): Config {
  return { ...DEFAULT_CONFIG };
}

/**
 * 获取默认超时规则
 */
export function getDefaultTimeoutRules(): TimeoutRule[] {
  return DEFAULT_TIMEOUT_RULES.map(rule => ({ ...rule }));
}

// 导出默认配置常量
export {
  DEFAULT_CONFIG,
  DEFAULT_TIMEOUT_RULES,
  DEFAULT_PARSER_CONFIG,
  DEFAULT_RULES_CONFIG,
  DEFAULT_PUSH_CONFIG,
  DEFAULT_VISUALIZER_CONFIG,
  DEFAULT_LOGGING_CONFIG,
  DEFAULT_CSV_FIELD_MAPPING,
};
