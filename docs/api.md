# API 文档

本文档详细介绍检验危急值流转时间轴追踪器的 API 接口。

## 目录

- [类型定义](#类型定义)
- [解析器 API](#解析器-api)
- [时间轴 API](#时间轴-api)
- [规则引擎 API](#规则引擎-api)
- [推送 API](#推送-api)
- [配置 API](#配置-api)

---

## 类型定义

### CriticalValueStatus

危急值状态枚举。

```typescript
enum CriticalValueStatus {
  ISSUED = 'issued',       // LIS 已发出
  RECEIVED = 'received',   // 护士站已接收
  VIEWED = 'viewed',       // 医生已查看
  CONFIRMED = 'confirmed', // 医生已确认
  HANDLED = 'handled',     // 已处理
  CLOSED = 'closed'        // 已关闭
}
```

### AlertLevel

预警级别枚举。

```typescript
enum AlertLevel {
  INFO = 'info',
  WARNING = 'warning',
  ERROR = 'error',
  CRITICAL = 'critical'
}
```

### CriticalValue

危急值记录接口，表示从 LIS 或其他系统获取的单条危急值记录。

```typescript
interface CriticalValue {
  id: string;                    // 危急值唯一标识
  patientId: string;             // 患者ID
  patientName: string;           // 患者姓名
  testCode: string;              // 检验项目代码
  testName: string;              // 检验项目名称
  resultValue: number | string;  // 检验结果值
  unit?: string;                 // 结果单位
  referenceLow?: number;         // 参考范围下限
  referenceHigh?: number;        // 参考范围上限
  criticalType: 'high' | 'low';  // 危急值类型
  specimenId: string;            // 标本号
  departmentCode: string;        // 科室代码
  departmentName: string;        // 科室名称
  wardCode?: string;             // 病区代码
  wardName?: string;             // 病区名称
  bedNo?: string;                // 床号
  issuedAt: Date;                // LIS 发出时间
  receivedAt?: Date;             // 护士站接收时间
  receivedBy?: string;           // 接收人工号
  receivedByName?: string;       // 接收人姓名
  viewedAt?: Date;               // 医生查看时间
  viewedBy?: string;             // 查看医生工号
  viewedByName?: string;         // 查看医生姓名
  confirmedAt?: Date;            // 医生确认时间
  confirmedBy?: string;          // 确认医生工号
  confirmedByName?: string;      // 确认医生姓名
  handledAt?: Date;              // 处理时间
  handledBy?: string;            // 处理人工号
  handledByName?: string;        // 处理人姓名
  closedAt?: Date;               // 关闭时间
  status: CriticalValueStatus;   // 当前状态
  remark?: string;               // 备注信息
  raw?: Record<string, unknown>; // 原始数据
}
```

### Timeline

时间轴接口，表示单个危急值的完整流转时间轴。

```typescript
interface Timeline {
  id: string;                  // 时间轴唯一标识
  criticalValueId: string;     // 关联的危急值ID
  patientId: string;           // 患者ID
  patientName: string;         // 患者姓名
  testName: string;            // 检验项目名称
  department: string;          // 科室
  ward?: string;               // 病区
  bedNo?: string;              // 床号
  nodes: TimelineNode[];       // 时间轴节点列表
  totalDuration: number;       // 总流转时间（毫秒）
  hasTimeout: boolean;         // 是否存在超时
  timeoutNodes: TimelineNode[];// 超时节点列表
  createdAt: Date;             // 创建时间
  updatedAt: Date;             // 更新时间
}
```

### TimelineNode

时间轴节点接口，表示危急值流转过程中的一个时间点。

```typescript
interface TimelineNode {
  id: string;                  // 节点唯一标识
  criticalValueId: string;     // 关联的危急值ID
  type: TimelineNodeType;      // 节点类型
  name: string;                // 节点名称
  timestamp: Date;             // 时间戳
  operatorId?: string;         // 操作人工号
  operatorName?: string;       // 操作人姓名
  department?: string;         // 科室
  ward?: string;               // 病区
  duration?: number;           // 耗时（毫秒）
  isTimeout?: boolean;         // 是否超时
  timeoutRuleId?: string;      // 超时规则ID
  extra?: Record<string, unknown>; // 附加信息
}
```

### Alert

预警信息接口。

```typescript
interface Alert {
  id: string;                  // 预警唯一标识
  criticalValueId: string;     // 关联的危急值ID
  timelineId: string;          // 关联的时间轴ID
  ruleId: string;              // 关联的规则ID
  ruleName: string;            // 规则名称
  level: AlertLevel;           // 预警级别
  title: string;               // 预警标题
  content: string;             // 预警内容
  timeoutDuration: number;     // 超时时长（毫秒）
  expectedDuration: number;    // 预期时长（毫秒）
  fromNode: TimelineNode;      // 起始节点
  toNode?: TimelineNode;       // 结束节点
  createdAt: Date;             // 预警时间
  handled: boolean;            // 是否已处理
  handledAt?: Date;            // 处理时间
  handledBy?: string;          // 处理人
  handleRemark?: string;       // 处理备注
}
```

---

## 解析器 API

解析器模块提供多种格式的危急值日志解析能力。

### ParserFactory

解析器工厂类，根据配置自动选择合适的解析器。

#### 创建实例

```typescript
import { ParserFactory, getParserFactory } from 'critical-value-tracker';

// 方式一：使用单例
const factory = getParserFactory();

// 方式二：创建新实例
const factory = new ParserFactory();
```

#### 主要方法

##### register(type, constructor, defaultConfig)

注册自定义解析器。

```typescript
factory.register('custom', CustomParser, { option1: 'value1' });
```

##### createParser(type, config?)

创建指定类型的解析器实例。

```typescript
const csvParser = factory.createParser<CsvParser>('csv', {
  delimiter: ',',
  encoding: 'utf-8'
});
```

##### createCsvParser(config?)

创建 CSV 解析器。

```typescript
const parser = factory.createCsvParser({
  delimiter: ',',
  hasHeader: true,
  encoding: 'utf-8',
  dateFormat: 'YYYY-MM-DD HH:mm:ss',
  fieldMapping: {
    '危急值ID': 'id',
    '患者ID': 'patientId',
    '患者姓名': 'patientName'
  }
});
```

##### createJsonParser(config?)

创建 JSON 解析器。

```typescript
const parser = factory.createJsonParser({
  dataPath: '$.data',
  dateFormat: 'YYYY-MM-DD HH:mm:ss',
  fieldMapping: {
    'cv_id': 'id',
    'patient_id': 'patientId'
  }
});
```

##### createDbParser(config?)

创建数据库解析器。

```typescript
const parser = factory.createDbParser({
  type: 'mysql',
  connection: {
    host: 'localhost',
    port: 3306,
    database: 'his_db',
    username: 'root',
    password: 'password'
  },
  query: 'SELECT * FROM critical_values WHERE status = ?',
  fieldMapping: {
    'cv_id': 'id',
    'patient_id': 'patientId'
  }
});
```

##### parseFile(filePath, config?)

自动检测文件类型并解析。

```typescript
const result = factory.parseFile('/path/to/lis.csv');
console.log(result.data);      // 解析后的危急值记录
console.log(result.errors);    // 错误信息
console.log(result.warnings);  // 警告信息
console.log(result.stats);     // 统计信息
```

### CsvParser

CSV 格式解析器。

```typescript
import { CsvParser, parseCsvFile, parseCsvString } from 'critical-value-tracker';

// 便捷函数
const result = parseCsvFile('/path/to/file.csv', {
  delimiter: ',',
  hasHeader: true,
  encoding: 'utf-8',
  fieldMapping: { /* ... */ }
});

// 或使用类
const parser = new CsvParser(config);
const result = parser.parseFile('/path/to/file.csv');
```

### JsonParser

JSON 格式解析器。

```typescript
import { JsonParser, parseJsonFile, parseJsonString } from 'critical-value-tracker';

const result = parseJsonFile('/path/to/file.json', {
  dataPath: '$.records',
  fieldMapping: { /* ... */ }
});
```

### DbParser

数据库解析器，支持 SQLite、MySQL、PostgreSQL。

```typescript
import { DbParser, parseFromDb } from 'critical-value-tracker';

const result = await parseFromDb({
  type: 'postgresql',
  connection: {
    host: 'localhost',
    port: 5432,
    database: 'his_db',
    username: 'postgres',
    password: 'password'
  },
  query: 'SELECT * FROM critical_values WHERE created_at > $1',
  fieldMapping: { /* ... */ }
}, ['2024-01-01']);
```

### ParseResult

解析结果接口。

```typescript
interface ParseResult<T = CriticalValue> {
  success: boolean;      // 是否成功
  data: T[];             // 解析的数据
  errors: ParseError[];  // 错误信息列表
  warnings: string[];    // 警告信息列表
  stats: {
    total: number;       // 总记录数
    successCount: number;// 成功解析数
    failCount: number;   // 失败数
    duration: number;    // 解析耗时（毫秒）
  };
}
```

---

## 时间轴 API

时间轴模块提供时间轴构建、分析和导出功能。

### TimelineBuilder

时间轴构建器，从危急值记录构建流转时间轴。

#### 创建实例

```typescript
import { TimelineBuilder, buildTimeline, buildTimelines } from 'critical-value-tracker';

// 方式一：使用便捷函数
const timeline = buildTimeline(criticalValue);
const timelines = buildTimelines(criticalValues);

// 方式二：使用类
const builder = new TimelineBuilder({
  calculateTimeout: true,
  timeoutRules: [/* 自定义规则 */]
});
```

#### 主要方法

##### buildFromCriticalValue(criticalValue)

从单个危急值记录构建时间轴。

```typescript
const timeline = builder.buildFromCriticalValue(criticalValue);
```

##### buildFromCriticalValues(criticalValues)

从多个危急值记录构建时间轴列表。

```typescript
const timelines = builder.buildFromCriticalValues(criticalValues);
```

#### 静态方法

##### TimelineBuilder.getDurationBetween(nodes, fromType, toType)

获取两个节点之间的时间差。

```typescript
const duration = TimelineBuilder.getDurationBetween(
  timeline.nodes,
  TimelineNodeType.ISSUE,
  TimelineNodeType.RECEIVE
);
```

##### TimelineBuilder.getNodeByType(nodes, type)

获取指定类型的节点。

```typescript
const issueNode = TimelineBuilder.getNodeByType(
  timeline.nodes,
  TimelineNodeType.ISSUE
);
```

### TimelineAnalyzer

时间轴分析器，提供统计分析功能。

```typescript
import { TimelineAnalyzer, analyzeTimelines } from 'critical-value-tracker';

const analyzer = new TimelineAnalyzer();

// 计算平均流转时间
const avgDuration = analyzer.calculateAvgDuration(timelines);

// 计算各环节耗时统计
const nodeStats = analyzer.calculateNodeDurationStats(timelines);

// 识别瓶颈
const bottlenecks = analyzer.identifyBottlenecks(timelines, {
  threshold: 0.3  // 占总时间 30% 以上视为瓶颈
});

// 分析趋势
const trends = analyzer.analyzeTrends(timelines, {
  granularity: 'day'  // hour/day/week/month
});

// 科室统计
const deptStats = analyzer.calculateDepartmentStats(timelines);
```

### TimelineExporter

时间轴导出器，支持 JSON、CSV、Excel 格式。

```typescript
import { TimelineExporter, exportTimelines } from 'critical-value-tracker';

const exporter = new TimelineExporter({
  outputDir: './output',
  prettyJson: true,
  csvDelimiter: ','
});

// 导出为 JSON
await exporter.exportToJson(timelines, 'timelines.json');

// 导出为 CSV
await exporter.exportToCsv(timelines, 'timelines.csv');

// 导出为 Excel
await exporter.exportToExcel(timelines, 'timelines.xlsx');

// 导出统计报告
await exporter.exportStatistics(timelines, 'statistics.json', 'json');
```

---

## 规则引擎 API

规则引擎模块提供超时检测和预警生成功能。

### RuleEngine

规则引擎类，管理规则的注册、执行和结果处理。

#### 创建实例

```typescript
import { RuleEngine, getRuleEngine, createRuleEngine } from 'critical-value-tracker';

// 方式一：使用单例
const engine = getRuleEngine();

// 方式二：创建新实例
const engine = createRuleEngine({
  enableDefaultRules: true,
  customRules: [/* ... */]
});
```

#### 主要方法

##### register(rule)

注册规则。

```typescript
engine.register({
  id: 'rule-001',
  name: '自定义规则',
  type: RuleType.TIMEOUT,
  enabled: true,
  priority: 1,
  execute: (context) => {
    // 规则逻辑
    return {
      ruleId: 'rule-001',
      ruleName: '自定义规则',
      triggered: true,
      alertLevel: AlertLevel.WARNING,
      reason: '触发原因'
    };
  }
});
```

##### execute(context)

执行所有启用的规则。

```typescript
const results = engine.execute({
  timeline,
  nodes: timeline.nodes
});
```

##### executeAndFilter(context)

执行规则并返回触发的结果。

```typescript
const triggeredResults = engine.executeAndFilter({
  timeline,
  nodes: timeline.nodes
});
```

##### enableRule(ruleId) / disableRule(ruleId)

启用/禁用规则。

```typescript
engine.enableRule('rule-001');
engine.disableRule('rule-001');
```

### 超时检测规则

#### createDefaultTimeoutRules()

创建默认超时规则。

```typescript
import { createDefaultTimeoutRules } from 'critical-value-tracker';

const rules = createDefaultTimeoutRules();
// 返回 3 条默认规则：
// 1. LIS发出后30分钟未接收
// 2. 护士站接收后15分钟医生未查看
// 3. 医生查看后10分钟未确认
```

#### detectTimeouts(timeline, rules?)

检测单个时间轴的超时情况。

```typescript
import { detectTimeouts, detectTimeoutsBatch } from 'critical-value-tracker';

const results = detectTimeouts(timeline, rules);

// 批量检测
const allResults = detectTimeoutsBatch(timelines, rules);
```

### AlertGenerator

预警生成器，根据规则检测结果生成预警信息。

```typescript
import { AlertGenerator, generateAlert, generateAlerts } from 'critical-value-tracker';

const generator = new AlertGenerator({
  dedupWindow: 5 * 60 * 1000,  // 去重时间窗口（5分钟）
  enableCache: true
});

// 生成预警
const alert = generator.generate(result, timeline);

// 批量生成
const alerts = generator.generateBatch(results, timeline);

// 去重
const uniqueAlerts = generator.deduplicate(alerts);

// 合并相同规则的预警
const mergedAlerts = generator.merge(alerts);
```

---

## 推送 API

推送模块提供多渠道预警推送功能。

### PushManager

推送管理器，统一管理多个推送渠道。

#### 创建实例

```typescript
import { PushManager, getPushManager, initPushManager } from 'critical-value-tracker';

// 方式一：初始化单例
const manager = initPushManager({
  enabled: true,
  wechatWork: {
    enabled: true,
    webhookUrl: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=xxx'
  },
  email: {
    enabled: true,
    host: 'smtp.example.com',
    port: 465,
    secure: true,
    username: 'user@example.com',
    password: 'password',
    from: 'noreply@example.com',
    to: ['admin@example.com']
  }
});

// 方式二：创建新实例
const manager = new PushManager(config);
```

#### 主要方法

##### push(alert, channelTypes?)

推送预警消息到指定渠道。

```typescript
const results = await manager.push(alert, ['wechat-work', 'email']);
```

##### pushBatch(alerts, channelTypes?)

批量推送预警消息。

```typescript
const resultsMap = await manager.pushBatch(alerts, ['wechat-work']);
```

##### pushToAll(alert)

推送到所有已启用的渠道。

```typescript
const results = await manager.pushToAll(alert);
```

##### pushByLevel(alert, levelChannels)

按预警级别选择渠道推送。

```typescript
const results = await manager.pushByLevel(alert, {
  [AlertLevel.INFO]: ['email'],
  [AlertLevel.WARNING]: ['wechat-work', 'email'],
  [AlertLevel.ERROR]: ['wechat-work', 'email'],
  [AlertLevel.CRITICAL]: ['wechat-work', 'email']
});
```

##### pushSummary(alerts, channelTypes?)

推送汇总消息。

```typescript
const results = await manager.pushSummary(alerts, ['wechat-work']);
```

##### getStatistics()

获取推送统计信息。

```typescript
const stats = manager.getStatistics();
console.log(stats.totalPushes);
console.log(stats.successCount);
console.log(stats.byChannel);
```

### WechatWorkPusher

企业微信推送器。

```typescript
import { WechatWorkPusher } from 'critical-value-tracker';

const pusher = new WechatWorkPusher({
  enabled: true,
  webhookUrl: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=xxx',
  maxRetries: 3,
  retryInterval: 1000
});

// 推送预警
const result = await pusher.push(alert);

// 批量推送
const results = await pusher.pushBatch(alerts);

// 推送汇总
const result = await pusher.pushSummary(alerts, {
  totalCount: 10,
  criticalCount: 2,
  errorCount: 3,
  warningCount: 5,
  infoCount: 0
});
```

### EmailPusher

邮件推送器。

```typescript
import { EmailPusher } from 'critical-value-tracker';

const pusher = new EmailPusher({
  enabled: true,
  host: 'smtp.example.com',
  port: 465,
  secure: true,
  username: 'user@example.com',
  password: 'password',
  from: 'noreply@example.com',
  to: ['admin@example.com'],
  maxRetries: 3
});

// 推送预警
const result = await pusher.push(alert);

// 验证连接
const isValid = await pusher.verifyConnection();
```

---

## 配置 API

配置模块提供配置文件加载、验证和管理功能。

### ConfigManager

配置管理器。

```typescript
import { ConfigManager, getConfig, loadConfig } from 'critical-value-tracker';

// 方式一：使用便捷函数
const config = loadConfig('/path/to/config.yaml');

// 方式二：使用单例
const manager = getConfigManager();
const config = manager.getConfig();

// 方式三：创建新实例
const manager = new ConfigManager();
await manager.load('/path/to/config.yaml');
const config = manager.getConfig();
```

#### 主要方法

##### load(configPath)

加载配置文件（支持 YAML 和 JSON）。

```typescript
await manager.load('./config/default.yaml');
```

##### validate(config?)

验证配置。

```typescript
const errors = manager.validate(config);
if (errors.length > 0) {
  console.error('配置验证失败:', errors);
}
```

##### save(configPath, format?)

保存配置到文件。

```typescript
await manager.save('./config/custom.yaml', 'yaml');
```

### 配置结构

```typescript
interface Config {
  appName: string;
  version: string;
  parser: ParserConfig;
  rules: RulesConfig;
  push: PushConfig;
  visualizer: VisualizerConfig;
  logging: LoggingConfig;
}
```

### 环境变量

配置支持通过环境变量覆盖：

| 环境变量 | 说明 |
|---------|------|
| `CVT_APP_NAME` | 应用名称 |
| `CVT_LOG_LEVEL` | 日志级别 |
| `CVT_LOG_FILE` | 日志文件路径 |
| `CVT_PUSH_ENABLED` | 是否启用推送 |
| `CVT_WECHAT_WEBHOOK` | 企业微信 Webhook URL |
| `CVT_EMAIL_HOST` | SMTP 主机 |
| `CVT_EMAIL_PORT` | SMTP 端口 |
| `CVT_EMAIL_USER` | SMTP 用户名 |
| `CVT_EMAIL_PASS` | SMTP 密码 |
| `CVT_PARSER_TYPE` | 默认解析器类型 |
| `CVT_OUTPUT_DIR` | 输出目录 |
| `CVT_TEMPLATE_DIR` | 模板目录 |

---

## 完整使用示例

### 基本流程

```typescript
import {
  parseFile,
  buildTimelines,
  detectTimeouts,
  generateAlerts,
  initPushManager
} from 'critical-value-tracker';

// 1. 解析日志文件
const parseResult = parseFile('./data/lis.csv');
if (!parseResult.success) {
  console.error('解析失败:', parseResult.errors);
  process.exit(1);
}

// 2. 构建时间轴
const timelines = buildTimelines(parseResult.data);

// 3. 检测超时
const timeoutResults = detectTimeoutsBatch(timelines);

// 4. 生成预警
const alerts = generateAlerts(timeoutResults.flat(), timelines);

// 5. 推送预警
const pushManager = initPushManager({
  wechatWork: {
    webhookUrl: process.env.WECHAT_WEBHOOK_URL
  }
});

for (const alert of alerts) {
  await pushManager.push(alert);
}

console.log(`处理完成，共 ${timelines.length} 条时间轴，${alerts.length} 条预警`);
```

### 实时监控

```typescript
import { CriticalValueTracker } from 'critical-value-tracker';

const app = new CriticalValueTracker({
  parser: { defaultType: 'csv' },
  rules: { /* ... */ },
  push: { /* ... */ }
});

await app.initialize();

// 启动监控
await app.startMonitor({
  watchDir: './data/watch',
  interval: 60000,
  enablePush: true
});

// 优雅退出
process.on('SIGINT', async () => {
  await app.stopMonitor();
  process.exit(0);
});
```
