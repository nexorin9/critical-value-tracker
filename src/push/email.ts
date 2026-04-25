/**
 * 邮件推送模块
 * 通过 SMTP 发送预警邮件
 */

import { Alert, AlertLevel, EmailConfig, PushResult } from '../types';
import { formatDuration, getLogger, Logger, sleep } from '../utils';

/**
 * 邮件选项接口
 */
interface MailOptions {
  from: string;
  to: string | string[];
  subject: string;
  text?: string;
  html?: string;
  cc?: string | string[];
  bcc?: string | string[];
  attachments?: MailAttachment[];
}

/**
 * 邮件附件接口
 */
interface MailAttachment {
  filename: string;
  content: Buffer | string;
  contentType?: string;
}

/**
 * SMTP 连接选项
 */
interface SmtpOptions {
  host: string;
  port: number;
  secure: boolean;
  auth?: {
    user: string;
    pass: string;
  };
}

/**
 * 邮件推送器配置
 */
export interface EmailPusherConfig {
  /** SMTP 主机 */
  host: string;
  /** SMTP 端口 */
  port: number;
  /** 是否使用 SSL/TLS */
  secure?: boolean;
  /** 用户名 */
  username?: string;
  /** 密码 */
  password?: string;
  /** 发件人 */
  from: string;
  /** 发件人名称 */
  fromName?: string;
  /** 默认收件人 */
  to: string[];
  /** 抄送 */
  cc?: string[];
  /** 是否启用 */
  enabled?: boolean;
  /** 重试次数 */
  maxRetries?: number;
  /** 重试间隔（毫秒） */
  retryInterval?: number;
  /** 邮件主题前缀 */
  subjectPrefix?: string;
  /** 日志记录器 */
  logger?: Logger;
}

/**
 * 邮件推送器
 * 负责通过 SMTP 发送预警邮件
 */
export class EmailPusher {
  private config: Required<Omit<EmailPusherConfig, 'username' | 'password' | 'cc'>> & {
    username?: string;
    password?: string;
    cc?: string[];
  };
  private logger: Logger;
  private transporter: unknown = null;

  constructor(config: EmailPusherConfig) {
    this.config = {
      host: config.host,
      port: config.port,
      secure: config.secure ?? true,
      username: config.username,
      password: config.password,
      from: config.from,
      fromName: config.fromName ?? '危急值预警系统',
      to: config.to,
      cc: config.cc,
      enabled: config.enabled ?? true,
      maxRetries: config.maxRetries ?? 3,
      retryInterval: config.retryInterval ?? 1000,
      subjectPrefix: config.subjectPrefix ?? '[危急值预警]',
      logger: config.logger ?? getLogger(),
    };
    this.logger = this.config.logger;
  }

  /**
   * 初始化 SMTP 连接
   * 使用 nodemailer 创建传输器（延迟加载）
   */
  private async initTransporter(): Promise<unknown> {
    if (this.transporter) {
      return this.transporter;
    }

    try {
      // 动态导入 nodemailer
      const nodemailerModule = await import('nodemailer');
      // 处理 ESM 和 CommonJS 两种模块格式
      const nodemailer = nodemailerModule.default || nodemailerModule;

      const smtpOptions: SmtpOptions = {
        host: this.config.host,
        port: this.config.port,
        secure: this.config.secure,
      };

      if (this.config.username && this.config.password) {
        smtpOptions.auth = {
          user: this.config.username,
          pass: this.config.password,
        };
      }

      this.transporter = nodemailer.createTransport(smtpOptions);
      return this.transporter;
    } catch (error) {
      this.logger.error('初始化 nodemailer 失败', { error });
      throw new Error('nodemailer 未安装，请运行 npm install nodemailer');
    }
  }

  /**
   * 推送预警消息
   * @param alert 预警信息
   * @returns 推送结果
   */
  async push(alert: Alert): Promise<PushResult> {
    if (!this.config.enabled) {
      this.logger.debug('邮件推送已禁用');
      return {
        success: false,
        channel: 'email',
        timestamp: new Date(),
        error: '推送已禁用',
      };
    }

    if (!this.config.to || this.config.to.length === 0) {
      this.logger.warn('邮件收件人未配置');
      return {
        success: false,
        channel: 'email',
        timestamp: new Date(),
        error: '收件人未配置',
      };
    }

    // 构建邮件
    const mailOptions = this.buildAlertMail(alert);

    // 发送邮件（带重试）
    return this.sendWithRetry(mailOptions, alert.id);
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

      // 批量推送时，每封邮件之间间隔 100ms，避免频率限制
      if (alerts.indexOf(alert) < alerts.length - 1) {
        await sleep(100);
      }
    }

    return results;
  }

  /**
   * 推送汇总邮件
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
        channel: 'email',
        timestamp: new Date(),
        error: '推送已禁用',
      };
    }

    if (!this.config.to || this.config.to.length === 0) {
      return {
        success: false,
        channel: 'email',
        timestamp: new Date(),
        error: '收件人未配置',
      };
    }

    const mailOptions = this.buildSummaryMail(alerts, summary);
    return this.sendWithRetry(mailOptions, 'summary');
  }

  /**
   * 发送自定义邮件
   * @param subject 邮件主题
   * @param content 邮件内容
   * @param isHtml 是否为 HTML 格式
   * @param to 自定义收件人
   * @returns 推送结果
   */
  async sendCustomMail(
    subject: string,
    content: string,
    isHtml: boolean = true,
    to?: string[]
  ): Promise<PushResult> {
    if (!this.config.enabled) {
      return {
        success: false,
        channel: 'email',
        timestamp: new Date(),
        error: '推送已禁用',
      };
    }

    const recipients = to || this.config.to;
    if (!recipients || recipients.length === 0) {
      return {
        success: false,
        channel: 'email',
        timestamp: new Date(),
        error: '收件人未配置',
      };
    }

    const mailOptions: MailOptions = {
      from: this.config.fromName
        ? `"${this.config.fromName}" <${this.config.from}>`
        : this.config.from,
      to: recipients,
      subject: `${this.config.subjectPrefix} ${subject}`,
      ...(isHtml ? { html: content } : { text: content }),
    };

    return this.sendWithRetry(mailOptions, 'custom');
  }

  /**
   * 构建预警邮件
   * @param alert 预警信息
   * @returns 邮件选项
   */
  private buildAlertMail(alert: Alert): MailOptions {
    const levelEmoji = this.getLevelEmoji(alert.level);
    const levelText = this.getLevelText(alert.level);
    const levelColor = this.getLevelColor(alert.level);

    const subject = `${levelEmoji} ${alert.ruleName} - ${alert.title}`;

    const textContent = `危急值预警通知

预警级别: ${levelText}
预警规则: ${alert.ruleName}

患者信息:
- 患者姓名: ${alert.title.split(' - ')[0].replace(/^\[.*?\]\s*/, '')}
- 检验项目: ${alert.title.split(' - ')[1] || '-'}

超时详情:
- 超时时长: ${formatDuration(alert.timeoutDuration - alert.expectedDuration)}
- 实际耗时: ${formatDuration(alert.timeoutDuration)}
- 预期时长: ${formatDuration(alert.expectedDuration)}

时间节点:
- 起始: ${alert.fromNode.name} - ${this.formatTime(alert.fromNode.timestamp)}
- 结束: ${alert.toNode ? `${alert.toNode.name} - ${this.formatTime(alert.toNode.timestamp)}` : '尚未完成'}

预警时间: ${this.formatTime(alert.createdAt)}
预警ID: ${alert.id}

请及时处理！`;

    const htmlContent = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; }
    .header { background: ${levelColor}; color: white; padding: 20px; border-radius: 8px 8px 0 0; }
    .content { background: #f9f9f9; padding: 20px; border: 1px solid #ddd; border-top: none; }
    .section { margin-bottom: 20px; }
    .section-title { font-weight: bold; color: #555; margin-bottom: 10px; border-bottom: 1px solid #eee; padding-bottom: 5px; }
    .info-row { display: flex; justify-content: space-between; padding: 5px 0; }
    .label { color: #666; }
    .value { font-weight: 500; }
    .timeout { color: #dc3545; font-weight: bold; }
    .footer { text-align: center; color: #999; font-size: 12px; margin-top: 20px; padding-top: 20px; border-top: 1px solid #eee; }
    .badge { display: inline-block; padding: 4px 8px; border-radius: 4px; font-size: 12px; font-weight: bold; }
    .badge-${alert.level} { background: ${levelColor}; color: white; }
  </style>
</head>
<body>
  <div class="header">
    <h2 style="margin: 0;">${levelEmoji} 危急值预警通知</h2>
    <p style="margin: 5px 0 0 0; opacity: 0.9;">${alert.ruleName}</p>
  </div>
  <div class="content">
    <div class="section">
      <div class="section-title">预警信息</div>
      <div class="info-row">
        <span class="label">预警级别:</span>
        <span class="value"><span class="badge badge-${alert.level}">${levelText}</span></span>
      </div>
      <div class="info-row">
        <span class="label">预警规则:</span>
        <span class="value">${alert.ruleName}</span>
      </div>
    </div>
    <div class="section">
      <div class="section-title">患者信息</div>
      <div class="info-row">
        <span class="label">患者姓名:</span>
        <span class="value">${alert.title.split(' - ')[0].replace(/^\[.*?\]\s*/, '')}</span>
      </div>
      <div class="info-row">
        <span class="label">检验项目:</span>
        <span class="value">${alert.title.split(' - ')[1] || '-'}</span>
      </div>
    </div>
    <div class="section">
      <div class="section-title">超时详情</div>
      <div class="info-row">
        <span class="label">超时时长:</span>
        <span class="value timeout">${formatDuration(alert.timeoutDuration - alert.expectedDuration)}</span>
      </div>
      <div class="info-row">
        <span class="label">实际耗时:</span>
        <span class="value">${formatDuration(alert.timeoutDuration)}</span>
      </div>
      <div class="info-row">
        <span class="label">预期时长:</span>
        <span class="value">${formatDuration(alert.expectedDuration)}</span>
      </div>
    </div>
    <div class="section">
      <div class="section-title">时间节点</div>
      <div class="info-row">
        <span class="label">起始:</span>
        <span class="value">${alert.fromNode.name} - ${this.formatTime(alert.fromNode.timestamp)}</span>
      </div>
      <div class="info-row">
        <span class="label">结束:</span>
        <span class="value">${alert.toNode ? `${alert.toNode.name} - ${this.formatTime(alert.toNode.timestamp)}` : '尚未完成'}</span>
      </div>
    </div>
  </div>
  <div class="footer">
    <p>预警时间: ${this.formatTime(alert.createdAt)}</p>
    <p>预警ID: ${alert.id}</p>
    <p>请及时处理！</p>
  </div>
</body>
</html>`;

    return {
      from: this.config.fromName
        ? `"${this.config.fromName}" <${this.config.from}>`
        : this.config.from,
      to: this.config.to,
      cc: this.config.cc,
      subject: `${this.config.subjectPrefix} ${subject}`,
      text: textContent,
      html: htmlContent,
    };
  }

  /**
   * 构建汇总邮件
   * @param alerts 预警列表
   * @param summary 汇总信息
   * @returns 邮件选项
   */
  private buildSummaryMail(
    alerts: Alert[],
    summary: {
      totalCount: number;
      criticalCount: number;
      errorCount: number;
      warningCount: number;
      infoCount: number;
    }
  ): MailOptions {
    const subject = `危急值预警汇总 (${summary.totalCount} 条)`;

    const textContent = `危急值预警汇总

统计概览:
- 预警总数: ${summary.totalCount}
- 严重预警: ${summary.criticalCount}
- 错误预警: ${summary.errorCount}
- 警告预警: ${summary.warningCount}
- 提示预警: ${summary.infoCount}

预警详情 (前10条):
${alerts
  .slice(0, 10)
  .map((alert, index) => {
    const levelEmoji = this.getLevelEmoji(alert.level);
    return `${index + 1}. ${levelEmoji} ${alert.ruleName}
   患者: ${alert.title.split(' - ')[0].replace(/^\[.*?\]\s/, '')}
   超时: ${formatDuration(alert.timeoutDuration - alert.expectedDuration)}`;
  })
  .join('\n\n')}

汇总时间: ${this.formatTime(new Date())}

请关注并处理相关预警！`;

    const htmlContent = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; }
    .header { background: #343a40; color: white; padding: 20px; border-radius: 8px 8px 0 0; }
    .content { background: #f9f9f9; padding: 20px; border: 1px solid #ddd; border-top: none; }
    .stats { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; margin-bottom: 20px; }
    .stat-card { background: white; padding: 15px; border-radius: 8px; text-align: center; box-shadow: 0 1px 3px rgba(0,0,0,0.1); }
    .stat-number { font-size: 24px; font-weight: bold; margin-bottom: 5px; }
    .stat-label { font-size: 12px; color: #666; }
    .stat-total .stat-number { color: #343a40; }
    .stat-critical .stat-number { color: #dc3545; }
    .stat-error .stat-number { color: #fd7e14; }
    .stat-warning .stat-number { color: #ffc107; }
    .stat-info .stat-number { color: #17a2b8; }
    .section { margin-bottom: 20px; }
    .section-title { font-weight: bold; color: #555; margin-bottom: 10px; border-bottom: 1px solid #eee; padding-bottom: 5px; }
    .alert-item { background: white; padding: 15px; border-radius: 8px; margin-bottom: 10px; box-shadow: 0 1px 3px rgba(0,0,0,0.1); }
    .alert-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
    .alert-title { font-weight: 500; }
    .alert-meta { font-size: 12px; color: #666; }
    .footer { text-align: center; color: #999; font-size: 12px; margin-top: 20px; padding-top: 20px; border-top: 1px solid #eee; }
  </style>
</head>
<body>
  <div class="header">
    <h2 style="margin: 0;">危急值预警汇总</h2>
    <p style="margin: 5px 0 0 0; opacity: 0.9;">共 ${summary.totalCount} 条预警</p>
  </div>
  <div class="content">
    <div class="stats">
      <div class="stat-card stat-total">
        <div class="stat-number">${summary.totalCount}</div>
        <div class="stat-label">总数</div>
      </div>
      <div class="stat-card stat-critical">
        <div class="stat-number">${summary.criticalCount}</div>
        <div class="stat-label">严重</div>
      </div>
      <div class="stat-card stat-error">
        <div class="stat-number">${summary.errorCount}</div>
        <div class="stat-label">错误</div>
      </div>
      <div class="stat-card stat-warning">
        <div class="stat-number">${summary.warningCount}</div>
        <div class="stat-label">警告</div>
      </div>
      <div class="stat-card stat-info">
        <div class="stat-number">${summary.infoCount}</div>
        <div class="stat-label">提示</div>
      </div>
    </div>
    <div class="section">
      <div class="section-title">预警详情 (前10条)</div>
      ${alerts
        .slice(0, 10)
        .map((alert, index) => {
          const levelEmoji = this.getLevelEmoji(alert.level);
          return `
        <div class="alert-item">
          <div class="alert-header">
            <span class="alert-title">${index + 1}. ${levelEmoji} ${alert.ruleName}</span>
          </div>
          <div class="alert-meta">
            患者: ${alert.title.split(' - ')[0].replace(/^\[.*?\]\s/, '')} |
            超时: ${formatDuration(alert.timeoutDuration - alert.expectedDuration)}
          </div>
        </div>`;
        })
        .join('')}
    </div>
  </div>
  <div class="footer">
    <p>汇总时间: ${this.formatTime(new Date())}</p>
    <p>请关注并处理相关预警！</p>
  </div>
</body>
</html>`;

    return {
      from: this.config.fromName
        ? `"${this.config.fromName}" <${this.config.from}>`
        : this.config.from,
      to: this.config.to,
      cc: this.config.cc,
      subject: `${this.config.subjectPrefix} ${subject}`,
      text: textContent,
      html: htmlContent,
    };
  }

  /**
   * 发送邮件（带重试）
   * @param mailOptions 邮件选项
   * @param messageId 消息ID（用于日志）
   * @returns 推送结果
   */
  private async sendWithRetry(mailOptions: MailOptions, messageId: string): Promise<PushResult> {
    let lastError: string | undefined;

    for (let attempt = 1; attempt <= this.config.maxRetries; attempt++) {
      try {
        const result = await this.send(mailOptions);

        if (result.success) {
          this.logger.info('邮件发送成功', {
            messageId,
            attempt,
            channel: 'email',
            to: mailOptions.to,
          });
          return result;
        }

        lastError = result.error;

        // 尝试重试
        if (attempt < this.config.maxRetries) {
          this.logger.warn(`邮件发送失败，准备重试 (${attempt}/${this.config.maxRetries})`, {
            messageId,
            error: lastError,
          });
          await sleep(this.config.retryInterval * attempt);
        }
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error);

        if (attempt < this.config.maxRetries) {
          this.logger.warn(`邮件发送异常，准备重试 (${attempt}/${this.config.maxRetries})`, {
            messageId,
            error: lastError,
          });
          await sleep(this.config.retryInterval * attempt);
        }
      }
    }

    this.logger.error('邮件发送最终失败', {
      messageId,
      attempts: this.config.maxRetries,
      error: lastError,
    });

    return {
      success: false,
      channel: 'email',
      timestamp: new Date(),
      error: lastError ?? '发送失败',
    };
  }

  /**
   * 发送邮件
   * @param mailOptions 邮件选项
   * @returns 推送结果
   */
  private async send(mailOptions: MailOptions): Promise<PushResult> {
    try {
      const transporter = await this.initTransporter();

      // 使用 nodemailer 发送
      const nodemailerModule = await import('nodemailer');
      const nodemailer = nodemailerModule.default || nodemailerModule;
      const info = await (transporter as ReturnType<typeof nodemailer.createTransport>).sendMail({
        from: mailOptions.from,
        to: Array.isArray(mailOptions.to) ? mailOptions.to.join(', ') : mailOptions.to,
        cc: mailOptions.cc
          ? Array.isArray(mailOptions.cc)
            ? mailOptions.cc.join(', ')
            : mailOptions.cc
          : undefined,
        bcc: mailOptions.bcc
          ? Array.isArray(mailOptions.bcc)
            ? mailOptions.bcc.join(', ')
            : mailOptions.bcc
          : undefined,
        subject: mailOptions.subject,
        text: mailOptions.text,
        html: mailOptions.html,
        attachments: mailOptions.attachments?.map(att => ({
          filename: att.filename,
          content: att.content,
          contentType: att.contentType,
        })),
      });

      this.logger.debug('邮件发送响应', {
        messageId: info.messageId,
        response: info.response,
      });

      return {
        success: true,
        channel: 'email',
        timestamp: new Date(),
        response: {
          messageId: info.messageId,
          response: info.response,
        },
      };
    } catch (error) {
      return {
        success: false,
        channel: 'email',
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
      [AlertLevel.INFO]: '#17a2b8',
      [AlertLevel.WARNING]: '#ffc107',
      [AlertLevel.ERROR]: '#fd7e14',
      [AlertLevel.CRITICAL]: '#dc3545',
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
    return !!(
      this.config.host &&
      this.config.port &&
      this.config.from &&
      this.config.to.length > 0 &&
      this.config.enabled
    );
  }

  /**
   * 获取配置
   * @returns 配置对象
   */
  getConfig(): EmailPusherConfig {
    return {
      host: this.config.host,
      port: this.config.port,
      secure: this.config.secure,
      username: this.config.username,
      password: this.config.password,
      from: this.config.from,
      fromName: this.config.fromName,
      to: this.config.to,
      cc: this.config.cc,
      enabled: this.config.enabled,
      maxRetries: this.config.maxRetries,
      retryInterval: this.config.retryInterval,
      subjectPrefix: this.config.subjectPrefix,
      logger: this.config.logger,
    };
  }

  /**
   * 更新配置
   * @param config 新配置
   */
  updateConfig(config: Partial<EmailPusherConfig>): void {
    if (config.host !== undefined) this.config.host = config.host;
    if (config.port !== undefined) this.config.port = config.port;
    if (config.secure !== undefined) this.config.secure = config.secure;
    if (config.username !== undefined) this.config.username = config.username;
    if (config.password !== undefined) this.config.password = config.password;
    if (config.from !== undefined) this.config.from = config.from;
    if (config.fromName !== undefined) this.config.fromName = config.fromName;
    if (config.to !== undefined) this.config.to = config.to;
    if (config.cc !== undefined) this.config.cc = config.cc;
    if (config.enabled !== undefined) this.config.enabled = config.enabled;
    if (config.maxRetries !== undefined) this.config.maxRetries = config.maxRetries;
    if (config.retryInterval !== undefined) this.config.retryInterval = config.retryInterval;
    if (config.subjectPrefix !== undefined) this.config.subjectPrefix = config.subjectPrefix;
    if (config.logger !== undefined) {
      this.config.logger = config.logger;
      this.logger = config.logger;
    }

    // 配置变更后重置传输器
    this.transporter = null;
  }

  /**
   * 验证 SMTP 连接
   * @returns 是否连接成功
   */
  async verifyConnection(): Promise<boolean> {
    try {
      const transporter = await this.initTransporter();
      const nodemailerModule = await import('nodemailer');
      const nodemailer = nodemailerModule.default || nodemailerModule;
      await (transporter as ReturnType<typeof nodemailer.createTransport>).verify();
      return true;
    } catch (error) {
      this.logger.error('SMTP 连接验证失败', { error });
      return false;
    }
  }
}

/**
 * 从配置创建邮件推送器
 * @param config 邮件配置
 * @param logger 日志记录器
 * @returns 邮件推送器实例
 */
export function createEmailPusher(config: EmailConfig, logger?: Logger): EmailPusher {
  return new EmailPusher({
    host: config.host,
    port: config.port,
    secure: config.secure,
    username: config.username,
    password: config.password,
    from: config.from,
    to: config.to,
    enabled: config.enabled,
    logger,
  });
}

// 默认邮件推送器实例
let defaultPusher: EmailPusher | null = null;

/**
 * 获取默认邮件推送器
 * @param config 可选配置
 * @returns 邮件推送器实例
 */
export function getEmailPusher(config?: EmailPusherConfig): EmailPusher {
  if (!defaultPusher && config) {
    defaultPusher = new EmailPusher(config);
  }
  if (!defaultPusher) {
    throw new Error('邮件推送器未初始化，请先调用 initEmailPusher 或 getEmailPusher(config)');
  }
  return defaultPusher;
}

/**
 * 初始化默认邮件推送器
 * @param config 配置
 * @returns 邮件推送器实例
 */
export function initEmailPusher(config: EmailPusherConfig): EmailPusher {
  defaultPusher = new EmailPusher(config);
  return defaultPusher;
}

/**
 * 重置默认邮件推送器
 */
export function resetEmailPusher(): void {
  defaultPusher = null;
}

/**
 * 便捷函数：推送预警消息
 * @param alert 预警信息
 * @param config 配置
 * @returns 推送结果
 */
export async function pushAlert(alert: Alert, config: EmailPusherConfig): Promise<PushResult> {
  const pusher = new EmailPusher(config);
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
  config: EmailPusherConfig
): Promise<PushResult[]> {
  const pusher = new EmailPusher(config);
  return pusher.pushBatch(alerts);
}
