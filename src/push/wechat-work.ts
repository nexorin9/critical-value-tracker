/**
 * 企业微信推送模块
 * 通过企业微信机器人 Webhook 推送预警消息
 */

import { Alert, AlertLevel, WechatWorkConfig, PushResult } from '../types';
import { formatDuration, getLogger, Logger, sleep } from '../utils';

/**
 * 企业微信消息类型
 */
interface WechatWorkMessage {
  msgtype: string;
  markdown?: {
    content: string;
  };
  text?: {
    content: string;
    mentioned_list?: string[];
    mentioned_mobile_list?: string[];
  };
}

/**
 * 企业微信 API 响应
 */
interface WechatWorkResponse {
  errcode: number;
  errmsg: string;
}

/**
 * 企业微信推送器配置
 */
export interface WechatWorkPusherConfig {
  /** Webhook URL */
  webhookUrl: string;
  /** 是否启用 */
  enabled?: boolean;
  /** 消息模板 */
  messageTemplate?: string;
  /** 重试次数 */
  maxRetries?: number;
  /** 重试间隔（毫秒） */
  retryInterval?: number;
  /** 日志记录器 */
  logger?: Logger;
}

/**
 * 企业微信推送器
 * 负责通过企业微信机器人 Webhook 推送预警消息
 */
export class WechatWorkPusher {
  private config: Required<WechatWorkPusherConfig>;
  private logger: Logger;

  constructor(config: WechatWorkPusherConfig) {
    this.config = {
      webhookUrl: config.webhookUrl,
      enabled: config.enabled ?? true,
      messageTemplate: config.messageTemplate ?? 'default',
      maxRetries: config.maxRetries ?? 3,
      retryInterval: config.retryInterval ?? 1000,
      logger: config.logger ?? getLogger(),
    };
    this.logger = this.config.logger;
  }

  /**
   * 推送预警消息
   * @param alert 预警信息
   * @returns 推送结果
   */
  async push(alert: Alert): Promise<PushResult> {
    if (!this.config.enabled) {
      this.logger.debug('企业微信推送已禁用');
      return {
        success: false,
        channel: 'wechat-work',
        timestamp: new Date(),
        error: '推送已禁用',
      };
    }

    if (!this.config.webhookUrl) {
      this.logger.warn('企业微信 Webhook URL 未配置');
      return {
        success: false,
        channel: 'wechat-work',
        timestamp: new Date(),
        error: 'Webhook URL 未配置',
      };
    }

    // 构建 Markdown 消息
    const message = this.buildAlertMessage(alert);

    // 发送消息（带重试）
    return this.sendWithRetry(message, alert.id);
  }

  /**
   * 批量推送预警消息
   * @param alerts 预警列表
   * @returns 推送结果列表
   */
  async pushBatch(alerts: Alert[]): Promise<PushResult[]> {
    const results: PushResult[] = [];

    for (const alert of alerts) {
      const result = await this.push(alert);
      results.push(result);

      // 批量推送时，每条消息之间间隔 100ms，避免频率限制
      if (alerts.indexOf(alert) < alerts.length - 1) {
        await sleep(100);
      }
    }

    return results;
  }

  /**
   * 推送汇总消息
   * @param alerts 预警列表
   * @param summary 汇总信息
   * @returns 推送结果
   */
  async pushSummary(
    alerts: Alert[],
    summary: {
      totalCount: number;
      criticalCount: number;
      errorCount: number;
      warningCount: number;
      infoCount: number;
    }
  ): Promise<PushResult> {
    if (!this.config.enabled) {
      return {
        success: false,
        channel: 'wechat-work',
        timestamp: new Date(),
        error: '推送已禁用',
      };
    }

    if (!this.config.webhookUrl) {
      return {
        success: false,
        channel: 'wechat-work',
        timestamp: new Date(),
        error: 'Webhook URL 未配置',
      };
    }

    const message = this.buildSummaryMessage(alerts, summary);
    return this.sendWithRetry(message, 'summary');
  }

  /**
   * 发送自定义消息
   * @param content 消息内容
   * @param isMarkdown 是否为 Markdown 格式
   * @returns 推送结果
   */
  async sendCustomMessage(content: string, isMarkdown: boolean = true): Promise<PushResult> {
    if (!this.config.enabled || !this.config.webhookUrl) {
      return {
        success: false,
        channel: 'wechat-work',
        timestamp: new Date(),
        error: '推送已禁用或未配置',
      };
    }

    const message: WechatWorkMessage = isMarkdown
      ? { msgtype: 'markdown', markdown: { content } }
      : { msgtype: 'text', text: { content } };

    return this.sendWithRetry(message, 'custom');
  }

  /**
   * 构建预警消息
   * @param alert 预警信息
   * @returns 企业微信消息
   */
  private buildAlertMessage(alert: Alert): WechatWorkMessage {
    const levelEmoji = this.getLevelEmoji(alert.level);
    const levelText = this.getLevelText(alert.level);

    const content = `## ${levelEmoji} 危急值预警通知

**预警级别**: <font color="${this.getLevelColor(alert.level)}">${levelText}</font>
**预警规则**: ${alert.ruleName}

---

**患者信息**
> 患者姓名: ${alert.title.split(' - ')[0].replace(/^\[.*?\]\s*/, '')}
> 检验项目: ${alert.title.split(' - ')[1] || '-'}

**超时详情**
> 超时时长: ${formatDuration(alert.timeoutDuration - alert.expectedDuration)}
> 实际耗时: ${formatDuration(alert.timeoutDuration)}
> 预期时长: ${formatDuration(alert.expectedDuration)}

**时间节点**
> 起始: ${alert.fromNode.name} - ${this.formatTime(alert.fromNode.timestamp)}
> 结束: ${alert.toNode ? `${alert.toNode.name} - ${this.formatTime(alert.toNode.timestamp)}` : '尚未完成'}

---

**预警时间**: ${this.formatTime(alert.createdAt)}
**预警ID**: ${alert.id}

请及时处理！`;

    return {
      msgtype: 'markdown',
      markdown: { content },
    };
  }

  /**
   * 构建汇总消息
   * @param alerts 预警列表
   * @param summary 汇总信息
   * @returns 企业微信消息
   */
  private buildSummaryMessage(
    alerts: Alert[],
    summary: {
      totalCount: number;
      criticalCount: number;
      errorCount: number;
      warningCount: number;
      infoCount: number;
    }
  ): WechatWorkMessage {
    const content = `## 危急值预警汇总

**统计概览**
> 预警总数: ${summary.totalCount}
> <font color="warning">严重预警: ${summary.criticalCount}</font>
> <font color="warning">错误预警: ${summary.errorCount}</font>
> <font color="comment">警告预警: ${summary.warningCount}</font>
> <font color="comment">提示预警: ${summary.infoCount}</font>

---

**预警详情** (前5条)

${alerts
  .slice(0, 5)
  .map((alert, index) => {
    const levelEmoji = this.getLevelEmoji(alert.level);
    return `${index + 1}. ${levelEmoji} ${alert.ruleName}
   患者: ${alert.title.split(' - ')[0].replace(/^\[.*?\]\s*/, '')}
   超时: ${formatDuration(alert.timeoutDuration - alert.expectedDuration)}`;
  })
  .join('\n\n')}

---

**汇总时间**: ${this.formatTime(new Date())}

请关注并处理相关预警！`;

    return {
      msgtype: 'markdown',
      markdown: { content },
    };
  }

  /**
   * 发送消息（带重试）
   * @param message 消息内容
   * @param messageId 消息ID（用于日志）
   * @returns 推送结果
   */
  private async sendWithRetry(message: WechatWorkMessage, messageId: string): Promise<PushResult> {
    let lastError: string | undefined;

    for (let attempt = 1; attempt <= this.config.maxRetries; attempt++) {
      try {
        const result = await this.send(message);

        if (result.success) {
          this.logger.info('企业微信推送成功', {
            messageId,
            attempt,
            channel: 'wechat-work',
          });
          return result;
        }

        lastError = result.error;

        // 如果是业务错误（如 errcode 不为 0），不重试
        if (
          result.response &&
          typeof result.response === 'object' &&
          'errcode' in result.response
        ) {
          const response = result.response as WechatWorkResponse;
          if (response.errcode !== 0) {
            this.logger.warn('企业微信推送业务错误，不重试', {
              messageId,
              errcode: response.errcode,
              errmsg: response.errmsg,
            });
            return result;
          }
        }

        // 网络错误等，尝试重试
        if (attempt < this.config.maxRetries) {
          this.logger.warn(`企业微信推送失败，准备重试 (${attempt}/${this.config.maxRetries})`, {
            messageId,
            error: lastError,
          });
          await sleep(this.config.retryInterval * attempt);
        }
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error);

        if (attempt < this.config.maxRetries) {
          this.logger.warn(`企业微信推送异常，准备重试 (${attempt}/${this.config.maxRetries})`, {
            messageId,
            error: lastError,
          });
          await sleep(this.config.retryInterval * attempt);
        }
      }
    }

    this.logger.error('企业微信推送最终失败', {
      messageId,
      attempts: this.config.maxRetries,
      error: lastError,
    });

    return {
      success: false,
      channel: 'wechat-work',
      timestamp: new Date(),
      error: lastError ?? '推送失败',
    };
  }

  /**
   * 发送消息到企业微信
   * @param message 消息内容
   * @returns 推送结果
   */
  private async send(message: WechatWorkMessage): Promise<PushResult> {
    try {
      const response = await fetch(this.config.webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(message),
      });

      if (!response.ok) {
        return {
          success: false,
          channel: 'wechat-work',
          timestamp: new Date(),
          error: `HTTP 错误: ${response.status} ${response.statusText}`,
        };
      }

      const data = (await response.json()) as WechatWorkResponse;

      if (data.errcode !== 0) {
        return {
          success: false,
          channel: 'wechat-work',
          timestamp: new Date(),
          error: data.errmsg,
          response: data,
        };
      }

      return {
        success: true,
        channel: 'wechat-work',
        timestamp: new Date(),
        response: data,
      };
    } catch (error) {
      return {
        success: false,
        channel: 'wechat-work',
        timestamp: new Date(),
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * 获取预警级别对应的 Emoji
   * @param level 预警级别
   * @returns Emoji
   */
  private getLevelEmoji(level: AlertLevel): string {
    const emojis: Record<AlertLevel, string> = {
      [AlertLevel.INFO]: 'ℹ️',
      [AlertLevel.WARNING]: '⚠️',
      [AlertLevel.ERROR]: '❌',
      [AlertLevel.CRITICAL]: '🔴',
    };
    return emojis[level];
  }

  /**
   * 获取预警级别文本
   * @param level 预警级别
   * @returns 级别文本
   */
  private getLevelText(level: AlertLevel): string {
    const texts: Record<AlertLevel, string> = {
      [AlertLevel.INFO]: '提示',
      [AlertLevel.WARNING]: '警告',
      [AlertLevel.ERROR]: '错误',
      [AlertLevel.CRITICAL]: '严重',
    };
    return texts[level];
  }

  /**
   * 获取预警级别对应的颜色
   * @param level 预警级别
   * @returns 颜色值
   */
  private getLevelColor(level: AlertLevel): string {
    const colors: Record<AlertLevel, string> = {
      [AlertLevel.INFO]: 'comment',
      [AlertLevel.WARNING]: 'warning',
      [AlertLevel.ERROR]: 'warning',
      [AlertLevel.CRITICAL]: 'warning',
    };
    return colors[level];
  }

  /**
   * 格式化时间
   * @param date 日期
   * @returns 格式化后的时间字符串
   */
  private formatTime(date: Date): string {
    return date.toLocaleString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }

  /**
   * 检查配置是否有效
   * @returns 是否有效
   */
  isConfigured(): boolean {
    return !!(this.config.webhookUrl && this.config.enabled);
  }

  /**
   * 获取配置
   * @returns 配置对象
   */
  getConfig(): Required<WechatWorkPusherConfig> {
    return { ...this.config };
  }

  /**
   * 更新配置
   * @param config 新配置
   */
  updateConfig(config: Partial<WechatWorkPusherConfig>): void {
    if (config.webhookUrl !== undefined) {
      this.config.webhookUrl = config.webhookUrl;
    }
    if (config.enabled !== undefined) {
      this.config.enabled = config.enabled;
    }
    if (config.messageTemplate !== undefined) {
      this.config.messageTemplate = config.messageTemplate;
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
  }
}

/**
 * 从配置创建企业微信推送器
 * @param config 企业微信配置
 * @param logger 日志记录器
 * @returns 企业微信推送器实例
 */
export function createWechatWorkPusher(
  config: WechatWorkConfig,
  logger?: Logger
): WechatWorkPusher {
  return new WechatWorkPusher({
    webhookUrl: config.webhookUrl,
    enabled: config.enabled,
    messageTemplate: config.messageTemplate,
    logger,
  });
}

// 默认企业微信推送器实例
let defaultPusher: WechatWorkPusher | null = null;

/**
 * 获取默认企业微信推送器
 * @param config 可选配置
 * @returns 企业微信推送器实例
 */
export function getWechatWorkPusher(config?: WechatWorkPusherConfig): WechatWorkPusher {
  if (!defaultPusher && config) {
    defaultPusher = new WechatWorkPusher(config);
  }
  if (!defaultPusher) {
    throw new Error(
      '企业微信推送器未初始化，请先调用 initWechatWorkPusher 或 getWechatWorkPusher(config)'
    );
  }
  return defaultPusher;
}

/**
 * 初始化默认企业微信推送器
 * @param config 配置
 * @returns 企业微信推送器实例
 */
export function initWechatWorkPusher(config: WechatWorkPusherConfig): WechatWorkPusher {
  defaultPusher = new WechatWorkPusher(config);
  return defaultPusher;
}

/**
 * 重置默认企业微信推送器
 */
export function resetWechatWorkPusher(): void {
  defaultPusher = null;
}

/**
 * 便捷函数：推送预警消息
 * @param alert 预警信息
 * @param config 配置
 * @returns 推送结果
 */
export async function pushAlert(alert: Alert, config: WechatWorkPusherConfig): Promise<PushResult> {
  const pusher = new WechatWorkPusher(config);
  return pusher.push(alert);
}

/**
 * 便捷函数：批量推送预警消息
 * @param alerts 预警列表
 * @param config 配置
 * @returns 推送结果列表
 */
export async function pushAlerts(
  alerts: Alert[],
  config: WechatWorkPusherConfig
): Promise<PushResult[]> {
  const pusher = new WechatWorkPusher(config);
  return pusher.pushBatch(alerts);
}
