/**
 * 企业微信推送模块单元测试
 */

import {
  WechatWorkPusher,
  WechatWorkPusherConfig,
  createWechatWorkPusher,
  pushAlert,
  pushAlerts,
  initWechatWorkPusher,
  getWechatWorkPusher,
  resetWechatWorkPusher
} from '../src/push/wechat-work';
import {
  Alert,
  AlertLevel,
  TimelineNode,
  TimelineNodeType
} from '../src/types';

// Mock fetch
const mockFetch = jest.fn();
global.fetch = mockFetch;

// 创建测试用的预警对象
function createTestAlert(level: AlertLevel = AlertLevel.WARNING): Alert {
  const fromNode: TimelineNode = {
    id: 'node-001',
    criticalValueId: 'cv-001',
    type: TimelineNodeType.ISSUE,
    name: 'LIS发出',
    timestamp: new Date('2026-04-25T10:00:00'),
    operatorId: 'op-001',
    operatorName: '检验科张医生'
  };

  const toNode: TimelineNode = {
    id: 'node-002',
    criticalValueId: 'cv-001',
    type: TimelineNodeType.RECEIVE,
    name: '护士站接收',
    timestamp: new Date('2026-04-25T10:45:00'),
    operatorId: 'op-002',
    operatorName: '内科李护士'
  };

  return {
    id: 'alert-001',
    criticalValueId: 'cv-001',
    timelineId: 'timeline-001',
    ruleId: 'rule-001',
    ruleName: 'LIS发出后30分钟未接收',
    level,
    title: '[警告] 张三(P001) - 血钾 - LIS发出后30分钟未接收',
    content: '测试预警内容',
    timeoutDuration: 45 * 60 * 1000, // 45分钟
    expectedDuration: 30 * 60 * 1000, // 30分钟
    fromNode,
    toNode,
    createdAt: new Date(),
    handled: false
  };
}

// 创建测试配置
function createTestConfig(): WechatWorkPusherConfig {
  return {
    webhookUrl: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=test-key',
    enabled: true,
    maxRetries: 3,
    retryInterval: 100
  };
}

describe('WechatWorkPusher', () => {
  beforeEach(() => {
    mockFetch.mockClear();
    resetWechatWorkPusher();
  });

  describe('constructor', () => {
    it('应该正确初始化配置', () => {
      const config = createTestConfig();
      const pusher = new WechatWorkPusher(config);

      expect(pusher.isConfigured()).toBe(true);
      expect(pusher.getConfig().webhookUrl).toBe(config.webhookUrl);
      expect(pusher.getConfig().enabled).toBe(true);
      expect(pusher.getConfig().maxRetries).toBe(3);
    });

    it('应该使用默认值', () => {
      const config = {
        webhookUrl: 'https://test.com/webhook'
      };
      const pusher = new WechatWorkPusher(config);

      expect(pusher.getConfig().enabled).toBe(true);
      expect(pusher.getConfig().maxRetries).toBe(3);
      expect(pusher.getConfig().retryInterval).toBe(1000);
    });

    it('应该正确处理禁用状态', () => {
      const config = {
        webhookUrl: 'https://test.com/webhook',
        enabled: false
      };
      const pusher = new WechatWorkPusher(config);

      expect(pusher.isConfigured()).toBe(false);
    });
  });

  describe('push', () => {
    it('应该成功推送预警消息', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ errcode: 0, errmsg: 'ok' })
      });

      const pusher = new WechatWorkPusher(createTestConfig());
      const alert = createTestAlert();
      const result = await pusher.push(alert);

      expect(result.success).toBe(true);
      expect(result.channel).toBe('wechat-work');
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('推送禁用时应该返回失败', async () => {
      const config = {
        webhookUrl: 'https://test.com/webhook',
        enabled: false
      };
      const pusher = new WechatWorkPusher(config);
      const alert = createTestAlert();
      const result = await pusher.push(alert);

      expect(result.success).toBe(false);
      expect(result.error).toBe('推送已禁用');
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('Webhook URL 未配置时应该返回失败', async () => {
      const config = {
        webhookUrl: '',
        enabled: true
      };
      const pusher = new WechatWorkPusher(config);
      const alert = createTestAlert();
      const result = await pusher.push(alert);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Webhook URL 未配置');
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('HTTP 错误时应该返回失败', async () => {
      // HTTP 错误会触发重试，确保所有重试都返回错误
      mockFetch.mockResolvedValue({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        json: async () => ({ errcode: 0, errmsg: 'ok' })
      });

      const config = {
        ...createTestConfig(),
        maxRetries: 1,
        retryInterval: 10
      };
      const pusher = new WechatWorkPusher(config);
      const alert = createTestAlert();
      const result = await pusher.push(alert);

      expect(result.success).toBe(false);
      expect(result.error).toContain('HTTP 错误');
    });

    it('企业微信 API 错误时应该返回失败', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ errcode: 40001, errmsg: 'invalid webhook url' })
      });

      const pusher = new WechatWorkPusher(createTestConfig());
      const alert = createTestAlert();
      const result = await pusher.push(alert);

      expect(result.success).toBe(false);
      expect(result.error).toBe('invalid webhook url');
      expect(result.response).toEqual({ errcode: 40001, errmsg: 'invalid webhook url' });
    });

    it('网络错误时应该重试', async () => {
      mockFetch.mockRejectedValueOnce(new Error('Network error'));
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ errcode: 0, errmsg: 'ok' })
      });

      const config = {
        ...createTestConfig(),
        maxRetries: 2,
        retryInterval: 50
      };
      const pusher = new WechatWorkPusher(config);
      const alert = createTestAlert();
      const result = await pusher.push(alert);

      expect(result.success).toBe(true);
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it('多次失败后应该返回最终错误', async () => {
      mockFetch.mockRejectedValue(new Error('Network error'));

      const config = {
        ...createTestConfig(),
        maxRetries: 2,
        retryInterval: 50
      };
      const pusher = new WechatWorkPusher(config);
      const alert = createTestAlert();
      const result = await pusher.push(alert);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Network error');
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    it('应该正确构建 Markdown 消息', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ errcode: 0, errmsg: 'ok' })
      });

      const pusher = new WechatWorkPusher(createTestConfig());
      const alert = createTestAlert(AlertLevel.CRITICAL);
      await pusher.push(alert);

      const callArg = mockFetch.mock.calls[0];
      const body = JSON.parse(callArg[1].body);

      expect(body.msgtype).toBe('markdown');
      expect(body.markdown.content).toContain('危急值预警通知');
      expect(body.markdown.content).toContain('严重');
      expect(body.markdown.content).toContain('LIS发出后30分钟未接收');
    });
  });

  describe('pushBatch', () => {
    it('应该批量推送多个预警', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({ errcode: 0, errmsg: 'ok' })
      });

      const pusher = new WechatWorkPusher(createTestConfig());
      const alerts = [
        createTestAlert(AlertLevel.WARNING),
        createTestAlert(AlertLevel.ERROR),
        createTestAlert(AlertLevel.CRITICAL)
      ];
      const results = await pusher.pushBatch(alerts);

      expect(results.length).toBe(3);
      expect(results.every(r => r.success)).toBe(true);
      expect(mockFetch).toHaveBeenCalledTimes(3);
    });

    it('批量推送时部分失败应该返回对应结果', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ errcode: 0, errmsg: 'ok' })
      });
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ errcode: 40001, errmsg: 'error' })
      });
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ errcode: 0, errmsg: 'ok' })
      });

      const pusher = new WechatWorkPusher(createTestConfig());
      const alerts = [
        createTestAlert(),
        createTestAlert(),
        createTestAlert()
      ];
      const results = await pusher.pushBatch(alerts);

      expect(results.length).toBe(3);
      expect(results[0].success).toBe(true);
      expect(results[1].success).toBe(false);
      expect(results[2].success).toBe(true);
    });
  });

  describe('pushSummary', () => {
    it('应该推送汇总消息', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ errcode: 0, errmsg: 'ok' })
      });

      const pusher = new WechatWorkPusher(createTestConfig());
      const alerts = [
        createTestAlert(AlertLevel.CRITICAL),
        createTestAlert(AlertLevel.ERROR),
        createTestAlert(AlertLevel.WARNING)
      ];
      const summary = {
        totalCount: 3,
        criticalCount: 1,
        errorCount: 1,
        warningCount: 1,
        infoCount: 0
      };
      const result = await pusher.pushSummary(alerts, summary);

      expect(result.success).toBe(true);

      const callArg = mockFetch.mock.calls[0];
      const body = JSON.parse(callArg[1].body);

      expect(body.msgtype).toBe('markdown');
      expect(body.markdown.content).toContain('危急值预警汇总');
      expect(body.markdown.content).toContain('预警总数: 3');
      expect(body.markdown.content).toContain('严重预警: 1');
    });
  });

  describe('sendCustomMessage', () => {
    it('应该发送自定义 Markdown 消息', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ errcode: 0, errmsg: 'ok' })
      });

      const pusher = new WechatWorkPusher(createTestConfig());
      const result = await pusher.sendCustomMessage('自定义消息内容', true);

      expect(result.success).toBe(true);

      const callArg = mockFetch.mock.calls[0];
      const body = JSON.parse(callArg[1].body);

      expect(body.msgtype).toBe('markdown');
      expect(body.markdown.content).toBe('自定义消息内容');
    });

    it('应该发送自定义文本消息', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ errcode: 0, errmsg: 'ok' })
      });

      const pusher = new WechatWorkPusher(createTestConfig());
      const result = await pusher.sendCustomMessage('自定义消息内容', false);

      expect(result.success).toBe(true);

      const callArg = mockFetch.mock.calls[0];
      const body = JSON.parse(callArg[1].body);

      expect(body.msgtype).toBe('text');
      expect(body.text.content).toBe('自定义消息内容');
    });
  });

  describe('updateConfig', () => {
    it('应该正确更新配置', () => {
      const pusher = new WechatWorkPusher(createTestConfig());

      pusher.updateConfig({
        webhookUrl: 'https://new.webhook.url',
        enabled: false,
        maxRetries: 5
      });

      const config = pusher.getConfig();
      expect(config.webhookUrl).toBe('https://new.webhook.url');
      expect(config.enabled).toBe(false);
      expect(config.maxRetries).toBe(5);
    });
  });

  describe('getLevelEmoji', () => {
    it('不同级别应该返回不同 Emoji', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({ errcode: 0, errmsg: 'ok' })
      });

      const pusher = new WechatWorkPusher(createTestConfig());

      await pusher.push(createTestAlert(AlertLevel.INFO));
      await pusher.push(createTestAlert(AlertLevel.WARNING));
      await pusher.push(createTestAlert(AlertLevel.ERROR));
      await pusher.push(createTestAlert(AlertLevel.CRITICAL));

      const calls = mockFetch.mock.calls;
      const bodies = calls.map(c => JSON.parse(c[1].body));

      expect(bodies[0].markdown.content).toContain('ℹ️');
      expect(bodies[1].markdown.content).toContain('⚠️');
      expect(bodies[2].markdown.content).toContain('❌');
      expect(bodies[3].markdown.content).toContain('🔴');
    });
  });
});

describe('便捷函数', () => {
  beforeEach(() => {
    mockFetch.mockClear();
    resetWechatWorkPusher();
  });

  describe('createWechatWorkPusher', () => {
    it('应该从配置创建推送器', () => {
      const config = {
        webhookUrl: 'https://test.com/webhook',
        enabled: true
      };
      const pusher = createWechatWorkPusher(config);

      expect(pusher).toBeInstanceOf(WechatWorkPusher);
      expect(pusher.isConfigured()).toBe(true);
    });
  });

  describe('pushAlert', () => {
    it('应该推送单个预警', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ errcode: 0, errmsg: 'ok' })
      });

      const config = createTestConfig();
      const alert = createTestAlert();
      const result = await pushAlert(alert, config);

      expect(result.success).toBe(true);
    });
  });

  describe('pushAlerts', () => {
    it('应该批量推送预警', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: async () => ({ errcode: 0, errmsg: 'ok' })
      });

      const config = createTestConfig();
      const alerts = [createTestAlert(), createTestAlert()];
      const results = await pushAlerts(alerts, config);

      expect(results.length).toBe(2);
      expect(results.every(r => r.success)).toBe(true);
    });
  });

  describe('单例管理', () => {
    it('initWechatWorkPusher 应该初始化默认实例', () => {
      const config = createTestConfig();
      const pusher = initWechatWorkPusher(config);

      expect(pusher).toBeInstanceOf(WechatWorkPusher);
      expect(getWechatWorkPusher()).toBe(pusher);
    });

    it('getWechatWorkPusher 未初始化时应该抛出错误', () => {
      expect(() => getWechatWorkPusher()).toThrow();
    });

    it('getWechatWorkPusher 有配置时应该自动初始化', () => {
      const config = createTestConfig();
      const pusher = getWechatWorkPusher(config);

      expect(pusher).toBeInstanceOf(WechatWorkPusher);
    });

    it('resetWechatWorkPusher 应该清除默认实例', () => {
      const config = createTestConfig();
      initWechatWorkPusher(config);
      resetWechatWorkPusher();

      expect(() => getWechatWorkPusher()).toThrow();
    });
  });
});

describe('消息格式', () => {
  beforeEach(() => {
    mockFetch.mockClear();
  });

  it('预警消息应该包含完整信息', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ errcode: 0, errmsg: 'ok' })
    });

    const pusher = new WechatWorkPusher(createTestConfig());
    const alert = createTestAlert();
    await pusher.push(alert);

    const body = JSON.parse(mockFetch.mock.calls[0][1].body);
    const content = body.markdown.content;

    // 检查关键信息
    expect(content).toContain('危急值预警通知');
    expect(content).toContain('预警级别');
    expect(content).toContain('预警规则');
    expect(content).toContain('患者信息');
    expect(content).toContain('超时详情');
    expect(content).toContain('时间节点');
    expect(content).toContain('预警时间');
    expect(content).toContain('预警ID');
  });

  it('汇总消息应该包含统计信息', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ errcode: 0, errmsg: 'ok' })
    });

    const pusher = new WechatWorkPusher(createTestConfig());
    const alerts = [createTestAlert(), createTestAlert()];
    const summary = {
      totalCount: 2,
      criticalCount: 0,
      errorCount: 0,
      warningCount: 2,
      infoCount: 0
    };
    await pusher.pushSummary(alerts, summary);

    const body = JSON.parse(mockFetch.mock.calls[0][1].body);
    const content = body.markdown.content;

    expect(content).toContain('危急值预警汇总');
    expect(content).toContain('统计概览');
    expect(content).toContain('预警总数: 2');
    expect(content).toContain('预警详情');
    expect(content).toContain('汇总时间');
  });

  it('未完成节点的预警应该显示"尚未完成"', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ errcode: 0, errmsg: 'ok' })
    });

    const pusher = new WechatWorkPusher(createTestConfig());
    const alert = createTestAlert();
    alert.toNode = undefined; // 模拟未完成
    await pusher.push(alert);

    const body = JSON.parse(mockFetch.mock.calls[0][1].body);
    const content = body.markdown.content;

    expect(content).toContain('尚未完成');
  });
});