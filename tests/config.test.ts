/**
 * 配置管理模块单元测试
 */

import * as fs from 'fs';
import * as path from 'path';
import * as yaml from 'js-yaml';
import {
  ConfigManager,
  getConfigManager,
  initConfigManager,
  resetConfigManager,
  createConfigManager,
  getConfig,
  loadConfig,
  validateConfig,
  getDefaultConfig,
  getDefaultTimeoutRules,
  DEFAULT_CONFIG,
  DEFAULT_TIMEOUT_RULES
} from '../src/config';
import { AlertLevel, TimelineNodeType } from '../src/types';

// 测试目录
const TEST_DIR = path.join(__dirname, 'test-config-dir');
const CONFIG_DIR = path.join(TEST_DIR, 'config');

// 测试前创建测试目录
beforeAll(() => {
  if (!fs.existsSync(CONFIG_DIR)) {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
  }
});

// 测试后清理测试目录
afterAll(() => {
  if (fs.existsSync(TEST_DIR)) {
    fs.rmSync(TEST_DIR, { recursive: true, force: true });
  }
});

// 每个测试后重置配置管理器
afterEach(() => {
  resetConfigManager();
});

describe('ConfigManager', () => {
  describe('constructor', () => {
    it('should create instance with default config', () => {
      const manager = new ConfigManager();
      const config = manager.getConfig();
      expect(config.appName).toBe('critical-value-tracker');
      expect(config.version).toBe('1.0.0');
    });

    it('should create instance with custom config path', () => {
      const configPath = path.join(CONFIG_DIR, 'test-config.yaml');
      const customConfig = {
        appName: 'test-app',
        version: '2.0.0'
      };
      fs.writeFileSync(configPath, yaml.dump(customConfig), 'utf-8');

      const manager = new ConfigManager(configPath);
      const config = manager.getConfig();
      expect(config.appName).toBe('test-app');
      expect(config.version).toBe('2.0.0');
    });
  });

  describe('loadConfig', () => {
    it('should load YAML config file', () => {
      const configPath = path.join(CONFIG_DIR, 'yaml-config.yaml');
      const customConfig = {
        appName: 'yaml-app',
        logging: {
          level: 'debug'
        }
      };
      fs.writeFileSync(configPath, yaml.dump(customConfig), 'utf-8');

      const manager = new ConfigManager(configPath);
      const config = manager.getConfig();
      expect(config.appName).toBe('yaml-app');
      expect(config.logging.level).toBe('debug');
    });

    it('should load JSON config file', () => {
      const configPath = path.join(CONFIG_DIR, 'json-config.json');
      const customConfig = {
        appName: 'json-app',
        version: '3.0.0'
      };
      fs.writeFileSync(configPath, JSON.stringify(customConfig), 'utf-8');

      const manager = new ConfigManager(configPath);
      const config = manager.getConfig();
      expect(config.appName).toBe('json-app');
      expect(config.version).toBe('3.0.0');
    });

    it('should return default config when file not found', () => {
      const manager = new ConfigManager('/nonexistent/path/config.yaml');
      const config = manager.getConfig();
      expect(config.appName).toBe('critical-value-tracker');
    });

    it('should handle invalid config file gracefully', () => {
      const configPath = path.join(CONFIG_DIR, 'invalid-config.yaml');
      fs.writeFileSync(configPath, 'invalid: yaml: content: [', 'utf-8');

      const manager = new ConfigManager(configPath);
      const config = manager.getConfig();
      expect(config.appName).toBe('critical-value-tracker');
    });
  });

  describe('getConfig', () => {
    it('should return a copy of config', () => {
      const manager = new ConfigManager();
      const config1 = manager.getConfig();
      const config2 = manager.getConfig();
      expect(config1).not.toBe(config2);
      expect(config1).toEqual(config2);
    });
  });

  describe('getParserConfig', () => {
    it('should return parser config', () => {
      const manager = new ConfigManager();
      const parserConfig = manager.getParserConfig();
      expect(parserConfig.defaultType).toBe('csv');
      expect(parserConfig.csv).toBeDefined();
      expect(parserConfig.json).toBeDefined();
      expect(parserConfig.db).toBeDefined();
    });
  });

  describe('getRulesConfig', () => {
    it('should return rules config', () => {
      const manager = new ConfigManager();
      const rulesConfig = manager.getRulesConfig();
      expect(rulesConfig.defaultRules).toHaveLength(5);
    });
  });

  describe('getPushConfig', () => {
    it('should return push config', () => {
      const manager = new ConfigManager();
      const pushConfig = manager.getPushConfig();
      expect(pushConfig.enabled).toBe(false);
    });
  });

  describe('getVisualizerConfig', () => {
    it('should return visualizer config', () => {
      const manager = new ConfigManager();
      const visualizerConfig = manager.getVisualizerConfig();
      expect(visualizerConfig.outputDir).toBe('./output');
      expect(visualizerConfig.templateDir).toBe('./templates');
      expect(visualizerConfig.enableCharts).toBe(true);
    });
  });

  describe('getLoggingConfig', () => {
    it('should return logging config', () => {
      const manager = new ConfigManager();
      const loggingConfig = manager.getLoggingConfig();
      expect(loggingConfig.level).toBe('info');
      expect(loggingConfig.console).toBe(true);
      expect(loggingConfig.format).toBe('text');
    });
  });

  describe('updateConfig', () => {
    it('should update config', () => {
      const manager = new ConfigManager();
      manager.updateConfig({ appName: 'updated-app' });
      const config = manager.getConfig();
      expect(config.appName).toBe('updated-app');
    });

    it('should deep merge config', () => {
      const manager = new ConfigManager();
      manager.updateConfig({
        logging: { level: 'debug', console: false, format: 'json' }
      });
      const config = manager.getConfig();
      expect(config.logging.level).toBe('debug');
      expect(config.logging.console).toBe(false);
      expect(config.logging.format).toBe('json');
    });
  });

  describe('resetConfig', () => {
    it('should reset config to default', () => {
      const manager = new ConfigManager();
      manager.updateConfig({ appName: 'modified-app' });
      manager.resetConfig();
      const config = manager.getConfig();
      expect(config.appName).toBe('critical-value-tracker');
    });
  });

  describe('reloadConfig', () => {
    it('should reload config from file', () => {
      const configPath = path.join(CONFIG_DIR, 'reload-config.yaml');
      fs.writeFileSync(configPath, yaml.dump({ appName: 'reload-app' }), 'utf-8');

      const manager = new ConfigManager(configPath);
      expect(manager.getConfig().appName).toBe('reload-app');

      fs.writeFileSync(configPath, yaml.dump({ appName: 'reloaded-app' }), 'utf-8');
      manager.reloadConfig();
      expect(manager.getConfig().appName).toBe('reloaded-app');
    });
  });

  describe('saveConfig', () => {
    it('should save config to YAML file', () => {
      const manager = new ConfigManager();
      manager.updateConfig({ appName: 'save-test-app' });

      const savePath = path.join(CONFIG_DIR, 'saved-config.yaml');
      manager.saveConfig(savePath);

      expect(fs.existsSync(savePath)).toBe(true);
      const content = fs.readFileSync(savePath, 'utf-8');
      const savedConfig = yaml.load(content) as any;
      expect(savedConfig.appName).toBe('save-test-app');
    });

    it('should save config to JSON file', () => {
      const manager = new ConfigManager();
      manager.updateConfig({ appName: 'save-json-app' });

      const savePath = path.join(CONFIG_DIR, 'saved-config.json');
      manager.saveConfig(savePath);

      expect(fs.existsSync(savePath)).toBe(true);
      const content = fs.readFileSync(savePath, 'utf-8');
      const savedConfig = JSON.parse(content);
      expect(savedConfig.appName).toBe('save-json-app');
    });

    it('should create directory if not exists', () => {
      const manager = new ConfigManager();
      const savePath = path.join(CONFIG_DIR, 'subdir', 'nested-config.yaml');
      manager.saveConfig(savePath);

      expect(fs.existsSync(savePath)).toBe(true);
    });
  });

  describe('validate', () => {
    it('should validate default config', () => {
      const manager = new ConfigManager();
      const result = manager.validate();
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should detect missing appName', () => {
      const manager = new ConfigManager();
      manager.updateConfig({ appName: '' });
      const result = manager.validate();
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('appName 必须是非空字符串');
    });

    it('should detect missing webhookUrl', () => {
      const manager = new ConfigManager();
      manager.updateConfig({
        push: {
          enabled: true,
          wechatWork: {
            enabled: true,
            webhookUrl: ''
          }
        }
      });
      const result = manager.validate();
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('企业微信推送已启用但未配置 webhookUrl');
    });

    it('should detect missing email host', () => {
      const manager = new ConfigManager();
      manager.updateConfig({
        push: {
          enabled: true,
          email: {
            enabled: true,
            host: '',
            port: 465,
            secure: true,
            username: 'user',
            password: 'pass',
            from: 'from@example.com',
            to: ['to@example.com']
          }
        }
      });
      const result = manager.validate();
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('邮件推送已启用但未配置 host');
    });

    it('should detect missing email credentials', () => {
      const manager = new ConfigManager();
      manager.updateConfig({
        push: {
          enabled: true,
          email: {
            enabled: true,
            host: 'smtp.example.com',
            port: 465,
            secure: true,
            username: '',
            password: '',
            from: 'from@example.com',
            to: ['to@example.com']
          }
        }
      });
      const result = manager.validate();
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('邮件推送已启用但未配置认证信息');
    });
  });
});

describe('Environment variables', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    // 恢复环境变量
    process.env = { ...originalEnv };
  });

  it('should read CVT_APP_NAME from env', () => {
    process.env.CVT_APP_NAME = 'env-app';
    const manager = new ConfigManager();
    expect(manager.getConfig().appName).toBe('env-app');
  });

  it('should read CVT_LOG_LEVEL from env', () => {
    process.env.CVT_LOG_LEVEL = 'debug';
    const manager = new ConfigManager();
    expect(manager.getConfig().logging.level).toBe('debug');
  });

  it('should read CVT_LOG_FILE from env', () => {
    process.env.CVT_LOG_FILE = '/var/log/app.log';
    const manager = new ConfigManager();
    expect(manager.getConfig().logging.file).toBe('/var/log/app.log');
  });

  it('should read CVT_PUSH_ENABLED from env', () => {
    process.env.CVT_PUSH_ENABLED = 'true';
    const manager = new ConfigManager();
    expect(manager.getConfig().push.enabled).toBe(true);
  });

  it('should read CVT_WECHAT_WEBHOOK from env', () => {
    process.env.CVT_WECHAT_WEBHOOK = 'https://example.com/webhook';
    const manager = new ConfigManager();
    expect(manager.getConfig().push.wechatWork?.enabled).toBe(true);
    expect(manager.getConfig().push.wechatWork?.webhookUrl).toBe('https://example.com/webhook');
  });

  it('should read CVT_EMAIL_* from env', () => {
    process.env.CVT_EMAIL_HOST = 'smtp.example.com';
    process.env.CVT_EMAIL_PORT = '587';
    process.env.CVT_EMAIL_USERNAME = 'user';
    process.env.CVT_EMAIL_PASSWORD = 'pass';
    process.env.CVT_EMAIL_FROM = 'from@example.com';
    process.env.CVT_EMAIL_TO = 'to1@example.com,to2@example.com';

    const manager = new ConfigManager();
    const emailConfig = manager.getConfig().push.email;
    expect(emailConfig?.enabled).toBe(true);
    expect(emailConfig?.host).toBe('smtp.example.com');
    expect(emailConfig?.port).toBe(587);
    expect(emailConfig?.username).toBe('user');
    expect(emailConfig?.password).toBe('pass');
    expect(emailConfig?.from).toBe('from@example.com');
    expect(emailConfig?.to).toEqual(['to1@example.com', 'to2@example.com']);
  });

  it('should read CVT_PARSER_TYPE from env', () => {
    process.env.CVT_PARSER_TYPE = 'json';
    const manager = new ConfigManager();
    expect(manager.getConfig().parser.defaultType).toBe('json');
  });

  it('should read CVT_OUTPUT_DIR from env', () => {
    process.env.CVT_OUTPUT_DIR = '/custom/output';
    const manager = new ConfigManager();
    expect(manager.getConfig().visualizer.outputDir).toBe('/custom/output');
  });

  it('should read CVT_TEMPLATE_DIR from env', () => {
    process.env.CVT_TEMPLATE_DIR = '/custom/templates';
    const manager = new ConfigManager();
    expect(manager.getConfig().visualizer.templateDir).toBe('/custom/templates');
  });
});

describe('Singleton functions', () => {
  afterEach(() => {
    resetConfigManager();
  });

  it('getConfigManager should return singleton instance', () => {
    const manager1 = getConfigManager();
    const manager2 = getConfigManager();
    expect(manager1).toBe(manager2);
  });

  it('initConfigManager should create new instance', () => {
    const manager1 = getConfigManager();
    const manager2 = initConfigManager();
    expect(manager1).not.toBe(manager2);
  });

  it('resetConfigManager should clear singleton', () => {
    const manager1 = getConfigManager();
    resetConfigManager();
    const manager2 = getConfigManager();
    expect(manager1).not.toBe(manager2);
  });

  it('createConfigManager should create new instance', () => {
    const manager1 = getConfigManager();
    const manager2 = createConfigManager();
    expect(manager1).not.toBe(manager2);
  });
});

describe('Convenience functions', () => {
  afterEach(() => {
    resetConfigManager();
  });

  it('getConfig should return config', () => {
    const config = getConfig();
    expect(config.appName).toBe('critical-value-tracker');
  });

  it('loadConfig should load config from path', () => {
    const configPath = path.join(CONFIG_DIR, 'conv-config.yaml');
    fs.writeFileSync(configPath, yaml.dump({ appName: 'conv-app' }), 'utf-8');
    const config = loadConfig(configPath);
    expect(config.appName).toBe('conv-app');
  });

  it('validateConfig should validate config', () => {
    const result = validateConfig(getDefaultConfig());
    expect(result.valid).toBe(true);
  });
});

describe('Default values', () => {
  it('getDefaultConfig should return default config', () => {
    const config = getDefaultConfig();
    expect(config).toEqual(DEFAULT_CONFIG);
  });

  it('getDefaultTimeoutRules should return default rules', () => {
    const rules = getDefaultTimeoutRules();
    expect(rules).toEqual(DEFAULT_TIMEOUT_RULES);
    expect(rules).toHaveLength(5);
  });

  it('default timeout rules should have correct values', () => {
    const rules = getDefaultTimeoutRules();
    expect(rules[0].fromNodeType).toBe(TimelineNodeType.ISSUE);
    expect(rules[0].toNodeType).toBe(TimelineNodeType.RECEIVE);
    expect(rules[0].threshold).toBe(30 * 60 * 1000);
    expect(rules[0].alertLevel).toBe(AlertLevel.WARNING);

    expect(rules[1].fromNodeType).toBe(TimelineNodeType.RECEIVE);
    expect(rules[1].toNodeType).toBe(TimelineNodeType.VIEW);
    expect(rules[1].threshold).toBe(15 * 60 * 1000);

    expect(rules[2].fromNodeType).toBe(TimelineNodeType.VIEW);
    expect(rules[2].toNodeType).toBe(TimelineNodeType.CONFIRM);
    expect(rules[2].threshold).toBe(10 * 60 * 1000);
    expect(rules[2].alertLevel).toBe(AlertLevel.ERROR);
  });
});

describe('Config merging', () => {
  it('should merge nested parser config', () => {
    const configPath = path.join(CONFIG_DIR, 'merge-parser.yaml');
    fs.writeFileSync(configPath, yaml.dump({
      parser: {
        csv: {
          delimiter: ';',
          encoding: 'gbk'
        }
      }
    }), 'utf-8');

    const manager = new ConfigManager(configPath);
    const parserConfig = manager.getParserConfig();
    expect(parserConfig.csv?.delimiter).toBe(';');
    expect(parserConfig.csv?.encoding).toBe('gbk');
    expect(parserConfig.csv?.hasHeader).toBe(true); // 保持默认值
  });

  it('should merge push config', () => {
    const configPath = path.join(CONFIG_DIR, 'merge-push.yaml');
    fs.writeFileSync(configPath, yaml.dump({
      push: {
        enabled: true,
        wechatWork: {
          enabled: true,
          webhookUrl: 'https://example.com/webhook'
        }
      }
    }), 'utf-8');

    const manager = new ConfigManager(configPath);
    const pushConfig = manager.getPushConfig();
    expect(pushConfig.enabled).toBe(true);
    expect(pushConfig.wechatWork?.enabled).toBe(true);
    expect(pushConfig.wechatWork?.webhookUrl).toBe('https://example.com/webhook');
  });

  it('should override with env variables', () => {
    const configPath = path.join(CONFIG_DIR, 'env-override.yaml');
    fs.writeFileSync(configPath, yaml.dump({
      appName: 'file-app',
      logging: { level: 'warn', console: true, format: 'text' }
    }), 'utf-8');

    process.env.CVT_APP_NAME = 'env-override-app';
    process.env.CVT_LOG_LEVEL = 'error';

    const manager = new ConfigManager(configPath);
    const config = manager.getConfig();
    expect(config.appName).toBe('env-override-app');
    expect(config.logging.level).toBe('error');

    delete process.env.CVT_APP_NAME;
    delete process.env.CVT_LOG_LEVEL;
  });
});
