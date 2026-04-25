/**
 * 检验危急值流转时间轴追踪器 - 核心类型定义
 */

/**
 * 危急值状态枚举
 */
export enum CriticalValueStatus {
  ISSUED = 'issued', // LIS 已发出
  RECEIVED = 'received', // 护士站已接收
  VIEWED = 'viewed', // 医生已查看
  CONFIRMED = 'confirmed', // 医生已确认
  HANDLED = 'handled', // 已处理
  CLOSED = 'closed', // 已关闭
}

/**
 * 预警级别枚举
 */
export enum AlertLevel {
  INFO = 'info',
  WARNING = 'warning',
  ERROR = 'error',
  CRITICAL = 'critical',
}

/**
 * 危急值记录接口
 * 表示从 LIS 或其他系统获取的单条危急值记录
 */
export interface CriticalValue {
  /** 危急值唯一标识 */
  id: string;
  /** 患者ID */
  patientId: string;
  /** 患者姓名 */
  patientName: string;
  /** 检验项目代码 */
  testCode: string;
  /** 检验项目名称 */
  testName: string;
  /** 检验结果值 */
  resultValue: number | string;
  /** 结果单位 */
  unit?: string;
  /** 参考范围下限 */
  referenceLow?: number;
  /** 参考范围上限 */
  referenceHigh?: number;
  /** 危急值类型（高/低） */
  criticalType: 'high' | 'low';
  /** 标本号 */
  specimenId: string;
  /** 科室代码 */
  departmentCode: string;
  /** 科室名称 */
  departmentName: string;
  /** 病区代码 */
  wardCode?: string;
  /** 病区名称 */
  wardName?: string;
  /** 床号 */
  bedNo?: string;
  /** LIS 发出时间 */
  issuedAt: Date;
  /** 护士站接收时间 */
  receivedAt?: Date;
  /** 接收人工号 */
  receivedBy?: string;
  /** 接收人姓名 */
  receivedByName?: string;
  /** 医生查看时间 */
  viewedAt?: Date;
  /** 查看医生工号 */
  viewedBy?: string;
  /** 查看医生姓名 */
  viewedByName?: string;
  /** 医生确认时间 */
  confirmedAt?: Date;
  /** 确认医生工号 */
  confirmedBy?: string;
  /** 确认医生姓名 */
  confirmedByName?: string;
  /** 处理时间 */
  handledAt?: Date;
  /** 处理人工号 */
  handledBy?: string;
  /** 处理人姓名 */
  handledByName?: string;
  /** 关闭时间 */
  closedAt?: Date;
  /** 当前状态 */
  status: CriticalValueStatus;
  /** 备注信息 */
  remark?: string;
  /** 原始数据（用于追溯） */
  raw?: Record<string, unknown>;
}

/**
 * 时间轴节点类型枚举
 */
export enum TimelineNodeType {
  ISSUE = 'issue', // LIS 发出
  RECEIVE = 'receive', // 护士站接收
  VIEW = 'view', // 医生查看
  CONFIRM = 'confirm', // 医生确认
  HANDLE = 'handle', // 处理
  CLOSE = 'close', // 关闭
}

/**
 * 时间轴节点接口
 * 表示危急值流转过程中的一个时间点
 */
export interface TimelineNode {
  /** 节点唯一标识 */
  id: string;
  /** 关联的危急值ID */
  criticalValueId: string;
  /** 节点类型 */
  type: TimelineNodeType;
  /** 节点名称（显示用） */
  name: string;
  /** 时间戳 */
  timestamp: Date;
  /** 操作人工号 */
  operatorId?: string;
  /** 操作人姓名 */
  operatorName?: string;
  /** 科室 */
  department?: string;
  /** 病区 */
  ward?: string;
  /** 耗时（毫秒，与上一节点的时间差） */
  duration?: number;
  /** 是否超时 */
  isTimeout?: boolean;
  /** 超时规则ID（如果超时） */
  timeoutRuleId?: string;
  /** 附加信息 */
  extra?: Record<string, unknown>;
}

/**
 * 时间轴接口
 * 表示单个危急值的完整流转时间轴
 */
export interface Timeline {
  /** 时间轴唯一标识 */
  id: string;
  /** 关联的危急值ID */
  criticalValueId: string;
  /** 患者ID */
  patientId: string;
  /** 患者姓名 */
  patientName: string;
  /** 检验项目名称 */
  testName: string;
  /** 科室 */
  department: string;
  /** 病区 */
  ward?: string;
  /** 床号 */
  bedNo?: string;
  /** 时间轴节点列表 */
  nodes: TimelineNode[];
  /** 总流转时间（毫秒） */
  totalDuration: number;
  /** 是否存在超时 */
  hasTimeout: boolean;
  /** 超时节点列表 */
  timeoutNodes: TimelineNode[];
  /** 创建时间 */
  createdAt: Date;
  /** 更新时间 */
  updatedAt: Date;
}

/**
 * 超时规则接口
 * 定义超时检测规则
 */
export interface TimeoutRule {
  /** 规则唯一标识 */
  id: string;
  /** 规则名称 */
  name: string;
  /** 规则描述 */
  description?: string;
  /** 起始节点类型 */
  fromNodeType: TimelineNodeType;
  /** 结束节点类型 */
  toNodeType: TimelineNodeType;
  /** 超时阈值（毫秒） */
  threshold: number;
  /** 预警级别 */
  alertLevel: AlertLevel;
  /** 是否启用 */
  enabled: boolean;
  /** 优先级（数值越小优先级越高） */
  priority: number;
  /** 适用科室（为空表示全部科室） */
  departments?: string[];
  /** 适用病区（为空表示全部病区） */
  wards?: string[];
  /** 创建时间 */
  createdAt: Date;
  /** 更新时间 */
  updatedAt: Date;
}

/**
 * 预警信息接口
 */
export interface Alert {
  /** 预警唯一标识 */
  id: string;
  /** 关联的危急值ID */
  criticalValueId: string;
  /** 关联的时间轴ID */
  timelineId: string;
  /** 关联的规则ID */
  ruleId: string;
  /** 规则名称 */
  ruleName: string;
  /** 预警级别 */
  level: AlertLevel;
  /** 预警标题 */
  title: string;
  /** 预警内容 */
  content: string;
  /** 超时时长（毫秒） */
  timeoutDuration: number;
  /** 预期时长（毫秒） */
  expectedDuration: number;
  /** 起始节点 */
  fromNode: TimelineNode;
  /** 结束节点（可能为空，表示尚未完成） */
  toNode?: TimelineNode;
  /** 预警时间 */
  createdAt: Date;
  /** 是否已处理 */
  handled: boolean;
  /** 处理时间 */
  handledAt?: Date;
  /** 处理人 */
  handledBy?: string;
  /** 处理备注 */
  handleRemark?: string;
}

/**
 * 解析结果接口
 */
export interface ParseResult<T = CriticalValue> {
  /** 是否成功 */
  success: boolean;
  /** 解析的数据 */
  data: T[];
  /** 错误信息列表 */
  errors: ParseError[];
  /** 警告信息列表 */
  warnings: string[];
  /** 解析统计 */
  stats: {
    /** 总记录数 */
    total: number;
    /** 成功解析数 */
    successCount: number;
    /** 失败数 */
    failCount: number;
    /** 解析耗时（毫秒） */
    duration: number;
  };
}

/**
 * 解析错误接口
 */
export interface ParseError {
  /** 行号（如果适用） */
  line?: number;
  /** 字段名 */
  field?: string;
  /** 错误信息 */
  message: string;
  /** 原始值 */
  rawValue?: unknown;
}

/**
 * 配置接口
 */
export interface Config {
  /** 应用名称 */
  appName: string;
  /** 版本 */
  version: string;
  /** 解析器配置 */
  parser: ParserConfig;
  /** 规则配置 */
  rules: RulesConfig;
  /** 推送配置 */
  push: PushConfig;
  /** 可视化配置 */
  visualizer: VisualizerConfig;
  /** 日志配置 */
  logging: LoggingConfig;
}

/**
 * 解析器配置接口
 */
export interface ParserConfig {
  /** 默认解析器类型 */
  defaultType: 'csv' | 'json' | 'db';
  /** CSV 解析配置 */
  csv?: CsvParserConfig;
  /** JSON 解析配置 */
  json?: JsonParserConfig;
  /** 数据库解析配置 */
  db?: DbParserConfig;
}

/**
 * CSV 解析配置
 */
export interface CsvParserConfig {
  /** 字段分隔符 */
  delimiter: string;
  /** 是否有表头 */
  hasHeader: boolean;
  /** 编码 */
  encoding: string;
  /** 字段映射 */
  fieldMapping: Record<string, string>;
  /** 日期格式 */
  dateFormat: string;
}

/**
 * JSON 解析配置
 */
export interface JsonParserConfig {
  /** 数据路径（JSONPath） */
  dataPath: string;
  /** 字段映射 */
  fieldMapping: Record<string, string>;
  /** 日期格式 */
  dateFormat: string;
}

/**
 * 数据库解析配置
 */
export interface DbParserConfig {
  /** 数据库类型 */
  type: 'sqlite' | 'mysql' | 'postgresql';
  /** 连接配置 */
  connection: {
    host?: string;
    port?: number;
    database: string;
    username?: string;
    password?: string;
    /** SQLite 文件路径 */
    filename?: string;
  };
  /** 查询 SQL */
  query: string;
  /** 字段映射 */
  fieldMapping: Record<string, string>;
}

/**
 * 规则配置接口
 */
export interface RulesConfig {
  /** 规则文件路径 */
  rulesFile?: string;
  /** 默认超时规则 */
  defaultRules: TimeoutRule[];
}

/**
 * 推送配置接口
 */
export interface PushConfig {
  /** 是否启用推送 */
  enabled: boolean;
  /** 企业微信配置 */
  wechatWork?: WechatWorkConfig;
  /** 邮件配置 */
  email?: EmailConfig;
}

/**
 * 企业微信配置
 */
export interface WechatWorkConfig {
  /** 是否启用 */
  enabled: boolean;
  /** Webhook URL */
  webhookUrl: string;
  /** 消息模板 */
  messageTemplate?: string;
}

/**
 * 邮件配置
 */
export interface EmailConfig {
  /** 是否启用 */
  enabled: boolean;
  /** SMTP 主机 */
  host: string;
  /** SMTP 端口 */
  port: number;
  /** 是否使用 SSL */
  secure: boolean;
  /** 用户名 */
  username: string;
  /** 密码 */
  password: string;
  /** 发件人 */
  from: string;
  /** 收件人列表 */
  to: string[];
}

/**
 * 可视化配置
 */
export interface VisualizerConfig {
  /** 输出目录 */
  outputDir: string;
  /** 模板目录 */
  templateDir: string;
  /** 是否生成图表 */
  enableCharts: boolean;
}

/**
 * 日志配置
 */
export interface LoggingConfig {
  /** 日志级别 */
  level: 'debug' | 'info' | 'warn' | 'error';
  /** 日志文件路径 */
  file?: string;
  /** 是否输出到控制台 */
  console: boolean;
  /** 日志格式 */
  format: 'text' | 'json';
}

/**
 * 统计结果接口
 */
export interface Statistics {
  /** 统计时间范围 */
  timeRange: {
    start: Date;
    end: Date;
  };
  /** 总危急值数 */
  totalCriticalValues: number;
  /** 各状态数量 */
  statusCounts: Record<CriticalValueStatus, number>;
  /** 平均流转时间（毫秒） */
  avgDuration: number;
  /** 各环节平均耗时 */
  avgDurationsByNode: Record<string, number>;
  /** 超时数量 */
  timeoutCount: number;
  /** 超时率 */
  timeoutRate: number;
  /** 各科室统计 */
  departmentStats: DepartmentStatistics[];
}

/**
 * 科室统计接口
 */
export interface DepartmentStatistics {
  /** 科室代码 */
  departmentCode: string;
  /** 科室名称 */
  departmentName: string;
  /** 危急值数量 */
  count: number;
  /** 平均流转时间 */
  avgDuration: number;
  /** 超时数量 */
  timeoutCount: number;
  /** 超时率 */
  timeoutRate: number;
}

/**
 * 推送结果接口
 */
export interface PushResult {
  /** 是否成功 */
  success: boolean;
  /** 推送渠道 */
  channel: string;
  /** 推送时间 */
  timestamp: Date;
  /** 错误信息 */
  error?: string;
  /** 响应数据 */
  response?: unknown;
}

/**
 * 导出选项接口
 */
export interface ExportOptions {
  /** 导出格式 */
  format: 'json' | 'csv' | 'xlsx' | 'html';
  /** 输出路径 */
  outputPath: string;
  /** 是否包含原始数据 */
  includeRaw?: boolean;
  /** 是否包含统计信息 */
  includeStats?: boolean;
  /** 时间范围过滤 */
  timeRange?: {
    start: Date;
    end: Date;
  };
}

/**
 * 监控选项接口
 */
export interface MonitorOptions {
  /** 监控目录 */
  watchDir: string;
  /** 监控间隔（毫秒） */
  interval: number;
  /** 是否启用推送 */
  enablePush: boolean;
  /** 推送渠道 */
  pushChannels: string[];
}
