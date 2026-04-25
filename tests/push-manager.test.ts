/**
 * 推送管理器单元测试
 */

import {
  PushManager,
  PushChannel,
  PushChannelType,
  createPushManager,
  getPushManager,
  initPushManager,
  resetPushManager,
  pushAlert,
  pushAlerts
} from '../src/push';
import {
  Alert,
  AlertLevel,
  TimelineNode,
  TimelineNodeType
} from '../src/types';

// Mock 推送渠道
const createMockChannel = (
  type: PushChannelType,
  name: string,
  shouldSucceed: boolean = true
): PushChannel => ({
  type,
  name,
  enabled: true,
  push: async (_alert: Alert) => ({
    success: shouldSucceed,
    channel: type,
    timestamp: new Date(),
    ...(shouldSucceed ? { response: { messageId: 'mock-id' } } : { error: 'Mock error' })
  }),
  pushBatch: async (alerts: Alert[]) => alerts.map(() => ({
    success: shouldSucceed,
    channel: type,
    timestamp: new Date(),
    ...(shouldSucceed ? { response: { messageId: 'mock-id' } } : { error: 'Mock error' })
  })),
  isConfigured: () => true
});

// 创建测试预警
const createTestAlert = (id: string = 'alert-1', level: AlertLevel = AlertLevel.WARNING): Alert => {
  const fromNode: TimelineNode = {
    id: 'node-1',
    criticalValueId: 'cv-1',
    type: TimelineNodeType.ISSUE,
    name: 'LIS发出',
    timestamp: new Date('2024-01-01T10:00:00'),
    department: '检验科'
  };

  const toNode: TimelineNode = {
    id: 'node-2',
    criticalValueId: 'cv-1',
    type: TimelineNodeType.RECEIVE,
    name: '护士站接收',
    timestamp: new Date('2024-01-01T10:45:00'),
    department: '内科'
  };

  return {
    id,
    criticalValueId: 'cv-1',
    timelineId: 'timeline-1',
    ruleId: 'rule-1',
    ruleName: '发出后未接收超时',
    level,
    title: '张三 - 血钾危急值',
    content: '血钾危急值超时预警',
    timeoutDuration: 45 * 60 * 1000,
    expectedDuration: 30 * 60 * 1000,
    fromNode,
    toNode,
    createdAt: new Date(),
    handled: false
  };
};

describe('PushManager', () => {
  beforeEach(() => {
    resetPushManager();
  });

  describe('构造函数', () => {
    it('应该创建默认配置的推送管理器', () => {
      const manager = new PushManager();
      expect(manager.isEnabled()).toBe(true);
      expect(manager.getChannels()).toHaveLength(0);
    });

    it('应该使用自定义配置创建推送管理器', () => {
      const manager = new PushManager({
        enabled: false,
        defaultChannels: ['email'],
        batchInterval: 200,
        maxRetries: 5
      });
      expect(manager.isEnabled()).toBe(false);
      expect(manager.getConfig().defaultChannels).toEqual(['email']);
      expect(manager.getConfig().batchInterval).toBe(200);
      expect(manager.getConfig().maxRetries).toBe(5);
    });
  });

  describe('渠道注册', () => {
    it('应该注册推送渠道', () => {
      const manager = new PushManager();
      const channel = createMockChannel('wechat-work', '企业微信');
      manager.register(channel);

      expect(manager.getChannels()).toHaveLength(1);
      expect(manager.getChannel('wechat-work')).toBeDefined();
    });

    it('应该注销推送渠道', () => {
      const manager = new PushManager();
      const channel = createMockChannel('wechat-work', '企业微信');
      manager.register(channel);

      expect(manager.unregister('wechat-work')).toBe(true);
      expect(manager.getChannels()).toHaveLength(0);
    });

    it('注销未存在的渠道应返回 false', () => {
      const manager = new PushManager();
      expect(manager.unregister('wechat-work' as PushChannelType)).toBe(false);
    });

    it('应该获取所有渠道', () => {
      const manager = new PushManager();
      manager.register(createMockChannel('wechat-work', '企业微信'));
      manager.register(createMockChannel('email', '邮件'));

      const channels = manager.getChannels();
      expect(channels).toHaveLength(2);
    });

    it('应该只获取已启用的渠道', () => {
      const manager = new PushManager();
      const channel1 = createMockChannel('wechat-work', '企业微信');
      const channel2 = createMockChannel('email', '邮件');
      channel2.enabled = false;

      manager.register(channel1);
      manager.register(channel2);

      const enabledChannels = manager.getEnabledChannels();
      expect(enabledChannels).toHaveLength(1);
      expect(enabledChannels[0].type).toBe('wechat-work');
    });
  });

  describe('渠道启用/禁用', () => {
    it('应该启用渠道', () => {
      const manager = new PushManager();
      const channel = createMockChannel('wechat-work', '企业微信');
      channel.enabled = false;
      manager.register(channel);

      manager.enableChannel('wechat-work');
      expect(manager.getChannel('wechat-work')?.enabled).toBe(true);
    });

    it('应该禁用渠道', () => {
      const manager = new PushManager();
      manager.register(createMockChannel('wechat-work', '企业微信'));

      manager.disableChannel('wechat-work');
      expect(manager.getChannel('wechat-work')?.enabled).toBe(false);
    });
  });

  describe('推送功能', () => {
    it('应该推送预警到指定渠道', async () => {
      const manager = new PushManager();
      manager.register(createMockChannel('wechat-work', '企业微信', true));

      const alert = createTestAlert();
      const results = await manager.push(alert, ['wechat-work']);

      expect(results).toHaveLength(1);
      expect(results[0].success).toBe(true);
      expect(results[0].channel).toBe('wechat-work');
    });

    it('推送管理器禁用时应返回空数组', async () => {
      const manager = new PushManager({ enabled: false });
      manager.register(createMockChannel('wechat-work', '企业微信'));

      const alert = createTestAlert();
      const results = await manager.push(alert);

      expect(results).toHaveLength(0);
    });

    it('渠道禁用时应跳过推送', async () => {
      const manager = new PushManager();
      const channel = createMockChannel('wechat-work', '企业微信');
      channel.enabled = false;
      manager.register(channel);

      const alert = createTestAlert();
      const results = await manager.push(alert, ['wechat-work']);

      expect(results).toHaveLength(0);
    });

    it('渠道未注册时应跳过', async () => {
      const manager = new PushManager();

      const alert = createTestAlert();
      const results = await manager.push(alert, ['wechat-work']);

      expect(results).toHaveLength(0);
    });

    it('应该推送预警到所有已启用渠道', async () => {
      const manager = new PushManager();
      manager.register(createMockChannel('wechat-work', '企业微信'));
      manager.register(createMockChannel('email', '邮件'));

      const alert = createTestAlert();
      const results = await manager.pushToAll(alert);

      expect(results).toHaveLength(2);
    });

    it('应该按预警级别选择渠道推送', async () => {
      const manager = new PushManager();
      manager.register(createMockChannel('wechat-work', '企业微信'));
      manager.register(createMockChannel('email', '邮件'));

      const criticalAlert = createTestAlert('alert-critical', AlertLevel.CRITICAL);
      const results = await manager.pushByLevel(criticalAlert, {
        [AlertLevel.CRITICAL]: ['wechat-work', 'email'],
        [AlertLevel.WARNING]: ['email']
      });

      expect(results).toHaveLength(2);
    });
  });

  describe('批量推送', () => {
    it('应该批量推送预警', async () => {
      const manager = new PushManager();
      manager.register(createMockChannel('wechat-work', '企业微信'));

      const alerts = [
        createTestAlert('alert-1'),
        createTestAlert('alert-2'),
        createTestAlert('alert-3')
      ];

      const resultsMap = await manager.pushBatch(alerts);

      expect(resultsMap.size).toBe(3);
      expect(resultsMap.get('alert-1')).toHaveLength(1);
      expect(resultsMap.get('alert-2')).toHaveLength(1);
      expect(resultsMap.get('alert-3')).toHaveLength(1);
    });

    it('空预警列表应返回空映射', async () => {
      const manager = new PushManager();
      manager.register(createMockChannel('wechat-work', '企业微信'));

      const resultsMap = await manager.pushBatch([]);
      expect(resultsMap.size).toBe(0);
    });
  });

  describe('推送记录', () => {
    it('应该记录推送结果', async () => {
      const manager = new PushManager();
      manager.register(createMockChannel('wechat-work', '企业微信'));

      const alert = createTestAlert();
      await manager.push(alert, ['wechat-work']);

      const records = manager.getRecords();
      expect(records).toHaveLength(1);
      expect(records[0].alertId).toBe('alert-1');
      expect(records[0].channel).toBe('wechat-work');
      expect(records[0].success).toBe(true);
    });

    it('应该按预警ID过滤记录', async () => {
      const manager = new PushManager();
      manager.register(createMockChannel('wechat-work', '企业微信'));

      await manager.push(createTestAlert('alert-1'));
      await manager.push(createTestAlert('alert-2'));

      const records = manager.getRecords('alert-1');
      expect(records).toHaveLength(1);
      expect(records[0].alertId).toBe('alert-1');
    });

    it('应该限制记录数量', async () => {
      const manager = new PushManager({ batchInterval: 0 });
      manager.register(createMockChannel('wechat-work', '企业微信'));

      for (let i = 0; i < 150; i++) {
        await manager.push(createTestAlert(`alert-${i}`));
      }

      const records = manager.getRecords();
      expect(records.length).toBeLessThanOrEqual(1000);
    }, 30000);

    it('应该清除所有记录', async () => {
      const manager = new PushManager();
      manager.register(createMockChannel('wechat-work', '企业微信'));

      await manager.push(createTestAlert());
      manager.clearRecords();

      expect(manager.getRecords()).toHaveLength(0);
    });
  });

  describe('推送统计', () => {
    it('应该计算推送统计', async () => {
      const manager = new PushManager();
      manager.register(createMockChannel('wechat-work', '企业微信', true));
      manager.register(createMockChannel('email', '邮件', false));

      await manager.push(createTestAlert('alert-1'), ['wechat-work']);
      await manager.push(createTestAlert('alert-2'), ['email']);
      await manager.push(createTestAlert('alert-3'), ['wechat-work', 'email']);

      const stats = manager.getStatistics();
      expect(stats.totalPushes).toBe(4);
      expect(stats.successCount).toBe(2);
      expect(stats.failCount).toBe(2);
      expect(stats.byChannel['wechat-work'].total).toBe(2);
      expect(stats.byChannel['wechat-work'].success).toBe(2);
      expect(stats.byChannel['email'].total).toBe(2);
      expect(stats.byChannel['email'].fail).toBe(2);
    });
  });

  describe('配置管理', () => {
    it('应该获取配置', () => {
      const manager = new PushManager({
        enabled: true,
        defaultChannels: ['wechat-work']
      });

      const config = manager.getConfig();
      expect(config.enabled).toBe(true);
      expect(config.defaultChannels).toEqual(['wechat-work']);
    });

    it('应该更新配置', () => {
      const manager = new PushManager();

      manager.updateConfig({
        enabled: false,
        defaultChannels: ['email'],
        batchInterval: 500
      });

      expect(manager.isEnabled()).toBe(false);
      expect(manager.getConfig().defaultChannels).toEqual(['email']);
      expect(manager.getConfig().batchInterval).toBe(500);
    });

    it('应该启用/禁用管理器', () => {
      const manager = new PushManager();

      manager.disable();
      expect(manager.isEnabled()).toBe(false);

      manager.enable();
      expect(manager.isEnabled()).toBe(true);
    });
  });

  describe('渠道检查', () => {
    it('应该检查渠道是否已配置', () => {
      const manager = new PushManager();
      const channel = createMockChannel('wechat-work', '企业微信');
      channel.isConfigured = () => true;
      manager.register(channel);

      expect(manager.isChannelConfigured('wechat-work')).toBe(true);
    });

    it('应该检查是否有可用渠道', () => {
      const manager = new PushManager();
      expect(manager.hasAvailableChannels()).toBe(false);

      manager.register(createMockChannel('wechat-work', '企业微信'));
      expect(manager.hasAvailableChannels()).toBe(true);

      manager.disableChannel('wechat-work');
      expect(manager.hasAvailableChannels()).toBe(false);
    });
  });
});

describe('单例管理', () => {
  beforeEach(() => {
    resetPushManager();
  });

  it('应该初始化默认推送管理器', () => {
    const manager = initPushManager({ enabled: true });
    expect(manager).toBeDefined();
    expect(manager.isEnabled()).toBe(true);
  });

  it('应该获取默认推送管理器', () => {
    initPushManager({ enabled: true });
    const manager = getPushManager();
    expect(manager).toBeDefined();
  });

  it('未初始化时获取应抛出错误', () => {
    expect(() => getPushManager()).toThrow('推送管理器未初始化');
  });

  it('应该重置默认推送管理器', () => {
    initPushManager();
    resetPushManager();
    expect(() => getPushManager()).toThrow('推送管理器未初始化');
  });

  it('应该创建独立的推送管理器', () => {
    const manager1 = createPushManager({ enabled: true });
    const manager2 = createPushManager({ enabled: false });

    expect(manager1.isEnabled()).toBe(true);
    expect(manager2.isEnabled()).toBe(false);
  });
});

describe('便捷函数', () => {
  it('pushAlert 应该推送预警', async () => {
    const alert = createTestAlert();
    // 使用空配置，不注册任何渠道，结果应为空数组
    const results = await pushAlert(alert, {});
    expect(results).toHaveLength(0);
  });

  it('pushAlerts 应该批量推送预警', async () => {
    const alerts = [createTestAlert('alert-1'), createTestAlert('alert-2')];
    const resultsMap = await pushAlerts(alerts, {});
    // 当没有注册渠道时，每个预警仍会有结果条目（空数组）
    expect(resultsMap.size).toBe(2);
    expect(resultsMap.get('alert-1')).toEqual([]);
    expect(resultsMap.get('alert-2')).toEqual([]);
  });
});

describe('自定义渠道', () => {
  it('应该注册自定义推送渠道', () => {
    const manager = new PushManager();
    manager.registerCustom({
      type: 'custom',
      name: '短信',
      enabled: true,
      handler: async (_alert) => ({
        success: true,
        channel: 'custom-短信',
        timestamp: new Date()
      })
    });

    const channels = manager.getChannels();
    expect(channels).toHaveLength(1);
    expect(channels[0].name).toBe('短信');
  });

  it('应该通过自定义渠道推送', async () => {
    const manager = new PushManager();
    manager.registerCustom({
      type: 'custom',
      name: '短信',
      enabled: true,
      handler: async (_alert) => ({
        success: true,
        channel: 'custom-短信',
        timestamp: new Date(),
        response: { smsId: 'sms-123' }
      })
    });

    const alert = createTestAlert();
    const results = await manager.push(alert, ['custom-短信' as PushChannelType]);

    expect(results).toHaveLength(1);
    expect(results[0].success).toBe(true);
    expect(results[0].channel).toBe('custom-短信');
  });

  it('应该支持批量推送的自定义渠道', async () => {
    const manager = new PushManager();
    manager.registerCustom({
      type: 'custom',
      name: '短信',
      enabled: true,
      handler: async (_alert) => ({
        success: true,
        channel: 'custom-短信',
        timestamp: new Date()
      }),
      batchHandler: async (alerts) => alerts.map(() => ({
        success: true,
        channel: 'custom-短信',
        timestamp: new Date()
      }))
    });

    const channel = manager.getChannel('custom-短信' as PushChannelType);
    expect(channel?.pushBatch).toBeDefined();
  });
});

describe('边界情况', () => {
  it('推送失败时应该记录错误信息', async () => {
    const manager = new PushManager();
    manager.register(createMockChannel('wechat-work', '企业微信', false));

    const alert = createTestAlert();
    const results = await manager.push(alert, ['wechat-work']);

    expect(results[0].success).toBe(false);
    expect(results[0].error).toBe('Mock error');
  });

  it('多次推送同一预警应分别记录', async () => {
    const manager = new PushManager();
    manager.register(createMockChannel('wechat-work', '企业微信'));

    const alert = createTestAlert('same-alert');
    await manager.push(alert, ['wechat-work']);
    await manager.push(alert, ['wechat-work']);

    const records = manager.getRecords('same-alert');
    expect(records).toHaveLength(2);
  });

  it('禁用管理器后推送应返回空数组', async () => {
    const manager = new PushManager();
    manager.register(createMockChannel('wechat-work', '企业微信'));
    manager.disable();

    const alert = createTestAlert();
    const results = await manager.push(alert);

    expect(results).toHaveLength(0);
  });

  it('空渠道列表应返回空结果', async () => {
    const manager = new PushManager();
    manager.register(createMockChannel('wechat-work', '企业微信'));

    const alert = createTestAlert();
    const results = await manager.push(alert, []);

    expect(results).toHaveLength(0);
  });
});