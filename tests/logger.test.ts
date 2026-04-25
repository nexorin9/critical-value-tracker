/**
 * 日志系统单元测试
 */

import * as fs from 'fs';
import * as path from 'path';
import { Logger, LogLevel, getLogger, setLogger, createLogger, initLogger, resetLogger, logger } from '../src/utils/logger';

describe('Logger', () => {
  const testLogFile = path.join(__dirname, 'test-logs', 'test.log');

  beforeEach(() => {
    // 清理测试日志目录
    const logDir = path.dirname(testLogFile);
    if (fs.existsSync(logDir)) {
      const files = fs.readdirSync(logDir);
      files.forEach(file => {
        fs.unlinkSync(path.join(logDir, file));
      });
    }
  });

  afterEach(() => {
    // 重置默认日志器
    resetLogger();
  });

  describe('构造函数', () => {
    it('应该使用默认配置创建日志器', () => {
      const log = new Logger();
      expect(log.getLevel()).toBe(LogLevel.INFO);
    });

    it('应该使用自定义配置创建日志器', () => {
      const log = new Logger({
        level: 'debug',
        console: false,
        format: 'json'
      });
      expect(log.getLevel()).toBe(LogLevel.DEBUG);
    });

    it('应该创建日志文件目录', () => {
      const log = new Logger({
        file: testLogFile
      });
      expect(fs.existsSync(path.dirname(testLogFile))).toBe(true);
      log.info('test message'); // 使用 log 实例
    });
  });

  describe('日志级别', () => {
    it('应该正确解析日志级别字符串', () => {
      const log = new Logger();
      log.setLevel('debug');
      expect(log.getLevel()).toBe(LogLevel.DEBUG);

      log.setLevel('warn');
      expect(log.getLevel()).toBe(LogLevel.WARN);

      log.setLevel(LogLevel.ERROR);
      expect(log.getLevel()).toBe(LogLevel.ERROR);
    });

    it('应该根据日志级别过滤输出', () => {
      const consoleSpy = jest.spyOn(console, 'info').mockImplementation();
      const debugSpy = jest.spyOn(console, 'debug').mockImplementation();

      const log = new Logger({ level: 'info' });
      log.debug('debug message');
      log.info('info message');

      expect(debugSpy).not.toHaveBeenCalled();
      expect(consoleSpy).toHaveBeenCalled();

      consoleSpy.mockRestore();
      debugSpy.mockRestore();
    });
  });

  describe('日志输出', () => {
    it('应该输出 debug 级别日志', () => {
      const consoleSpy = jest.spyOn(console, 'debug').mockImplementation();
      const log = new Logger({ level: 'debug' });
      log.debug('test debug message');
      expect(consoleSpy).toHaveBeenCalled();
      consoleSpy.mockRestore();
    });

    it('应该输出 info 级别日志', () => {
      const consoleSpy = jest.spyOn(console, 'info').mockImplementation();
      const log = new Logger();
      log.info('test info message');
      expect(consoleSpy).toHaveBeenCalled();
      consoleSpy.mockRestore();
    });

    it('应该输出 warn 级别日志', () => {
      const consoleSpy = jest.spyOn(console, 'warn').mockImplementation();
      const log = new Logger();
      log.warn('test warn message');
      expect(consoleSpy).toHaveBeenCalled();
      consoleSpy.mockRestore();
    });

    it('应该输出 error 级别日志', () => {
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
      const log = new Logger();
      log.error('test error message');
      expect(consoleSpy).toHaveBeenCalled();
      consoleSpy.mockRestore();
    });

    it('应该输出带上下文的日志', () => {
      const consoleSpy = jest.spyOn(console, 'info').mockImplementation();
      const log = new Logger();
      log.info('test message', { key: 'value' });
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('key'));
      consoleSpy.mockRestore();
    });

    it('应该输出带错误的日志', () => {
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
      const log = new Logger();
      const error = new Error('test error');
      log.error('error occurred', error);
      expect(consoleSpy).toHaveBeenCalled();
      consoleSpy.mockRestore();
    });
  });

  describe('日志格式', () => {
    it('应该输出文本格式日志', () => {
      const consoleSpy = jest.spyOn(console, 'info').mockImplementation();
      const log = new Logger({ format: 'text' });
      log.info('test message');
      // 日志格式为 [INFO ] (5字符宽度，右对齐)
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('INFO'));
      consoleSpy.mockRestore();
    });

    it('应该输出 JSON 格式日志', () => {
      const consoleSpy = jest.spyOn(console, 'info').mockImplementation();
      const log = new Logger({ format: 'json' });
      log.info('test message');
      const call = consoleSpy.mock.calls[0][0];
      // 移除可能的 ANSI 颜色代码
      const cleanCall = call.replace(/\x1b\[[0-9;]*m/g, '');
      const parsed = JSON.parse(cleanCall);
      expect(parsed.level).toBe('info');
      expect(parsed.message).toBe('test message');
      consoleSpy.mockRestore();
    });

    it('应该包含日志前缀', () => {
      const consoleSpy = jest.spyOn(console, 'info').mockImplementation();
      const log = new Logger({ prefix: 'APP' });
      log.info('test message');
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('[APP]'));
      consoleSpy.mockRestore();
    });
  });

  describe('文件输出', () => {
    it('应该写入日志到文件', () => {
      const log = new Logger({ file: testLogFile, console: false });
      log.info('test file message');
      expect(fs.existsSync(testLogFile)).toBe(true);
      const content = fs.readFileSync(testLogFile, 'utf-8');
      expect(content).toContain('test file message');
    });

    it('应该追加日志到文件', () => {
      const log = new Logger({ file: testLogFile, console: false });
      log.info('message 1');
      log.info('message 2');
      const content = fs.readFileSync(testLogFile, 'utf-8');
      expect(content).toContain('message 1');
      expect(content).toContain('message 2');
    });
  });

  describe('日志轮转', () => {
    it('应该配置日志轮转', () => {
      const log = new Logger({
        file: testLogFile,
        rotation: {
          enabled: true,
          maxSize: 1000,
          maxFiles: 3
        }
      });
      expect(log).toBeDefined();
    });

    it('应该获取日志文件列表', () => {
      const log = new Logger({ file: testLogFile });
      log.info('test message');
      const files = log.getLogFiles();
      expect(files.length).toBeGreaterThanOrEqual(1);
    });

    it('应该清理旧日志文件', () => {
      const log = new Logger({
        file: testLogFile,
        rotation: {
          enabled: true,
          maxFiles: 2
        }
      });
      log.cleanOldLogs();
      // 不应该抛出错误
      expect(true).toBe(true);
    });
  });

  describe('子日志器', () => {
    it('应该创建子日志器', () => {
      const parent = new Logger({ prefix: 'PARENT' });
      const child = parent.child('CHILD');
      expect(child).toBeDefined();
    });

    it('子日志器应该继承父日志器配置', () => {
      const parent = new Logger({ level: 'debug', prefix: 'PARENT' });
      const child = parent.child('CHILD');
      expect(child.getLevel()).toBe(LogLevel.DEBUG);
    });
  });

  describe('设置方法', () => {
    it('应该设置日志文件', () => {
      const log = new Logger();
      log.setFile(testLogFile);
      log.info('test message');
      expect(fs.existsSync(testLogFile)).toBe(true);
    });

    it('应该设置控制台输出', () => {
      const consoleSpy = jest.spyOn(console, 'info').mockImplementation();
      const log = new Logger();
      log.setConsole(false);
      log.info('test message');
      expect(consoleSpy).not.toHaveBeenCalled();
      consoleSpy.mockRestore();
    });

    it('应该设置日志格式', () => {
      const consoleSpy = jest.spyOn(console, 'info').mockImplementation();
      const log = new Logger();
      log.setFormat('json');
      log.info('test message');
      const call = consoleSpy.mock.calls[0][0];
      expect(() => JSON.parse(call)).not.toThrow();
      consoleSpy.mockRestore();
    });

    it('应该设置日志前缀', () => {
      const consoleSpy = jest.spyOn(console, 'info').mockImplementation();
      const log = new Logger();
      log.setPrefix('TEST');
      log.info('test message');
      expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('[TEST]'));
      consoleSpy.mockRestore();
    });
  });
});

describe('默认日志器管理', () => {
  afterEach(() => {
    resetLogger();
  });

  it('应该获取默认日志器', () => {
    const log = getLogger();
    expect(log).toBeInstanceOf(Logger);
  });

  it('应该设置默认日志器', () => {
    const customLog = new Logger({ level: 'debug' });
    setLogger(customLog);
    expect(getLogger()).toBe(customLog);
  });

  it('应该创建日志实例', () => {
    const log = createLogger({ level: 'warn' });
    expect(log).toBeInstanceOf(Logger);
    expect(log.getLevel()).toBe(LogLevel.WARN);
  });

  it('应该初始化默认日志器', () => {
    const log = initLogger({ level: 'error' });
    expect(getLogger()).toBe(log);
    expect(log.getLevel()).toBe(LogLevel.ERROR);
  });

  it('应该重置默认日志器', () => {
    const customLog = new Logger({ level: 'debug' });
    setLogger(customLog);
    resetLogger();
    expect(getLogger().getLevel()).toBe(LogLevel.INFO);
  });
});

describe('便捷日志方法', () => {
  afterEach(() => {
    resetLogger();
  });

  it('应该使用便捷方法输出 debug 日志', () => {
    const consoleSpy = jest.spyOn(console, 'debug').mockImplementation();
    initLogger({ level: 'debug' });
    logger.debug('debug message');
    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });

  it('应该使用便捷方法输出 info 日志', () => {
    const consoleSpy = jest.spyOn(console, 'info').mockImplementation();
    logger.info('info message');
    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });

  it('应该使用便捷方法输出 warn 日志', () => {
    const consoleSpy = jest.spyOn(console, 'warn').mockImplementation();
    logger.warn('warn message');
    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });

  it('应该使用便捷方法输出 error 日志', () => {
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
    logger.error('error message');
    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });

  it('应该使用便捷方法设置日志级别', () => {
    logger.setLevel('debug');
    expect(logger.getLevel()).toBe(LogLevel.DEBUG);
  });

  it('应该使用便捷方法创建子日志器', () => {
    const child = logger.child('CHILD');
    expect(child).toBeInstanceOf(Logger);
  });
});
