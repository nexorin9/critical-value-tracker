/**
 * 推送模块入口
 * 导出所有推送相关的类和函数
 */

export {
  WechatWorkPusher,
  WechatWorkPusherConfig,
  createWechatWorkPusher,
  getWechatWorkPusher,
  initWechatWorkPusher,
  resetWechatWorkPusher,
  pushAlert as pushWechatWorkAlert,
  pushAlerts as pushWechatWorkAlerts,
} from './wechat-work';

export {
  EmailPusher,
  EmailPusherConfig,
  createEmailPusher,
  getEmailPusher,
  initEmailPusher,
  resetEmailPusher,
  pushAlert as pushEmailAlert,
  pushAlerts as pushEmailAlerts,
} from './email';

export {
  PushManager,
  PushChannel,
  PushChannelType,
  PushManagerConfig,
  PushRecord,
  PushStatistics,
  CustomPushChannelConfig,
  createPushManager,
  getPushManager,
  initPushManager,
  resetPushManager,
  pushAlert,
  pushAlerts,
} from './manager';
