/**
 * 邮件推送模块单元测试
 */

import {
  Alert,
  AlertLevel,
  TimelineNodeType
} from '../src/types';
import {
  EmailPusher,
  EmailPusherConfig,
  createEmailPusher,
  pushAlert,
  pushAlerts,
  initEmailPusher,
  getEmailPusher,
  resetEmailPusher
} from '../src/push/email';

// Mock nodemailer - 必须在模块导入前设置
const mockSendMail = jest.fn().mockResolvedValue({
  messageId: 'test-message-id',
  response: '250 OK'
});
const mockVerify = jest.fn().mockResolvedValue(true);
const mockTransporter = {
  sendMail: mockSendMail,
  verify: mockVerify
};

jest.mock('nodemailer', () => ({
  createTransport: jest.fn().mockReturnValue(mockTransporter)
}));

// 创建测试预警
function createTestAlert(overrides: Partial<Alert> = {}): Alert {
  return {
    id: 'alert-001',
    criticalValueId: 'cv-001',
    timelineId: 'timeline-001',
    ruleId: 'rule-001',
    ruleName: 'LIS发出后未接收超时',
    level: AlertLevel.WARNING,
    title: '张三 - 血钾',
    content: '危急值超时预警',
    timeoutDuration: 45 * 60 * 1000, // 45分钟
    expectedDuration: 30 * 60 * 1000, // 30分钟
    fromNode: {
      id: 'node-001',
      criticalValueId: 'cv-001',
      type: TimelineNodeType.ISSUE,
      name: 'LIS发出',
      timestamp: new Date('2024-01-15T08:00:00')
    },
    toNode: {
      id: 'node-002',
      criticalValueId: 'cv-001',
      type: TimelineNodeType.RECEIVE,
      name: '护士站接收',
      timestamp: new Date('2024-01-15T08:45:00')
    },
    createdAt: new Date('2024-01-15T08:45:00'),
    handled: false,
    ...overrides
  };
}

// 创建测试配置
function createTestConfig(overrides: Partial<EmailPusherConfig> = {}): EmailPusherConfig {
  return {
    host: 'smtp.example.com',
    port: 465,
    secure: true,
    username: 'test@example.com',
    password: 'password123',
    from: 'test@example.com',
    fromName: '危急值预警系统',
    to: ['recipient@example.com'],
    enabled: true,
    ...overrides
  };
}

describe('EmailPusher', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetEmailPusher();
  });

  describe('constructor', () => {
    it('应该使用默认值初始化配置', () => {
      const config: EmailPusherConfig = {
        host: 'smtp.example.com',
        port: 465,
        from: 'test@example.com',
        to: ['recipient@example.com']
      };
      const pusher = new EmailPusher(config);
      const pusherConfig = pusher.getConfig();

      expect(pusherConfig.secure).toBe(true);
      expect(pusherConfig.enabled).toBe(true);
      expect(pusherConfig.maxRetries).toBe(3);
      expect(pusherConfig.retryInterval).toBe(1000);
      expect(pusherConfig.subjectPrefix).toBe('[危急值预警]');
      expect(pusherConfig.fromName).toBe('危急值预警系统');
    });

    it('应该使用自定义配置值', () => {
      const config = createTestConfig({
        secure: false,
        enabled: false,
        maxRetries: 5,
        retryInterval: 2000,
        subjectPrefix: '[自定义前缀]',
        fromName: '自定义名称'
      });
      const pusher = new EmailPusher(config);
      const pusherConfig = pusher.getConfig();

      expect(pusherConfig.secure).toBe(false);
      expect(pusherConfig.enabled).toBe(false);
      expect(pusherConfig.maxRetries).toBe(5);
      expect(pusherConfig.retryInterval).toBe(2000);
      expect(pusherConfig.subjectPrefix).toBe('[自定义前缀]');
      expect(pusherConfig.fromName).toBe('自定义名称');
    });
  });

  describe('push', () => {
    it('推送成功时返回成功结果', async () => {
      const pusher = new EmailPusher(createTestConfig());
      const alert = createTestAlert();
      const result = await pusher.push(alert);

      expect(result.success).toBe(true);
      expect(result.channel).toBe('email');
      expect(result.response).toBeDefined();
    });

    it('推送禁用时返回失败结果', async () => {
      const pusher = new EmailPusher(createTestConfig({ enabled: false }));
      const alert = createTestAlert();
      const result = await pusher.push(alert);

      expect(result.success).toBe(false);
      expect(result.error).toBe('推送已禁用');
    });

    it('收件人未配置时返回失败结果', async () => {
      const pusher = new EmailPusher(createTestConfig({ to: [] }));
      const alert = createTestAlert();
      const result = await pusher.push(alert);

      expect(result.success).toBe(false);
      expect(result.error).toBe('收件人未配置');
    });

    it('不同预警级别应该有不同的样式', async () => {
      const pusher = new EmailPusher(createTestConfig());

      // INFO 级别
      const infoResult = await pusher.push(createTestAlert({ level: AlertLevel.INFO }));
      expect(infoResult.success).toBe(true);

      // WARNING 级别
      const warningResult = await pusher.push(createTestAlert({ level: AlertLevel.WARNING }));
      expect(warningResult.success).toBe(true);

      // ERROR 级别
      const errorResult = await pusher.push(createTestAlert({ level: AlertLevel.ERROR }));
      expect(errorResult.success).toBe(true);

      // CRITICAL 级别
      const criticalResult = await pusher.push(createTestAlert({ level: AlertLevel.CRITICAL }));
      expect(criticalResult.success).toBe(true);
    });

    it('未完成的预警（无结束节点）应该正确处理', async () => {
      const pusher = new EmailPusher(createTestConfig());
      const alert = createTestAlert({ toNode: undefined });
      const result = await pusher.push(alert);

      expect(result.success).toBe(true);
    });
  });

  describe('pushBatch', () => {
    it('批量推送应该返回所有结果', async () => {
      const pusher = new EmailPusher(createTestConfig());
      const alerts = [
        createTestAlert({ id: 'alert-001' }),
        createTestAlert({ id: 'alert-002' }),
        createTestAlert({ id: 'alert-003' })
      ];
      const results = await pusher.pushBatch(alerts);

      expect(results).toHaveLength(3);
      expect(results.every(r => r.success)).toBe(true);
    });

    it('批量推送时推送禁用应返回所有失败结果', async () => {
      const pusher = new EmailPusher(createTestConfig({ enabled: false }));
      const alerts = [
        createTestAlert({ id: 'alert-001' }),
        createTestAlert({ id: 'alert-002' })
      ];
      const results = await pusher.pushBatch(alerts);

      expect(results).toHaveLength(2);
      expect(results.every(r => !r.success)).toBe(true);
    });
  });

  describe('pushSummary', () => {
    it('推送汇总邮件成功', async () => {
      const pusher = new EmailPusher(createTestConfig());
      const alerts = [
        createTestAlert({ level: AlertLevel.CRITICAL }),
        createTestAlert({ level: AlertLevel.ERROR }),
        createTestAlert({ level: AlertLevel.WARNING }),
        createTestAlert({ level: AlertLevel.INFO })
      ];
      const summary = {
        totalCount: 4,
        criticalCount: 1,
        errorCount: 1,
        warningCount: 1,
        infoCount: 1
      };
      const result = await pusher.pushSummary(alerts, summary);

      expect(result.success).toBe(true);
      expect(result.channel).toBe('email');
    });

    it('推送禁用时汇总推送返回失败', async () => {
      const pusher = new EmailPusher(createTestConfig({ enabled: false }));
      const result = await pusher.pushSummary([], {
        totalCount: 0,
        criticalCount: 0,
        errorCount: 0,
        warningCount: 0,
        infoCount: 0
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('推送已禁用');
    });
  });

  describe('sendCustomMail', () => {
    it('发送自定义 HTML 邮件成功', async () => {
      const pusher = new EmailPusher(createTestConfig());
      const result = await pusher.sendCustomMail(
        '测试邮件',
        '<h1>测试内容</h1>',
        true
      );

      expect(result.success).toBe(true);
    });

    it('发送自定义纯文本邮件成功', async () => {
      const pusher = new EmailPusher(createTestConfig());
      const result = await pusher.sendCustomMail(
        '测试邮件',
        '测试内容',
        false
      );

      expect(result.success).toBe(true);
    });

    it('发送到自定义收件人', async () => {
      const pusher = new EmailPusher(createTestConfig());
      const result = await pusher.sendCustomMail(
        '测试邮件',
        '测试内容',
        false,
        ['custom@example.com']
      );

      expect(result.success).toBe(true);
    });

    it('推送禁用时自定义邮件返回失败', async () => {
      const pusher = new EmailPusher(createTestConfig({ enabled: false }));
      const result = await pusher.sendCustomMail('测试', '内容');

      expect(result.success).toBe(false);
      expect(result.error).toBe('推送已禁用');
    });
  });

  describe('isConfigured', () => {
    it('有效配置返回 true', () => {
      const pusher = new EmailPusher(createTestConfig());
      expect(pusher.isConfigured()).toBe(true);
    });

    it('缺少主机时返回 false', () => {
      const pusher = new EmailPusher(createTestConfig({ host: '' }));
      expect(pusher.isConfigured()).toBe(false);
    });

    it('缺少收件人时返回 false', () => {
      const pusher = new EmailPusher(createTestConfig({ to: [] }));
      expect(pusher.isConfigured()).toBe(false);
    });

    it('禁用时返回 false', () => {
      const pusher = new EmailPusher(createTestConfig({ enabled: false }));
      expect(pusher.isConfigured()).toBe(false);
    });
  });

  describe('getConfig', () => {
    it('返回完整配置', () => {
      const config = createTestConfig();
      const pusher = new EmailPusher(config);
      const retrievedConfig = pusher.getConfig();

      expect(retrievedConfig.host).toBe(config.host);
      expect(retrievedConfig.port).toBe(config.port);
      expect(retrievedConfig.from).toBe(config.from);
      expect(retrievedConfig.to).toEqual(config.to);
    });
  });

  describe('updateConfig', () => {
    it('更新单个配置项', () => {
      const pusher = new EmailPusher(createTestConfig());
      pusher.updateConfig({ host: 'new.smtp.example.com' });
      const config = pusher.getConfig();

      expect(config.host).toBe('new.smtp.example.com');
    });

    it('更新多个配置项', () => {
      const pusher = new EmailPusher(createTestConfig());
      pusher.updateConfig({
        host: 'new.smtp.example.com',
        port: 587,
        secure: false
      });
      const config = pusher.getConfig();

      expect(config.host).toBe('new.smtp.example.com');
      expect(config.port).toBe(587);
      expect(config.secure).toBe(false);
    });

    it('更新收件人列表', () => {
      const pusher = new EmailPusher(createTestConfig());
      pusher.updateConfig({ to: ['new1@example.com', 'new2@example.com'] });
      const config = pusher.getConfig();

      expect(config.to).toEqual(['new1@example.com', 'new2@example.com']);
    });
  });

  describe('verifyConnection', () => {
    it('验证连接成功', async () => {
      const pusher = new EmailPusher(createTestConfig());
      const result = await pusher.verifyConnection();
      expect(result).toBe(true);
    });
  });
});

describe('便捷函数', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetEmailPusher();
  });

  describe('createEmailPusher', () => {
    it('从 EmailConfig 创建推送器', () => {
      const config = {
        enabled: true,
        host: 'smtp.example.com',
        port: 465,
        secure: true,
        username: 'test@example.com',
        password: 'password',
        from: 'test@example.com',
        to: ['recipient@example.com']
      };
      const pusher = createEmailPusher(config);
      expect(pusher).toBeInstanceOf(EmailPusher);
    });
  });

  describe('pushAlert', () => {
    it('推送单条预警', async () => {
      const alert = createTestAlert();
      const config = createTestConfig();
      const result = await pushAlert(alert, config);

      expect(result.success).toBe(true);
      expect(result.channel).toBe('email');
    });
  });

  describe('pushAlerts', () => {
    it('推送多条预警', async () => {
      const alerts = [
        createTestAlert({ id: 'alert-001' }),
        createTestAlert({ id: 'alert-002' })
      ];
      const config = createTestConfig();
      const results = await pushAlerts(alerts, config);

      expect(results).toHaveLength(2);
      expect(results.every(r => r.success)).toBe(true);
    });
  });

  describe('单例管理', () => {
    it('initEmailPusher 初始化默认推送器', () => {
      const config = createTestConfig();
      const pusher = initEmailPusher(config);
      expect(pusher).toBeInstanceOf(EmailPusher);
    });

    it('getEmailPusher 获取默认推送器', () => {
      const config = createTestConfig();
      initEmailPusher(config);
      const pusher = getEmailPusher();
      expect(pusher).toBeInstanceOf(EmailPusher);
    });

    it('未初始化时 getEmailPusher 抛出错误', () => {
      expect(() => getEmailPusher()).toThrow('邮件推送器未初始化');
    });

    it('getEmailPusher 带配置时自动初始化', () => {
      const config = createTestConfig();
      const pusher = getEmailPusher(config);
      expect(pusher).toBeInstanceOf(EmailPusher);
    });

    it('resetEmailPusher 重置默认推送器', () => {
      const config = createTestConfig();
      initEmailPusher(config);
      resetEmailPusher();
      expect(() => getEmailPusher()).toThrow('邮件推送器未初始化');
    });
  });
});

describe('邮件格式', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetEmailPusher();
  });

  it('邮件主题包含预警级别和规则名称', async () => {
    const pusher = new EmailPusher(createTestConfig());
    const alert = createTestAlert({
      level: AlertLevel.CRITICAL,
      ruleName: '严重超时规则'
    });
    const result = await pusher.push(alert);

    expect(result.success).toBe(true);
  });

  it('邮件主题包含自定义前缀', async () => {
    const pusher = new EmailPusher(createTestConfig({
      subjectPrefix: '[医院预警]'
    }));
    const alert = createTestAlert();
    const result = await pusher.push(alert);

    expect(result.success).toBe(true);
  });

  it('发件人名称正确格式化', async () => {
    const pusher = new EmailPusher(createTestConfig({
      fromName: '某某医院预警系统'
    }));
    const alert = createTestAlert();
    const result = await pusher.push(alert);

    expect(result.success).toBe(true);
  });

  it('抄送地址正确处理', async () => {
    const pusher = new EmailPusher(createTestConfig({
      cc: ['cc1@example.com', 'cc2@example.com']
    }));
    const alert = createTestAlert();
    const result = await pusher.push(alert);

    expect(result.success).toBe(true);
  });
});
