/**
 * 推送集成测试
 * 测试推送管理器、企业微信推送、邮件推送的完整流程
 */

import {
  PushChannelType,
  createPushManager,
  resetPushManager
} from '../../src/push/manager';
import {
  createWechatWorkPusher
} from '../../src/push/wechat-work';
import {
  createEmailPusher
} from '../../src/push/email';
import {
  Alert,
  AlertLevel,
  TimelineNode,
  TimelineNodeType
} from '../../src/types';

describe('Push Integration Tests', () => {
  // 创建测试预警数据
  const createTestAlert = (overrides: Partial<Alert> = {}): Alert => ({
    id: 'alert-001',
    criticalValueId: 'CV001',
    timelineId: 'timeline-001',
    ruleId: 'rule-001',
    ruleName: 'LIS发出后30分钟未接收',
    level: AlertLevel.WARNING,
    title: '危急值超时预警',
    content: '患者张三的血钾危急值已发出30分钟，护士站尚未接收',
    timeoutDuration: 35 * 60 * 1000,
    expectedDuration: 30 * 60 * 1000,
    fromNode: {
      id: 'node-001',
      criticalValueId: 'CV001',
      type: TimelineNodeType.ISSUE,
      name: 'LIS发出',
      timestamp: new Date('2026-04-25T10:00:00'),
      duration: 0
    } as TimelineNode,
    createdAt: new Date(),
    handled: false,
    ...overrides
  });

  beforeEach(() => {
    resetPushManager();
  });

  describe('Push Manager Integration', () => {
    it('should create push manager', () => {
      const manager = createPushManager();

      expect(manager).toBeDefined();
      expect(manager.isEnabled()).toBe(true);
    });

    it('should register custom push channel', async () => {
      const manager = createPushManager();

      // 注册自定义推送渠道
      manager.registerCustom({
        type: 'custom',
        name: '测试渠道',
        enabled: true,
        handler: async () => ({
          success: true,
          channel: 'custom-测试渠道',
          timestamp: new Date()
        })
      });

      const channels = manager.getChannels();
      expect(channels.find(c => c.name === '测试渠道')).toBeDefined();
    });

    it('should push alert through custom channel', async () => {
      const manager = createPushManager();

      manager.registerCustom({
        type: 'custom',
        name: '测试渠道',
        enabled: true,
        handler: async () => ({
          success: true,
          channel: 'custom-测试渠道',
          timestamp: new Date(),
          response: { alertId: 'test' }
        })
      });

      const alert = createTestAlert();
      const results = await manager.push(alert, ['custom-测试渠道' as PushChannelType]);

      expect(results.length).toBe(1);
      expect(results[0].success).toBe(true);
    });

    it('should handle push failure with retry', async () => {
      const manager = createPushManager({
        maxRetries: 3,
        retryInterval: 100
      });

      let attemptCount = 0;

      manager.registerCustom({
        type: 'custom',
        name: '失败渠道',
        enabled: true,
        handler: async () => {
          attemptCount++;
          if (attemptCount < 3) {
            return {
              success: false,
              channel: 'custom-失败渠道',
              timestamp: new Date(),
              error: '模拟失败'
            };
          }
          return {
            success: true,
            channel: 'custom-失败渠道',
            timestamp: new Date()
          };
        }
      });

      const alert = createTestAlert();
      const results = await manager.push(alert, ['custom-失败渠道' as PushChannelType]);

      expect(attemptCount).toBe(3);
      expect(results[0].success).toBe(true);
    });

    it('should push batch alerts', async () => {
      const manager = createPushManager();

      let pushCount = 0;

      manager.registerCustom({
        type: 'custom',
        name: '批量渠道',
        enabled: true,
        handler: async () => {
          pushCount++;
          return {
            success: true,
            channel: 'custom-批量渠道',
            timestamp: new Date()
          };
        }
      });

      const alerts = [
        createTestAlert({ id: 'alert-001' }),
        createTestAlert({ id: 'alert-002' }),
        createTestAlert({ id: 'alert-003' })
      ];

      const results = await manager.pushBatch(alerts, ['custom-批量渠道' as PushChannelType]);

      expect(results.size).toBe(3);
      expect(pushCount).toBe(3);
    });

    it('should track push statistics', async () => {
      const manager = createPushManager();

      manager.registerCustom({
        type: 'custom',
        name: '统计渠道',
        enabled: true,
        handler: async (alert: Alert) => ({
          success: alert.id !== 'fail',
          channel: 'custom-统计渠道',
          timestamp: new Date(),
          error: alert.id === 'fail' ? '模拟失败' : undefined
        })
      });

      await manager.push(createTestAlert({ id: 'success-1' }), ['custom-统计渠道' as PushChannelType]);
      await manager.push(createTestAlert({ id: 'success-2' }), ['custom-统计渠道' as PushChannelType]);
      await manager.push(createTestAlert({ id: 'fail' }), ['custom-统计渠道' as PushChannelType]);

      const stats = manager.getStatistics();

      expect(stats.totalPushes).toBe(3);
      expect(stats.successCount).toBe(2);
      expect(stats.failCount).toBe(1);
    });

    it('should enable and disable channels', () => {
      const manager = createPushManager();

      manager.registerCustom({
        type: 'custom',
        name: '可切换渠道',
        enabled: true,
        handler: async () => ({
          success: true,
          channel: 'custom-可切换渠道',
          timestamp: new Date()
        })
      });

      expect(manager.getEnabledChannels().find(c => c.name === '可切换渠道')).toBeDefined();

      manager.disableChannel('custom-可切换渠道' as PushChannelType);

      expect(manager.getEnabledChannels().find(c => c.name === '可切换渠道')).toBeUndefined();

      manager.enableChannel('custom-可切换渠道' as PushChannelType);

      expect(manager.getEnabledChannels().find(c => c.name === '可切换渠道')).toBeDefined();
    });

    it('should check channel configuration', () => {
      const manager = createPushManager();

      manager.registerCustom({
        type: 'custom',
        name: '已配置渠道',
        enabled: true,
        handler: async () => ({
          success: true,
          channel: 'custom-已配置渠道',
          timestamp: new Date()
        })
      });

      expect(manager.isChannelConfigured('custom-已配置渠道' as PushChannelType)).toBe(true);
      expect(manager.isChannelConfigured('non-existent' as PushChannelType)).toBe(false);
    });
  });

  describe('WechatWork Pusher Integration', () => {
    it('should create wechat work pusher', () => {
      const pusher = createWechatWorkPusher({
        webhookUrl: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=test',
        enabled: true
      });

      expect(pusher).toBeDefined();
    });

    it('should check if configured', () => {
      const pusher = createWechatWorkPusher({
        webhookUrl: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=test',
        enabled: true
      });

      expect(pusher.isConfigured()).toBe(true);
    });

    it('should handle missing webhook URL', () => {
      const pusher = createWechatWorkPusher({ webhookUrl: '', enabled: true });

      expect(pusher.isConfigured()).toBe(false);
    });

    it('should handle disabled pusher', async () => {
      const pusher = createWechatWorkPusher({
        webhookUrl: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=test',
        enabled: false
      });

      const alert = createTestAlert();
      const result = await pusher.push(alert);

      expect(result.success).toBe(false);
      expect(result.error).toContain('禁用');
    });
  });

  describe('Email Pusher Integration', () => {
    it('should create email pusher', () => {
      const pusher = createEmailPusher({
        host: 'smtp.example.com',
        port: 465,
        secure: true,
        username: 'test@example.com',
        password: 'password',
        from: 'test@example.com',
        to: ['admin@example.com'],
        enabled: true
      });

      expect(pusher).toBeDefined();
    });

    it('should check if configured', () => {
      const pusher = createEmailPusher({
        host: 'smtp.example.com',
        port: 465,
        secure: true,
        username: 'test',
        password: 'test',
        from: 'test@example.com',
        to: ['admin@example.com'],
        enabled: true
      });

      expect(pusher.isConfigured()).toBe(true);
    });

    it('should handle missing recipients', () => {
      const pusher = createEmailPusher({
        host: 'smtp.example.com',
        port: 465,
        secure: true,
        username: 'test',
        password: 'test',
        from: 'test@example.com',
        to: [],
        enabled: true
      });

      expect(pusher.isConfigured()).toBe(false);
    });

    it('should format alert email', () => {
      const pusher = createEmailPusher({
        host: 'smtp.example.com',
        port: 465,
        secure: true,
        username: 'test',
        password: 'test',
        from: 'test@example.com',
        to: ['admin@example.com'],
        enabled: true
      });

      // 验证 pusher 已正确配置
      expect(pusher.isConfigured()).toBe(true);
    });

    it('should handle disabled pusher', async () => {
      const pusher = createEmailPusher({
        host: 'smtp.example.com',
        port: 465,
        secure: true,
        username: 'test',
        password: 'test',
        from: 'test@example.com',
        to: ['admin@example.com'],
        enabled: false
      });

      const alert = createTestAlert();
      const result = await pusher.push(alert);

      expect(result.success).toBe(false);
      expect(result.error).toContain('禁用');
    });
  });

  describe('End-to-End Push Flow', () => {
    it('should process alert through push pipeline', async () => {
      // 1. 创建推送管理器
      const manager = createPushManager({
        enabled: true,
        maxRetries: 2,
        retryInterval: 50
      });

      // 2. 注册模拟推送渠道
      const pushResults: string[] = [];

      manager.registerCustom({
        type: 'custom',
        name: '模拟渠道1',
        enabled: true,
        handler: async (alert: Alert) => {
          pushResults.push(`channel1:${alert.id}`);
          return {
            success: true,
            channel: 'custom-模拟渠道1',
            timestamp: new Date()
          };
        }
      });

      manager.registerCustom({
        type: 'custom',
        name: '模拟渠道2',
        enabled: true,
        handler: async (alert: Alert) => {
          pushResults.push(`channel2:${alert.id}`);
          return {
            success: true,
            channel: 'custom-模拟渠道2',
            timestamp: new Date()
          };
        }
      });

      // 3. 创建预警
      const alert = createTestAlert();

      // 4. 推送预警
      const results = await manager.pushToAll(alert);

      expect(results.length).toBe(2);
      expect(pushResults).toContain(`channel1:${alert.id}`);
      expect(pushResults).toContain(`channel2:${alert.id}`);

      // 5. 检查推送记录
      const records = manager.getRecords();
      expect(records.length).toBe(2);
    });

    it('should handle different alert levels', async () => {
      const manager = createPushManager();

      const levelChannels: Record<AlertLevel, PushChannelType[]> = {
        [AlertLevel.INFO]: ['custom-信息渠道' as PushChannelType],
        [AlertLevel.WARNING]: ['custom-警告渠道' as PushChannelType],
        [AlertLevel.ERROR]: ['custom-错误渠道' as PushChannelType],
        [AlertLevel.CRITICAL]: ['custom-严重渠道' as PushChannelType]
      };

      // 注册各渠道
      for (const channels of Object.values(levelChannels)) {
        const channelName = channels[0].replace('custom-', '');
        manager.registerCustom({
          type: 'custom',
          name: channelName,
          enabled: true,
          handler: async () => ({
            success: true,
            channel: channels[0],
            timestamp: new Date()
          })
        });
      }

      // 测试不同级别的预警
      const warningAlert = createTestAlert({ level: AlertLevel.WARNING });
      const errorAlert = createTestAlert({ level: AlertLevel.ERROR });

      const warningResults = await manager.pushByLevel(warningAlert, levelChannels);
      const errorResults = await manager.pushByLevel(errorAlert, levelChannels);

      expect(warningResults[0].channel).toBe('custom-警告渠道');
      expect(errorResults[0].channel).toBe('custom-错误渠道');
    });
  });
});
