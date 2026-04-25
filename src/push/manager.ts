/**
 * 推送管理器
 * 负责推送渠道管理与调度
 */

import { Alert, AlertLevel, PushResult } from '../types';
import { getLogger, Logger, sleep } from '../utils';
import { WechatWorkPusher, WechatWorkPusherConfig } from './wechat-work';
import { EmailPusher, EmailPusherConfig } from './email';

/**
 * 推送渠道类型
 */
export type PushChannelType = 'wechat-work' | 'email' | 'custom';

/**
 * 推送渠道接口
 */
export interface PushChannel {
  /** 渠道类型 */
  type: PushChannelType;
  /** 渠道名称 */
  name: string;
  /** 是否启用 */
  enabled: boolean;
  /** 推送方法 */
  push(alert: Alert): Promise<PushResult>;
  /** 批量推送方法 */
  pushBatch?(alerts: Alert[]): Promise<PushResult[]>;
  /** 检查配置是否有效 */
  isConfigured?(): boolean;
}

/**
 * 自定义推送渠道配置
 */
export interface CustomPushChannelConfig {
  /** 渠道类型 */
  type: 'custom';
  /** 渠道名称 */
  name: string;
  /** 是否启用 */
  enabled?: boolean;
  /** 推送处理函数 */
  handler: (alert: Alert) => Promise<PushResult>;
  /** 批量推送处理函数（可选） */
  batchHandler?: (alerts: Alert[]) => Promise<PushResult[]>;
}

/**
 * 推送管理器配置
 */
export interface PushManagerConfig {
  /** 是否启用推送 */
  enabled?: boolean;
  /** 企业微信配置 */
  wechatWork?: WechatWorkPusherConfig;
  /** 邮件配置 */
  email?: EmailPusherConfig;
  /** 自定义渠道配置列表 */
  customChannels?: CustomPushChannelConfig[];
  /** 默认推送渠道 */
  defaultChannels?: PushChannelType[];
  /** 批量推送间隔（毫秒） */
  batchInterval?: number;
  /** 推送失败重试次数 */
  maxRetries?: number;
  /** 重试间隔（毫秒） */
  retryInterval?: number;
  /** 日志记录器 */
  logger?: Logger;
}

/**
 * 推送记录接口
 */
export interface PushRecord {
  /** 记录ID */
  id: string;
  /** 预警ID */
  alertId: string;
  /** 渠道类型 */
  channel: PushChannelType;
  /** 渠道名称 */
  channelName: string;
  /** 是否成功 */
  success: boolean;
  /** 推送时间 */
  timestamp: Date;
  /** 错误信息 */
  error?: string;
  /** 响应数据 */
  response?: unknown;
  /** 重试次数 */
  retries: number;
}

/**
 * 推送统计接口
 */
export interface PushStatistics {
  /** 总推送次数 */
  totalPushes: number;
  /** 成功次数 */
  successCount: number;
  /** 失败次数 */
  failCount: number;
  /** 各渠道统计 */
  byChannel: Record<
    string,
    {
      total: number;
      success: number;
      fail: number;
    }
  >;
  /** 最近推送记录 */
  recentRecords: PushRecord[];
}

/**
 * 推送管理器
 * 负责管理多个推送渠道，统一调度推送任务
 */
export class PushManager {
  private config: Required<Omit<PushManagerConfig, 'wechatWork' | 'email' | 'customChannels'>> & {
    wechatWork?: WechatWorkPusherConfig;
    email?: EmailPusherConfig;
    customChannels?: CustomPushChannelConfig[];
  };
  private logger: Logger;
  private channels: Map<PushChannelType, PushChannel> = new Map();
  private records: PushRecord[] = [];
  private maxRecords: number = 1000;
  private recordIdCounter: number = 0;

  constructor(config: PushManagerConfig = {}) {
    this.config = {
      enabled: config.enabled ?? true,
      wechatWork: config.wechatWork,
      email: config.email,
      customChannels: config.customChannels,
      defaultChannels: config.defaultChannels ?? ['wechat-work', 'email'],
      batchInterval: config.batchInterval ?? 100,
      maxRetries: config.maxRetries ?? 3,
      retryInterval: config.retryInterval ?? 1000,
      logger: config.logger ?? getLogger(),
    };
    this.logger = this.config.logger;

    // 初始化默认渠道
    this.initDefaultChannels();
  }

  /**
   * 初始化默认推送渠道
   */
  private initDefaultChannels(): void {
    // 初始化企业微信渠道
    if (this.config.wechatWork) {
      this.registerWechatWork(this.config.wechatWork);
    }

    // 初始化邮件渠道
    if (this.config.email) {
      this.registerEmail(this.config.email);
    }

    // 初始化自定义渠道
    if (this.config.customChannels) {
      for (const customConfig of this.config.customChannels) {
        this.registerCustom(customConfig);
      }
    }
  }

  /**
   * 注册企业微信推送渠道
   * @param config 配置
   */
  registerWechatWork(config: WechatWorkPusherConfig): void {
    const pusher = new WechatWorkPusher(config);
    this.channels.set('wechat-work', {
      type: 'wechat-work',
      name: '企业微信',
      enabled: config.enabled ?? true,
      push: alert => pusher.push(alert),
      pushBatch: alerts => pusher.pushBatch(alerts),
      isConfigured: () => pusher.isConfigured(),
    });
    this.logger.debug('企业微信推送渠道已注册');
  }

  /**
   * 注册邮件推送渠道
   * @param config 配置
   */
  registerEmail(config: EmailPusherConfig): void {
    const pusher = new EmailPusher(config);
    this.channels.set('email', {
      type: 'email',
      name: '邮件',
      enabled: config.enabled ?? true,
      push: alert => pusher.push(alert),
      pushBatch: alerts => pusher.pushBatch(alerts),
      isConfigured: () => pusher.isConfigured(),
    });
    this.logger.debug('邮件推送渠道已注册');
  }

  /**
   * 注册自定义推送渠道
   * @param config 配置
   */
  registerCustom(config: CustomPushChannelConfig): void {
    const channelType = `custom-${config.name}` as PushChannelType;
    this.channels.set(channelType, {
      type: channelType,
      name: config.name,
      enabled: config.enabled ?? true,
      push: config.handler,
      pushBatch: config.batchHandler,
    });
    this.logger.debug(`自定义推送渠道已注册: ${config.name}`);
  }

  /**
   * 注册推送渠道
   * @param channel 推送渠道
   */
  register(channel: PushChannel): void {
    this.channels.set(channel.type, channel);
    this.logger.debug(`推送渠道已注册: ${channel.name}`);
  }

  /**
   * 注销推送渠道
   * @param channelType 渠道类型
   */
  unregister(channelType: PushChannelType): boolean {
    const result = this.channels.delete(channelType);
    if (result) {
      this.logger.debug(`推送渠道已注销: ${channelType}`);
    }
    return result;
  }

  /**
   * 获取所有已注册的渠道
   * @returns 渠道列表
   */
  getChannels(): PushChannel[] {
    return Array.from(this.channels.values());
  }

  /**
   * 获取已启用的渠道
   * @returns 已启用的渠道列表
   */
  getEnabledChannels(): PushChannel[] {
    return this.getChannels().filter(c => c.enabled);
  }

  /**
   * 获取渠道
   * @param channelType 渠道类型
   * @returns 渠道实例
   */
  getChannel(channelType: PushChannelType): PushChannel | undefined {
    return this.channels.get(channelType);
  }

  /**
   * 启用渠道
   * @param channelType 渠道类型
   */
  enableChannel(channelType: PushChannelType): void {
    const channel = this.channels.get(channelType);
    if (channel) {
      channel.enabled = true;
      this.logger.debug(`推送渠道已启用: ${channelType}`);
    }
  }

  /**
   * 禁用渠道
   * @param channelType 渠道类型
   */
  disableChannel(channelType: PushChannelType): void {
    const channel = this.channels.get(channelType);
    if (channel) {
      channel.enabled = false;
      this.logger.debug(`推送渠道已禁用: ${channelType}`);
    }
  }

  /**
   * 推送预警消息到指定渠道
   * @param alert 预警信息
   * @param channelTypes 渠道类型列表（可选，默认使用配置的默认渠道）
   * @returns 推送结果列表
   */
  async push(alert: Alert, channelTypes?: PushChannelType[]): Promise<PushResult[]> {
    if (!this.config.enabled) {
      this.logger.debug('推送管理器已禁用');
      return [];
    }

    const types = channelTypes || this.config.defaultChannels;
    const results: PushResult[] = [];

    for (const type of types) {
      const channel = this.channels.get(type);
      if (!channel) {
        this.logger.warn(`推送渠道未注册: ${type}`);
        continue;
      }

      if (!channel.enabled) {
        this.logger.debug(`推送渠道已禁用: ${type}`);
        continue;
      }

      // 执行推送（带重试）
      const { result, retries } = await this.pushWithRetry(channel, alert);
      results.push(result);

      // 记录推送
      this.recordPush(alert.id, result, retries);

      // 渠道间间隔
      if (types.indexOf(type) < types.length - 1) {
        await sleep(this.config.batchInterval);
      }
    }

    return results;
  }

  /**
   * 批量推送预警消息
   * @param alerts 预警列表
   * @param channelTypes 渠道类型列表（可选）
   * @returns 推送结果列表（按预警分组）
   */
  async pushBatch(
    alerts: Alert[],
    channelTypes?: PushChannelType[]
  ): Promise<Map<string, PushResult[]>> {
    const resultsMap = new Map<string, PushResult[]>();

    if (!this.config.enabled || alerts.length === 0) {
      return resultsMap;
    }

    const types = channelTypes || this.config.defaultChannels;

    for (const alert of alerts) {
      const results = await this.push(alert, types);
      resultsMap.set(alert.id, results);
    }

    return resultsMap;
  }

  /**
   * 推送预警消息到所有已启用的渠道
   * @param alert 预警信息
   * @returns 推送结果列表
   */
  async pushToAll(alert: Alert): Promise<PushResult[]> {
    const enabledChannels = this.getEnabledChannels();
    const types = enabledChannels.map(c => c.type);
    return this.push(alert, types);
  }

  /**
   * 按预警级别推送
   * @param alert 预警信息
   * @param levelChannels 级别与渠道的映射
   * @returns 推送结果列表
   */
  async pushByLevel(
    alert: Alert,
    levelChannels: Partial<Record<AlertLevel, PushChannelType[]>>
  ): Promise<PushResult[]> {
    const channels = levelChannels[alert.level] || this.config.defaultChannels;
    return this.push(alert, channels);
  }

  /**
   * 推送汇总消息
   * @param alerts 预警列表
   * @param channelTypes 渠道类型列表
   * @returns 推送结果列表
   */
  async pushSummary(alerts: Alert[], channelTypes?: PushChannelType[]): Promise<PushResult[]> {
    if (!this.config.enabled || alerts.length === 0) {
      return [];
    }

    const types = channelTypes || this.config.defaultChannels;
    const results: PushResult[] = [];

    // 计算汇总信息
    const summary = {
      totalCount: alerts.length,
      criticalCount: alerts.filter(a => a.level === AlertLevel.CRITICAL).length,
      errorCount: alerts.filter(a => a.level === AlertLevel.ERROR).length,
      warningCount: alerts.filter(a => a.level === AlertLevel.WARNING).length,
      infoCount: alerts.filter(a => a.level === AlertLevel.INFO).length,
    };

    for (const type of types) {
      const channel = this.channels.get(type);
      if (!channel || !channel.enabled) {
        continue;
      }

      // 根据渠道类型调用对应的汇总推送方法
      if (type === 'wechat-work') {
        const pusher = new WechatWorkPusher(this.config.wechatWork!);
        const result = await pusher.pushSummary(alerts, summary);
        results.push(result);
        this.recordPush('summary', result, 0);
      } else if (type === 'email') {
        const pusher = new EmailPusher(this.config.email!);
        const result = await pusher.pushSummary(alerts, summary);
        results.push(result);
        this.recordPush('summary', result, 0);
      }

      // 渠道间间隔
      if (types.indexOf(type) < types.length - 1) {
        await sleep(this.config.batchInterval);
      }
    }

    return results;
  }

  /**
   * 带重试的推送
   * @param channel 渠道
   * @param alert 预警信息
   * @returns 推送结果和重试次数
   */
  private async pushWithRetry(
    channel: PushChannel,
    alert: Alert
  ): Promise<{ result: PushResult; retries: number }> {
    let lastError: string | undefined;
    let retryCount = 0;

    for (let attempt = 1; attempt <= this.config.maxRetries; attempt++) {
      try {
        const result = await channel.push(alert);

        if (result.success) {
          this.logger.info('推送成功', {
            alertId: alert.id,
            channel: channel.type,
            attempt,
          });
          return { result, retries: attempt - 1 };
        }

        lastError = result.error;
        retryCount = attempt;

        if (attempt < this.config.maxRetries) {
          this.logger.warn(`推送失败，准备重试 (${attempt}/${this.config.maxRetries})`, {
            alertId: alert.id,
            channel: channel.type,
            error: lastError,
          });
          await sleep(this.config.retryInterval * attempt);
        }
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error);
        retryCount = attempt;

        if (attempt < this.config.maxRetries) {
          this.logger.warn(`推送异常，准备重试 (${attempt}/${this.config.maxRetries})`, {
            alertId: alert.id,
            channel: channel.type,
            error: lastError,
          });
          await sleep(this.config.retryInterval * attempt);
        }
      }
    }

    this.logger.error('推送最终失败', {
      alertId: alert.id,
      channel: channel.type,
      attempts: this.config.maxRetries,
      error: lastError,
    });

    return {
      result: {
        success: false,
        channel: channel.type,
        timestamp: new Date(),
        error: lastError ?? '推送失败',
      },
      retries: retryCount,
    };
  }

  /**
   * 记录推送
   * @param alertId 预警ID
   * @param result 推送结果
   * @param retries 重试次数
   */
  private recordPush(alertId: string, result: PushResult, retries: number): void {
    const channel = this.channels.get(result.channel as PushChannelType);

    const record: PushRecord = {
      id: `push-${++this.recordIdCounter}`,
      alertId,
      channel: result.channel as PushChannelType,
      channelName: channel?.name || result.channel,
      success: result.success,
      timestamp: result.timestamp,
      error: result.error,
      response: result.response,
      retries,
    };

    this.records.push(record);

    // 限制记录数量
    if (this.records.length > this.maxRecords) {
      this.records = this.records.slice(-this.maxRecords);
    }
  }

  /**
   * 获取推送记录
   * @param alertId 预警ID（可选）
   * @param limit 限制数量
   * @returns 推送记录列表
   */
  getRecords(alertId?: string, limit: number = 100): PushRecord[] {
    let records = this.records;

    if (alertId) {
      records = records.filter(r => r.alertId === alertId);
    }

    return records.slice(-limit);
  }

  /**
   * 获取推送统计
   * @returns 推送统计
   */
  getStatistics(): PushStatistics {
    const byChannel: Record<string, { total: number; success: number; fail: number }> = {};

    for (const record of this.records) {
      if (!byChannel[record.channel]) {
        byChannel[record.channel] = { total: 0, success: 0, fail: 0 };
      }
      byChannel[record.channel].total++;
      if (record.success) {
        byChannel[record.channel].success++;
      } else {
        byChannel[record.channel].fail++;
      }
    }

    return {
      totalPushes: this.records.length,
      successCount: this.records.filter(r => r.success).length,
      failCount: this.records.filter(r => !r.success).length,
      byChannel,
      recentRecords: this.records.slice(-100),
    };
  }

  /**
   * 清除推送记录
   */
  clearRecords(): void {
    this.records = [];
    this.recordIdCounter = 0;
    this.logger.debug('推送记录已清除');
  }

  /**
   * 检查渠道是否已配置
   * @param channelType 渠道类型
   * @returns 是否已配置
   */
  isChannelConfigured(channelType: PushChannelType): boolean {
    const channel = this.channels.get(channelType);
    if (!channel) {
      return false;
    }
    return channel.isConfigured ? channel.isConfigured() : channel.enabled;
  }

  /**
   * 检查是否有可用的推送渠道
   * @returns 是否有可用渠道
   */
  hasAvailableChannels(): boolean {
    return this.getEnabledChannels().length > 0;
  }

  /**
   * 获取配置
   * @returns 配置对象
   */
  getConfig(): PushManagerConfig {
    return { ...this.config };
  }

  /**
   * 更新配置
   * @param config 新配置
   */
  updateConfig(config: Partial<PushManagerConfig>): void {
    if (config.enabled !== undefined) {
      this.config.enabled = config.enabled;
    }
    if (config.defaultChannels !== undefined) {
      this.config.defaultChannels = config.defaultChannels;
    }
    if (config.batchInterval !== undefined) {
      this.config.batchInterval = config.batchInterval;
    }
    if (config.maxRetries !== undefined) {
      this.config.maxRetries = config.maxRetries;
    }
    if (config.retryInterval !== undefined) {
      this.config.retryInterval = config.retryInterval;
    }
    if (config.logger !== undefined) {
      this.config.logger = config.logger;
      this.logger = config.logger;
    }

    this.logger.debug('推送管理器配置已更新');
  }

  /**
   * 启用推送管理器
   */
  enable(): void {
    this.config.enabled = true;
    this.logger.debug('推送管理器已启用');
  }

  /**
   * 禁用推送管理器
   */
  disable(): void {
    this.config.enabled = false;
    this.logger.debug('推送管理器已禁用');
  }

  /**
   * 检查是否启用
   * @returns 是否启用
   */
  isEnabled(): boolean {
    return this.config.enabled;
  }
}

// 默认推送管理器实例
let defaultManager: PushManager | null = null;

/**
 * 获取默认推送管理器
 * @param config 可选配置
 * @returns 推送管理器实例
 */
export function getPushManager(config?: PushManagerConfig): PushManager {
  if (!defaultManager && config) {
    defaultManager = new PushManager(config);
  }
  if (!defaultManager) {
    throw new Error('推送管理器未初始化，请先调用 initPushManager 或 getPushManager(config)');
  }
  return defaultManager;
}

/**
 * 初始化默认推送管理器
 * @param config 配置
 * @returns 推送管理器实例
 */
export function initPushManager(config: PushManagerConfig = {}): PushManager {
  defaultManager = new PushManager(config);
  return defaultManager;
}

/**
 * 重置默认推送管理器
 */
export function resetPushManager(): void {
  defaultManager = null;
}

/**
 * 创建推送管理器
 * @param config 配置
 * @returns 推送管理器实例
 */
export function createPushManager(config: PushManagerConfig = {}): PushManager {
  return new PushManager(config);
}

/**
 * 便捷函数：推送预警消息
 * @param alert 预警信息
 * @param config 配置
 * @param channelTypes 渠道类型列表
 * @returns 推送结果列表
 */
export async function pushAlert(
  alert: Alert,
  config: PushManagerConfig = {},
  channelTypes?: PushChannelType[]
): Promise<PushResult[]> {
  const manager = new PushManager(config);
  return manager.push(alert, channelTypes);
}

/**
 * 便捷函数：批量推送预警消息
 * @param alerts 预警列表
 * @param config 配置
 * @param channelTypes 渠道类型列表
 * @returns 推送结果映射
 */
export async function pushAlerts(
  alerts: Alert[],
  config: PushManagerConfig = {},
  channelTypes?: PushChannelType[]
): Promise<Map<string, PushResult[]>> {
  const manager = new PushManager(config);
  return manager.pushBatch(alerts, channelTypes);
}
