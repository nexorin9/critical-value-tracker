# 检验危急值流转时间轴追踪器

## 项目简介

本工具用于自动追踪检验危急值从 LIS 发出到临床医生确认的全流程，生成可视化时间轴，标注超时环节，辅助质控与流程优化。支持轻嵌入（企业微信/院内门户卡片）推送超时预警。

### 核心功能

- **多源数据解析**：支持 CSV、JSON 格式日志，以及数据库直连（SQLite/MySQL/PostgreSQL）
- **时间轴构建**：自动按危急值 ID 分组，按时间戳排序，计算各环节耗时
- **超时检测**：可配置超时规则，自动识别超时环节并生成预警
- **可视化输出**：生成 HTML 时间轴可视化页面，支持交互查看
- **统计报表**：生成日报、周报、月报，支持自定义时间范围
- **推送通知**：支持企业微信机器人、邮件等多渠道预警推送

## 应用场景

- **质控部门**：监控危急值流转时效，识别流程瓶颈
- **检验科**：追踪危急值发出后的确认情况
- **临床科室**：查看本科室危急值处理时效
- **信息科**：集成到医院信息系统，提供实时预警

## 安装

```bash
# 克隆仓库
git clone https://github.com/your-repo/critical-value-tracker.git
cd critical-value-tracker

# 安装依赖
npm install

# 构建
npm run build
```

## 快速开始

```bash
# 解析 LIS 日志文件
npm run parse -- --input data/sample-lis.csv --format csv --output parsed.json

# 构建时间轴并分析
npm run analyze -- --input parsed.json --output timeline.json

# 生成可视化报告
npm run visualize -- --input timeline.json --output report.html

# 启动实时监控模式
npm run monitor -- --dir /path/to/logs --interval 60
```

## 配置

配置文件位于 `config/` 目录：

- `default.yaml` - 默认配置
- `parser.yaml` - 解析器配置（字段映射）
- `rules.yaml` - 超时规则配置
- `push.yaml` - 推送渠道配置

### 超时规则示例

```yaml
rules:
  - name: "LIS发出后30分钟未确认"
    stage: "lis_to_nurse"
    timeout: 30m
    severity: "warning"

  - name: "护士站接收后15分钟未传医生"
    stage: "nurse_to_doctor"
    timeout: 15m
    severity: "critical"
```

## CLI 命令

| 命令 | 说明 |
|------|------|
| `parse` | 解析日志文件，输出结构化数据 |
| `analyze` | 构建时间轴，分析超时 |
| `monitor` | 实时监控模式，自动检测新日志 |
| `report` | 生成统计报表 |
| `visualize` | 生成可视化 HTML |

## 技术栈

- **语言**：TypeScript / Node.js
- **CLI 框架**：Commander.js
- **可视化**：Chart.js / HTML 模板
- **推送**：企业微信机器人 API、Nodemailer

## 项目结构

```
critical-value-tracker/
├── src/
│   ├── parsers/      # 日志解析器
│   ├── timeline/     # 时间轴构建与分析
│   ├── rules/        # 超时规则引擎
│   ├── visualizer/   # 可视化生成
│   ├── push/         # 推送模块
│   ├── cli/          # CLI 入口
│   ├── types/        # TypeScript 类型定义
│   └── utils/        # 工具函数
├── config/           # 配置文件
├── data/             # 示例数据
├── templates/        # HTML 模板
└── tests/            # 测试文件
```

## Docker 部署

### 快速启动

```bash
# 构建镜像
docker build -t critical-value-tracker .

# 查看帮助
docker run --rm critical-value-tracker --help

# 解析日志文件
docker run --rm -v $(pwd)/data:/app/data critical-value-tracker parse /app/data/sample-lis.csv --stats

# 生成可视化报告
docker run --rm -v $(pwd)/data:/app/data -v $(pwd)/output:/app/output critical-value-tracker report /app/data/parsed-records.json -o /app/output/reports -t daily --format html
```

### 使用 Docker Compose

```bash
# 启动主服务
docker-compose up -d

# 启动监控服务（需要配置推送渠道）
docker-compose --profile monitor up -d cvt-monitor

# 生成日报表
docker-compose --profile report run --rm cvt-report

# 查看日志
docker-compose logs -f

# 停止服务
docker-compose down
```

### 环境变量配置

| 变量名 | 说明 | 默认值 |
|--------|------|--------|
| `CVT_LOG_LEVEL` | 日志级别 | `info` |
| `CVT_PUSH_ENABLED` | 是否启用推送 | `false` |
| `CVT_WECHAT_WEBHOOK` | 企业微信机器人 Webhook URL | - |
| `CVT_EMAIL_HOST` | SMTP 服务器地址 | - |
| `CVT_EMAIL_PORT` | SMTP 端口 | `587` |
| `CVT_EMAIL_USER` | SMTP 用户名 | - |
| `CVT_EMAIL_PASS` | SMTP 密码 | - |
| `CVT_EMAIL_FROM` | 发件人地址 | - |
| `CVT_EMAIL_TO` | 收件人地址 | - |

### 目录挂载说明

| 容器路径 | 说明 |
|----------|------|
| `/app/data` | 输入数据目录（LIS 日志文件） |
| `/app/output` | 输出目录（生成的报告） |
| `/app/logs` | 日志目录 |
| `/app/config` | 配置文件目录 |

## 许可证

MIT License

---

## 文档

- [API 文档](docs/api.md) - 详细 API 接口说明
- [使用指南](docs/usage.md) - 安装、配置和使用说明

---

## 支持作者

如果您觉得这个项目对您有帮助，欢迎打赏支持！
Wechat:gdgdmp
![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| 币种 | 地址 |
|------|------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |
