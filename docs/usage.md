# 使用指南

本文档详细介绍检验危急值流转时间轴追踪器的安装、配置和使用方法。

## 目录

- [安装指南](#安装指南)
- [快速开始](#快速开始)
- [配置说明](#配置说明)
- [CLI 命令说明](#cli-命令说明)
- [常见问题](#常见问题)

---

## 安装指南

### 环境要求

- **Node.js**: >= 16.0.0
- **npm**: >= 7.0.0
- **操作系统**: Windows / Linux / macOS

### 安装步骤

#### 方式一：从源码安装

```bash
# 克隆仓库
git clone https://github.com/your-repo/critical-value-tracker.git
cd critical-value-tracker

# 安装依赖
npm install

# 构建项目
npm run build

# 验证安装
node dist/cli/index.js --version
```

#### 方式二：全局安装（推荐用于生产环境）

```bash
# 构建后链接到全局
npm link

# 之后可以直接使用命令
cvt --version
cvt parse --help
```

### 目录结构

```
critical-value-tracker/
├── src/                    # 源代码
│   ├── parsers/           # 日志解析器（CSV/JSON/数据库）
│   ├── timeline/          # 时间轴构建与分析
│   ├── rules/             # 超时规则引擎
│   ├── visualizer/        # 可视化生成
│   ├── push/              # 推送模块（企业微信/邮件）
│   ├── cli/               # CLI 命令入口
│   ├── types/             # TypeScript 类型定义
│   ├── config/            # 配置管理
│   └── utils/             # 工具函数
├── config/                # 配置文件
│   ├── default.yaml       # 默认配置
│   ├── example.yaml       # 示例配置（带注释）
│   ├── parser.yaml        # 解析器配置示例
│   ├── rules.yaml         # 超时规则配置示例
│   └── push.yaml          # 推送配置示例
├── data/                  # 示例数据
├── templates/             # HTML 模板
├── tests/                 # 测试文件
└── dist/                  # 构建产物
```

---

## 快速开始

### 1. 准备数据文件

项目提供了示例数据文件，位于 `data/` 目录：

- `sample-lis.csv` - LIS 系统发出的危急值记录
- `sample-nurse-station.csv` - 护士站接收记录
- `sample-doctor-workstation.csv` - 医生工作站记录
- `sample-timeline.json` - 完整时间轴数据

### 2. 解析日志文件

```bash
# 解析 CSV 文件并显示统计信息
node dist/cli/index.js parse data/sample-lis.csv --stats

# 输出到文件
node dist/cli/index.js parse data/sample-lis.csv -o data/parsed.json --output-format json
```

输出示例：
```
解析完成: 5 条记录
成功: 5, 失败: 0
耗时: 45ms

统计信息:
  科室分布: 内科(2), 外科(2), ICU(1)
  检验项目: 钾(2), 钠(2), 血糖(1)
  危急值类型: 高(3), 低(2)
```

### 3. 分析时间轴

```bash
# 分析时间轴，显示统计信息
node dist/cli/index.js analyze data/parsed-records.json --stats --bottleneck --department

# 输出分析结果
node dist/cli/index.js analyze data/parsed-records.json -o data/analysis.json --output-format json
```

输出示例：
```
分析完成: 5 条时间轴

统计信息:
  平均流转时间: 45分30秒
  超时数量: 2 (40%)
  瓶颈环节: 护士站→医生查看 (平均18分钟)

科室统计:
  内科: 2条, 平均42分钟
  外科: 2条, 平均48分钟
  ICU: 1条, 平均52分钟
```

### 4. 生成可视化报告

```bash
# 生成 HTML 可视化报告
node dist/cli/index.js visualize data/parsed-records.json -o data/report.html

# 在浏览器中打开查看
# 报告包含：时间轴列表、统计图表、超时标记、科室排名等
```

### 5. 生成统计报表

```bash
# 生成日报表（HTML 格式）
node dist/cli/index.js report data/parsed-records.json -o data/reports -t daily --format html

# 生成周报表（Excel 格式）
node dist/cli/index.js report data/parsed-records.json -o data/reports -t weekly --format excel

# 生成月报表（CSV 格式）
node dist/cli/index.js report data/parsed-records.json -o data/reports -t monthly --format csv
```

### 6. 实时监控模式

```bash
# 启动监控（每60秒扫描一次）
node dist/cli/index.js monitor data/monitor-test -i 60 -p "*.csv"

# 启用预警推送
node dist/cli/index.js monitor data/monitor-test -i 60 --push --push-channels wechat-work,email
```

---

## 配置说明

### 配置文件

配置文件位于 `config/` 目录，支持 YAML 和 JSON 格式。

#### 主配置文件

创建 `config.yaml` 或使用默认配置：

```yaml
# 应用信息
appName: critical-value-tracker
version: 1.0.0

# 解析器配置
parser:
  defaultType: csv
  csv:
    delimiter: ","
    hasHeader: true
    encoding: utf-8
    dateFormat: "YYYY-MM-DD HH:mm:ss"
    fieldMapping:
      id: id
      patientId: patient_id
      patientName: patient_name
      # ... 更多字段映射

# 规则配置
rules:
  defaultRules:
    - id: rule-001
      name: "LIS发出后30分钟未接收"
      fromNodeType: ISSUE
      toNodeType: RECEIVE
      threshold: 1800000  # 30分钟
      alertLevel: WARNING

# 推送配置
push:
  enabled: false
  wechatWork:
    enabled: false
    webhookUrl: ""
  email:
    enabled: false
    host: smtp.example.com
    port: 465

# 日志配置
logging:
  level: info
  console: true
```

### 字段映射配置

根据您的 LIS 系统导出格式，需要配置字段映射。左侧为系统字段名，右侧为您的 CSV/JSON 列名：

```yaml
parser:
  csv:
    fieldMapping:
      # 必填字段
      id:危急值ID              # 危急值记录唯一标识
      patientId: 患者ID         # 患者ID/住院号
      patientName: 患者姓名     # 患者姓名
      testCode: 检验项目代码    # 检验项目代码
      testName: 检验项目名称    # 检验项目名称
      resultValue: 结果值       # 检验结果值
      criticalType: 危急值类型  # 高/低
      specimenId: 标本号        # 标本号
      departmentCode: 科室代码  # 科室代码
      departmentName: 科室名称  # 科室名称
      issuedAt: 发出时间        # LIS发出时间
      status: 状态              # 当前状态

      # 可选字段（时间节点）
      receivedAt: 接收时间      # 护士站接收时间
      receivedBy: 接收人工号
      receivedByName: 接收人姓名
      viewedAt: 查看时间        # 医生查看时间
      viewedBy: 查看医生工号
      viewedByName: 查看医生姓名
      confirmedAt: 确认时间     # 医生确认时间
      confirmedBy: 确认医生工号
      confirmedByName: 确认医生姓名
      handledAt: 处理时间       # 处理时间
      handledBy: 处理人工号
      handledByName: 处理人姓名
      closedAt: 关闭时间        # 关闭时间

      # 其他可选字段
      unit: 单位
      referenceLow: 参考下限
      referenceHigh: 参考上限
      wardCode: 病区代码
      wardName: 病区名称
      bedNo: 床号
      remark: 备注
```

### 超时规则配置

超时规则定义了各环节的超时阈值：

```yaml
rules:
  defaultRules:
    # 规则1：LIS发出后30分钟未接收
    - id: rule-001
      name: "LIS发出后30分钟未接收"
      description: "危急值从LIS发出后30分钟内护士站未接收"
      fromNodeType: ISSUE      # 起始节点类型
      toNodeType: RECEIVE      # 结束节点类型
      threshold: 1800000       # 超时阈值（毫秒），30分钟
      alertLevel: WARNING      # 预警级别：INFO/WARNING/ERROR/CRITICAL
      enabled: true
      priority: 1
      # 可选：限定科室
      # departments: ["ICU", "急诊科"]
      # 可选：限定病区
      # wards: ["ICU-01", "急诊-01"]
      # 可选：限定检验项目
      # testCodes: ["K", "Na", "GLU"]

    # 规则2：护士站接收后15分钟医生未查看
    - id: rule-002
      name: "护士站接收后15分钟医生未查看"
      fromNodeType: RECEIVE
      toNodeType: VIEW
      threshold: 900000        # 15分钟
      alertLevel: WARNING
      enabled: true
      priority: 2

    # 规则3：医生查看后10分钟未确认
    - id: rule-003
      name: "医生查看后10分钟未确认"
      fromNodeType: VIEW
      toNodeType: CONFIRM
      threshold: 600000        # 10分钟
      alertLevel: ERROR        # 更高级别
      enabled: true
      priority: 3

    # ICU 特殊规则（更严格的阈值）
    - id: rule-icu-001
      name: "ICU-LIS发出后15分钟未接收"
      fromNodeType: ISSUE
      toNodeType: RECEIVE
      threshold: 900000        # 15分钟
      alertLevel: ERROR
      enabled: true
      priority: 1
      departments: ["ICU"]     # 仅适用于ICU
```

### 推送配置

#### 企业微信推送

```yaml
push:
  enabled: true
  wechatWork:
    enabled: true
    # 企业微信机器人 Webhook 地址
    # 获取方式：企业微信群 → 群设置 → 群机器人 → 添加机器人 → 复制 Webhook 地址
    webhookUrl: "https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
```

#### 邮件推送

```yaml
push:
  enabled: true
  email:
    enabled: true
    # SMTP 服务器配置
    host: smtp.exmail.qq.com      # 腾讯企业邮箱
    port: 465
    secure: true                   # 使用 SSL
    username: noreply@example.com
    password: your_password
    from: "危急值预警 <noreply@example.com>"
    to:
      - quality@example.com        # 质控科
      - lab@example.com            # 检验科
```

常见邮箱 SMTP 配置：

| 邮箱服务 | SMTP 服务器 | 端口 | SSL |
|---------|------------|------|-----|
| 腾讯企业邮箱 | smtp.exmail.qq.com | 465 | 是 |
| QQ 邮箱 | smtp.qq.com | 465 | 是 |
| 163 邮箱 | smtp.163.com | 465 | 是 |
| 阿里企业邮箱 | smtp.qiye.aliyun.com | 465 | 是 |

### 环境变量配置

配置支持通过环境变量覆盖，便于 Docker 部署：

```bash
# 应用配置
export CVT_APP_NAME=critical-value-tracker
export CVT_LOG_LEVEL=info
export CVT_LOG_FILE=/var/log/cvt/app.log

# 推送配置
export CVT_PUSH_ENABLED=true
export CVT_WECHAT_WEBHOOK=https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=xxx
export CVT_EMAIL_HOST=smtp.example.com
export CVT_EMAIL_PORT=465
export CVT_EMAIL_USER=noreply@example.com
export CVT_EMAIL_PASS=password

# 解析器配置
export CVT_PARSER_TYPE=csv
export CVT_OUTPUT_DIR=/data/output
export CVT_TEMPLATE_DIR=/app/templates
```

---

## CLI 命令说明

### 通用选项

```bash
node dist/cli/index.js [command] [options]

选项:
  -V, --version      显示版本号
  -h, --help         显示帮助信息
  -c, --config       指定配置文件路径
```

### parse - 解析日志文件

解析 LIS 日志文件，输出结构化的危急值记录。

```bash
node dist/cli/index.js parse <file> [options]

参数:
  file                日志文件路径（CSV 或 JSON）

选项:
  -f, --format <type>     文件格式: csv | json | auto (默认: auto)
  -o, --output <path>     输出文件路径
  --output-format <type>  输出格式: json | csv (默认: json)
  --encoding <enc>        文件编码 (默认: utf-8)
  --delimiter <char>      CSV 分隔符 (默认: ,)
  --field-mapping <file>  字段映射配置文件
  --stats                 显示统计信息
```

示例：

```bash
# 自动检测格式解析
node dist/cli/index.js parse data/lis.csv --stats

# 指定格式和编码
node dist/cli/index.js parse data/lis.csv -f csv --encoding gbk

# 使用自定义字段映射
node dist/cli/index.js parse data/lis.csv --field-mapping config/my-mapping.yaml

# 输出为 CSV 格式
node dist/cli/index.js parse data/lis.csv -o data/parsed.csv --output-format csv
```

### analyze - 分析时间轴

构建时间轴并进行统计分析。

```bash
node dist/cli/index.js analyze <file> [options]

参数:
  file                解析后的危急值记录文件（JSON 格式）

选项:
  -o, --output <path>         输出文件路径
  --output-format <type>      输出格式: json | csv | excel (默认: json)
  --rules <file>              超时规则配置文件
  --timeout / --no-timeout    是否检测超时 (默认: --timeout)
  --bottleneck                识别瓶颈环节
  --trend                     分析趋势
  --trend-granularity <g>     趋势粒度: hour | day | week | month (默认: day)
  --department                按科室统计
  --stats                     显示统计信息
```

示例：

```bash
# 完整分析
node dist/cli/index.js analyze data/parsed.json --stats --bottleneck --department --trend

# 使用自定义规则
node dist/cli/index.js analyze data/parsed.json --rules config/my-rules.yaml

# 输出 Excel 报表
node dist/cli/index.js analyze data/parsed.json -o data/analysis.xlsx --output-format excel

# 不检测超时
node dist/cli/index.js analyze data/parsed.json --no-timeout
```

### monitor - 实时监控

实时监控目录，自动检测新日志文件并处理。

```bash
node dist/cli/index.js monitor <directory> [options]

参数:
  directory            监控目录路径

选项:
  -i, --interval <sec>      扫描间隔（秒）(默认: 60)
  -p, --pattern <pattern>   文件匹配模式 (默认: *.csv)
  --output <dir>            输出目录
  --push                    启用预警推送
  --push-channels <list>    推送渠道: wechat-work,email (默认: all)
  --history <n>             保留历史文件数 (默认: 100)
```

示例：

```bash
# 基本监控
node dist/cli/index.js monitor /data/lis-logs -i 30

# 监控并推送预警
node dist/cli/index.js monitor /data/lis-logs -i 60 --push

# 仅推送到企业微信
node dist/cli/index.js monitor /data/lis-logs --push --push-channels wechat-work

# 监控特定文件模式
node dist/cli/index.js monitor /data/lis-logs -p "critical_*.csv"
```

### report - 生成统计报表

生成日报、周报、月报统计报表。

```bash
node dist/cli/index.js report <file> [options]

参数:
  file                解析后的危急值记录文件

选项:
  -o, --output <dir>     输出目录
  -t, --type <type>      报表类型: daily | weekly | monthly | custom (默认: daily)
  --format <format>      输出格式: html | json | csv | excel (默认: html)
  --start <date>         开始日期 (YYYY-MM-DD)
  --end <date>           结束日期 (YYYY-MM-DD)
```

示例：

```bash
# 生成今日报表
node dist/cli/index.js report data/parsed.json -o data/reports -t daily

# 生成本周报表（Excel）
node dist/cli/index.js report data/parsed.json -t weekly --format excel

# 生成自定义时间范围报表
node dist/cli/index.js report data/parsed.json -t custom --start 2024-01-01 --end 2024-01-31
```

### visualize - 生成可视化

生成 HTML 可视化报告。

```bash
node dist/cli/index.js visualize <file> [options]

参数:
  file                解析后的危急值记录文件

选项:
  -o, --output <path>     输出文件路径 (默认: report.html)
  --template <path>       自定义模板路径
  --title <title>         报告标题
```

示例：

```bash
# 生成可视化报告
node dist/cli/index.js visualize data/parsed.json -o data/report.html

# 使用自定义标题
node dist/cli/index.js visualize data/parsed.json --title "危急值流转分析报告"
```

### config - 配置管理

查看和管理配置。

```bash
node dist/cli/index.js config [action] [options]

动作:
  show                    显示当前配置
  validate                验证配置文件
  init                    初始化配置文件

选项:
  -o, --output <path>     输出文件路径
```

示例：

```bash
# 显示当前配置
node dist/cli/index.js config show

# 验证配置文件
node dist/cli/index.js config validate -c config/my-config.yaml

# 初始化默认配置
node dist/cli/index.js config init -o config/local.yaml
```

### stats - 快速统计

快速查看统计信息。

```bash
node dist/cli/index.js stats <file> [options]

参数:
  file                数据文件路径

选项:
  --by-department         按科室统计
  --by-test               按检验项目统计
  --by-day                按日期统计
  --top <n>               显示前 N 项 (默认: 10)
```

示例：

```bash
# 快速统计
node dist/cli/index.js stats data/parsed.json

# 按科室统计
node dist/cli/index.js stats data/parsed.json --by-department

# 按检验项目统计，显示前 5 项
node dist/cli/index.js stats data/parsed.json --by-test --top 5
```

---

## 常见问题

### 1. 解析失败：找不到字段

**问题**：解析时报错 "Missing required field: patientId"

**原因**：字段映射配置与实际 CSV 列名不匹配

**解决**：
1. 检查 CSV 文件的列名
2. 修改 `config.yaml` 中的 `fieldMapping` 配置
3. 确保 CSV 列名与映射配置一致

```yaml
parser:
  csv:
    fieldMapping:
      patientId: 实际CSV中的列名
```

### 2. 时间解析错误

**问题**：时间字段解析为 Invalid Date

**原因**：日期格式配置不正确

**解决**：
1. 检查 CSV 中的日期格式
2. 配置正确的 `dateFormat`

常见日期格式：
```yaml
dateFormat: "YYYY-MM-DD HH:mm:ss"    # 2024-01-15 10:30:00
dateFormat: "YYYY/MM/DD HH:mm:ss"    # 2024/01/15 10:30:00
dateFormat: "MM/DD/YYYY HH:mm"       # 01/15/2024 10:30
dateFormat: "DD-MM-YYYY HH:mm:ss"    # 15-01-2024 10:30:00
```

### 3. 企业微信推送失败

**问题**：推送报错 "Invalid webhook URL"

**原因**：Webhook 地址配置错误或已失效

**解决**：
1. 重新获取企业微信机器人 Webhook 地址
2. 检查配置文件中的 `webhookUrl` 是否正确
3. 确保机器人未被删除

### 4. 邮件发送失败

**问题**：邮件发送报错 "Connection refused"

**原因**：SMTP 配置错误或网络问题

**解决**：
1. 检查 SMTP 服务器地址和端口
2. 确认用户名和密码正确
3. 检查防火墙是否阻止了 SMTP 端口
4. 尝试使用 SSL 连接（`secure: true`）

### 5. 中文乱码

**问题**：解析 CSV 时中文显示乱码

**原因**：文件编码配置不正确

**解决**：
```yaml
parser:
  csv:
    encoding: gbk    # 或 gb2312、utf-8
```

### 6. 监控模式不工作

**问题**：监控模式下没有检测到新文件

**原因**：
1. 目录路径错误
2. 文件匹配模式不匹配
3. 扫描间隔过长

**解决**：
1. 确认目录路径正确
2. 检查文件名是否匹配 `-p` 参数指定的模式
3. 减小扫描间隔：`-i 10`

### 7. 超时检测不准确

**问题**：超时检测结果与预期不符

**原因**：超时规则配置不正确

**解决**：
1. 检查 `threshold` 值是否正确（单位为毫秒）
2. 确认 `fromNodeType` 和 `toNodeType` 对应正确的节点类型
3. 检查规则是否启用（`enabled: true`）

节点类型对照：
- `ISSUE` - LIS 发出
- `RECEIVE` - 护士站接收
- `VIEW` - 医生查看
- `CONFIRM` - 医生确认
- `HANDLE` - 已处理
- `CLOSE` - 已关闭

### 8. 内存不足

**问题**：处理大文件时报错 "JavaScript heap out of memory"

**原因**：文件过大，超出 Node.js 默认内存限制

**解决**：
```bash
# 增加 Node.js 内存限制
NODE_OPTIONS="--max-old-space-size=4096" node dist/cli/index.js parse large-file.csv
```

### 9. 如何对接数据库

**问题**：如何直接从数据库读取危急值记录

**解决**：使用数据库解析器

```yaml
parser:
  defaultType: db
  db:
    type: mysql
    connection:
      host: localhost
      port: 3306
      database: his_db
      username: reader
      password: password
    query: |
      SELECT 
        cv_id as id,
        patient_id,
        patient_name,
        test_code,
        test_name,
        result_value,
        critical_type,
        department_code,
        department_name,
        issued_at,
        received_at,
        viewed_at,
        confirmed_at,
        status
      FROM critical_values
      WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
    fieldMapping:
      cv_id: id
      patient_id: patientId
      # ... 其他字段映射
```

### 10. 如何自定义预警级别

**问题**：如何根据超时时长动态调整预警级别

**解决**：预警生成器会自动根据超时时长升级预警级别

默认阈值：
- INFO: 超时 < 10 分钟
- WARNING: 超时 10-20 分钟
- ERROR: 超时 20-30 分钟
- CRITICAL: 超时 > 30 分钟

可在代码中自定义：
```typescript
import { AlertGenerator } from 'critical-value-tracker';

const generator = new AlertGenerator({
  levelThresholds: {
    info: 10 * 60 * 1000,      // 10分钟
    warning: 20 * 60 * 1000,   // 20分钟
    error: 30 * 60 * 1000,     // 30分钟
    critical: 60 * 60 * 1000   // 60分钟
  }
});
```

---

## 更多帮助

- [API 文档](api.md) - 详细的 API 接口说明
- [GitHub Issues](https://github.com/your-repo/critical-value-tracker/issues) - 问题反馈

如有其他问题，欢迎提交 Issue 或 Pull Request。
