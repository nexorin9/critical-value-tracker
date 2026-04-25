# Laboratory Critical Value Workflow Timeline Tracker

## Project Overview

This tool automatically tracks the complete workflow of laboratory critical values from LIS dispatch to clinical physician confirmation, generating visual timelines with timeout annotations to support quality control and process optimization. Supports lightweight integration (WeChat Work/hospital portal cards) for timeout alert push notifications.

### Core Features

- **Multi-source Data Parsing**: Supports CSV, JSON format logs, and direct database connections (SQLite/MySQL/PostgreSQL)
- **Timeline Construction**: Automatically groups by critical value ID, sorts by timestamp, and calculates duration for each stage
- **Timeout Detection**: Configurable timeout rules with automatic identification of timeout stages and alert generation
- **Visual Output**: Generates HTML timeline visualization pages with interactive viewing
- **Statistical Reports**: Generates daily, weekly, and monthly reports with customizable time ranges
- **Push Notifications**: Supports WeChat Work robots, email, and other multi-channel alert delivery

## Use Cases

- **Quality Control Department**: Monitor critical value turnaround times, identify process bottlenecks
- **Laboratory Department**: Track confirmation status after critical value dispatch
- **Clinical Departments**: View critical value processing turnaround times for their department
- **IT Department**: Integrate with hospital information systems for real-time alerts

## Installation

```bash
# Clone the repository
git clone https://github.com/your-repo/critical-value-tracker.git
cd critical-value-tracker

# Install dependencies
npm install

# Build
npm run build
```

## Quick Start

```bash
# Parse LIS log files
npm run parse -- --input data/sample-lis.csv --format csv --output parsed.json

# Build timeline and analyze
npm run analyze -- --input parsed.json --output timeline.json

# Generate visualization report
npm run visualize -- --input timeline.json --output report.html

# Start real-time monitoring mode
npm run monitor -- --dir /path/to/logs --interval 60
```

## Configuration

Configuration files are located in the `config/` directory:

- `default.yaml` - Default configuration
- `parser.yaml` - Parser configuration (field mapping)
- `rules.yaml` - Timeout rules configuration
- `push.yaml` - Push channel configuration

### Timeout Rules Example

```yaml
rules:
  - name: "Unconfirmed 30 minutes after LIS dispatch"
    stage: "lis_to_nurse"
    timeout: 30m
    severity: "warning"

  - name: "Not forwarded to doctor 15 minutes after nurse station receipt"
    stage: "nurse_to_doctor"
    timeout: 15m
    severity: "critical"
```

## CLI Commands

| Command | Description |
|---------|-------------|
| `parse` | Parse log files, output structured data |
| `analyze` | Build timeline, analyze timeouts |
| `monitor` | Real-time monitoring mode, auto-detect new logs |
| `report` | Generate statistical reports |
| `visualize` | Generate visualization HTML |

## Tech Stack

- **Language**: TypeScript / Node.js
- **CLI Framework**: Commander.js
- **Visualization**: Chart.js / HTML templates
- **Push**: WeChat Work Robot API, Nodemailer

## Project Structure

```
critical-value-tracker/
├── src/
│   ├── parsers/      # Log parsers
│   ├── timeline/     # Timeline construction and analysis
│   ├── rules/        # Timeout rules engine
│   ├── visualizer/   # Visualization generation
│   ├── push/         # Push module
│   ├── cli/          # CLI entry point
│   ├── types/        # TypeScript type definitions
│   └── utils/        # Utility functions
├── config/           # Configuration files
├── data/             # Sample data
├── templates/        # HTML templates
└── tests/            # Test files
```

## Docker Deployment

### Quick Start

```bash
# Build image
docker build -t critical-value-tracker .

# View help
docker run --rm critical-value-tracker --help

# Parse log files
docker run --rm -v $(pwd)/data:/app/data critical-value-tracker parse /app/data/sample-lis.csv --stats

# Generate visualization report
docker run --rm -v $(pwd)/data:/app/data -v $(pwd)/output:/app/output critical-value-tracker report /app/data/parsed-records.json -o /app/output/reports -t daily --format html
```

### Using Docker Compose

```bash
# Start main service
docker-compose up -d

# Start monitoring service (requires push channel configuration)
docker-compose --profile monitor up -d cvt-monitor

# Generate daily report
docker-compose --profile report run --rm cvt-report

# View logs
docker-compose logs -f

# Stop services
docker-compose down
```

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `CVT_LOG_LEVEL` | Log level | `info` |
| `CVT_PUSH_ENABLED` | Enable push notifications | `false` |
| `CVT_WECHAT_WEBHOOK` | WeChat Work robot Webhook URL | - |
| `CVT_EMAIL_HOST` | SMTP server address | - |
| `CVT_EMAIL_PORT` | SMTP port | `587` |
| `CVT_EMAIL_USER` | SMTP username | - |
| `CVT_EMAIL_PASS` | SMTP password | - |
| `CVT_EMAIL_FROM` | Sender address | - |
| `CVT_EMAIL_TO` | Recipient address | - |

### Volume Mount Reference

| Container Path | Description |
|----------------|-------------|
| `/app/data` | Input data directory (LIS log files) |
| `/app/output` | Output directory (generated reports) |
| `/app/logs` | Log directory |
| `/app/config` | Configuration files directory |

## License

MIT License

---

## Documentation

- [API Documentation](docs/api.md) - Detailed API interface reference
- [Usage Guide](docs/usage.md) - Installation, configuration and usage instructions

---

## Support the Author

If you find this project helpful, feel free to buy me a coffee! ☕

![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| Chain | Address |
|-------|---------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |
