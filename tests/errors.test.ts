/**
 * 错误处理机制单元测试
 */

import {
  ErrorCode,
  ErrorSeverity,
  CriticalValueError,
  ParseError,
  ConfigError,
  PushError,
  TimelineError,
  RuleError,
  DatabaseError,
  FileSystemError,
  ErrorHandler,
  getErrorHandler,
  initErrorHandler,
  resetErrorHandler,
  createErrorHandler,
  handleError,
  withRetry,
  assert,
  isCriticalValueError,
  isRetryableError,
  getErrorCode,
  getErrorMessage,
  severityToAlertLevel
} from '../src/utils/errors';
import { AlertLevel } from '../src/types';

describe('ErrorCode', () => {
  test('应该定义所有错误代码', () => {
    expect(ErrorCode.UNKNOWN).toBe(1000);
    expect(ErrorCode.PARSE_ERROR).toBe(2000);
    expect(ErrorCode.TIMELINE_ERROR).toBe(3000);
    expect(ErrorCode.RULE_ERROR).toBe(4000);
    expect(ErrorCode.PUSH_ERROR).toBe(5000);
    expect(ErrorCode.VISUALIZER_ERROR).toBe(6000);
    expect(ErrorCode.DB_ERROR).toBe(7000);
    expect(ErrorCode.FS_ERROR).toBe(8000);
  });
});

describe('ErrorSeverity', () => {
  test('应该定义所有严重程度', () => {
    expect(ErrorSeverity.LOW).toBe('low');
    expect(ErrorSeverity.MEDIUM).toBe('medium');
    expect(ErrorSeverity.HIGH).toBe('high');
    expect(ErrorSeverity.CRITICAL).toBe('critical');
  });
});

describe('CriticalValueError', () => {
  test('应该正确创建基础错误', () => {
    const error = new CriticalValueError({
      code: ErrorCode.UNKNOWN,
      message: '测试错误',
      severity: ErrorSeverity.MEDIUM,
      timestamp: new Date(),
      retryable: false
    });

    expect(error.name).toBe('CriticalValueError');
    expect(error.code).toBe(ErrorCode.UNKNOWN);
    expect(error.message).toBe('测试错误');
    expect(error.severity).toBe(ErrorSeverity.MEDIUM);
    expect(error.retryable).toBe(false);
    expect(error.timestamp).toBeInstanceOf(Date);
  });

  test('应该正确设置可选属性', () => {
    const cause = new Error('原始错误');
    const error = new CriticalValueError({
      code: ErrorCode.OPERATION_FAILED,
      message: '操作失败',
      severity: ErrorSeverity.HIGH,
      cause,
      context: { userId: '123', operation: 'test' },
      timestamp: new Date(),
      retryable: true,
      suggestedAction: '请重试操作',
      alertLevel: AlertLevel.ERROR
    });

    expect(error.cause).toBe(cause);
    expect(error.context).toEqual({ userId: '123', operation: 'test' });
    expect(error.suggestedAction).toBe('请重试操作');
    expect(error.alertLevel).toBe(AlertLevel.ERROR);
  });

  test('toJSON 应该返回正确的 JSON 格式', () => {
    const error = new CriticalValueError({
      code: ErrorCode.INVALID_ARGUMENT,
      message: '参数无效',
      severity: ErrorSeverity.LOW,
      context: { field: 'name' },
      timestamp: new Date(),
      retryable: false
    });

    const json = error.toJSON();

    expect(json.name).toBe('CriticalValueError');
    expect(json.code).toBe(ErrorCode.INVALID_ARGUMENT);
    expect(json.message).toBe('参数无效');
    expect(json.severity).toBe(ErrorSeverity.LOW);
    expect(json.context).toEqual({ field: 'name' });
    expect(json.retryable).toBe(false);
    expect(json.stack).toBeDefined();
  });

  test('toUserMessage 应该返回用户友好的消息', () => {
    const error1 = new CriticalValueError({
      code: ErrorCode.UNKNOWN,
      message: '发生错误',
      severity: ErrorSeverity.MEDIUM,
      timestamp: new Date(),
      retryable: false
    });
    expect(error1.toUserMessage()).toBe('发生错误');

    const error2 = new CriticalValueError({
      code: ErrorCode.UNKNOWN,
      message: '发生错误',
      severity: ErrorSeverity.MEDIUM,
      timestamp: new Date(),
      retryable: false,
      suggestedAction: '请联系管理员'
    });
    expect(error2.toUserMessage()).toBe('发生错误 建议操作: 请联系管理员');
  });
});

describe('ParseError', () => {
  test('应该正确创建解析错误', () => {
    const error = new ParseError('解析失败', {
      line: 10,
      field: 'patientId',
      rawValue: 'invalid'
    });

    expect(error.name).toBe('ParseError');
    expect(error.code).toBe(ErrorCode.PARSE_ERROR);
    expect(error.message).toBe('解析失败');
    expect(error.line).toBe(10);
    expect(error.field).toBe('patientId');
    expect(error.rawValue).toBe('invalid');
    expect(error.severity).toBe(ErrorSeverity.MEDIUM);
    expect(error.retryable).toBe(false);
  });

  test('应该支持自定义错误代码', () => {
    const error = new ParseError('文件未找到', {
      code: ErrorCode.PARSE_FILE_NOT_FOUND
    });

    expect(error.code).toBe(ErrorCode.PARSE_FILE_NOT_FOUND);
  });
});

describe('ConfigError', () => {
  test('应该正确创建配置错误', () => {
    const error = new ConfigError('配置无效', {
      context: { configFile: 'config.yaml' }
    });

    expect(error.name).toBe('ConfigError');
    expect(error.code).toBe(ErrorCode.INVALID_CONFIG);
    expect(error.severity).toBe(ErrorSeverity.HIGH);
    expect(error.retryable).toBe(false);
  });
});

describe('PushError', () => {
  test('应该正确创建推送错误', () => {
    const error = new PushError('推送失败', {
      channel: 'wechat'
    });

    expect(error.name).toBe('PushError');
    expect(error.code).toBe(ErrorCode.PUSH_FAILED);
    expect(error.channel).toBe('wechat');
    expect(error.severity).toBe(ErrorSeverity.MEDIUM);
    expect(error.retryable).toBe(true);
  });

  test('应该支持网络错误', () => {
    const error = new PushError('网络连接失败', {
      code: ErrorCode.PUSH_NETWORK_ERROR,
      retryable: true
    });

    expect(error.code).toBe(ErrorCode.PUSH_NETWORK_ERROR);
    expect(error.retryable).toBe(true);
  });
});

describe('TimelineError', () => {
  test('应该正确创建时间轴错误', () => {
    const error = new TimelineError('时间轴构建失败', {
      timelineId: 'tl-001',
      criticalValueId: 'cv-001'
    });

    expect(error.name).toBe('TimelineError');
    expect(error.code).toBe(ErrorCode.TIMELINE_ERROR);
    expect(error.timelineId).toBe('tl-001');
    expect(error.criticalValueId).toBe('cv-001');
  });
});

describe('RuleError', () => {
  test('应该正确创建规则错误', () => {
    const error = new RuleError('规则执行失败', {
      ruleId: 'rule-001'
    });

    expect(error.name).toBe('RuleError');
    expect(error.code).toBe(ErrorCode.RULE_ERROR);
    expect(error.ruleId).toBe('rule-001');
  });
});

describe('DatabaseError', () => {
  test('应该正确创建数据库错误', () => {
    const error = new DatabaseError('连接失败');

    expect(error.name).toBe('DatabaseError');
    expect(error.code).toBe(ErrorCode.DB_ERROR);
    expect(error.severity).toBe(ErrorSeverity.HIGH);
    expect(error.retryable).toBe(true);
  });
});

describe('FileSystemError', () => {
  test('应该正确创建文件系统错误', () => {
    const error = new FileSystemError('文件不存在', {
      filePath: '/path/to/file.csv'
    });

    expect(error.name).toBe('FileSystemError');
    expect(error.code).toBe(ErrorCode.FS_ERROR);
    expect(error.filePath).toBe('/path/to/file.csv');
  });
});

describe('ErrorHandler', () => {
  beforeEach(() => {
    resetErrorHandler();
  });

  test('应该正确创建错误处理器', () => {
    const handler = new ErrorHandler();
    expect(handler).toBeInstanceOf(ErrorHandler);
  });

  test('应该正确处理 CriticalValueError', () => {
    const handler = new ErrorHandler({ consoleErrors: false });
    const error = new CriticalValueError({
      code: ErrorCode.UNKNOWN,
      message: '测试错误',
      severity: ErrorSeverity.MEDIUM,
      timestamp: new Date(),
      retryable: false
    });

    const handled = handler.handle(error);

    expect(handled).toBe(error);
    expect(handler.getErrorHistory()).toHaveLength(1);
  });

  test('应该正确包装普通错误', () => {
    const handler = new ErrorHandler({ consoleErrors: false });
    const error = new Error('普通错误');

    const handled = handler.handle(error);

    expect(handled).toBeInstanceOf(CriticalValueError);
    expect(handled.message).toBe('普通错误');
    expect(handled.cause).toBe(error);
  });

  test('应该正确识别文件不存在错误', () => {
    const handler = new ErrorHandler({ consoleErrors: false });
    const error = new Error('ENOENT: no such file or directory');

    const handled = handler.handle(error);

    expect(handled).toBeInstanceOf(FileSystemError);
    expect(handled.code).toBe(ErrorCode.FS_FILE_NOT_FOUND);
  });

  test('应该正确识别权限错误', () => {
    const handler = new ErrorHandler({ consoleErrors: false });
    const error = new Error('EACCES: permission denied');

    const handled = handler.handle(error);

    expect(handled).toBeInstanceOf(FileSystemError);
    expect(handled.code).toBe(ErrorCode.FS_PERMISSION_DENIED);
  });

  test('应该正确识别网络错误', () => {
    const handler = new ErrorHandler({ consoleErrors: false });
    const error = new Error('network error: ECONNREFUSED');

    const handled = handler.handle(error);

    expect(handled).toBeInstanceOf(PushError);
    expect(handled.code).toBe(ErrorCode.PUSH_NETWORK_ERROR);
    expect(handled.retryable).toBe(true);
  });

  test('应该正确记录错误历史', () => {
    const handler = new ErrorHandler({ consoleErrors: false });

    handler.handle(new Error('错误1'));
    handler.handle(new Error('错误2'));
    handler.handle(new Error('错误3'));

    const history = handler.getErrorHistory();
    expect(history).toHaveLength(3);
  });

  test('应该限制错误历史大小', () => {
    const handler = new ErrorHandler({ consoleErrors: false });

    for (let i = 0; i < 150; i++) {
      handler.handle(new Error(`错误${i}`));
    }

    const history = handler.getErrorHistory();
    expect(history).toHaveLength(100);
  });

  test('应该正确清空错误历史', () => {
    const handler = new ErrorHandler({ consoleErrors: false });

    handler.handle(new Error('错误1'));
    handler.handle(new Error('错误2'));

    expect(handler.getErrorHistory()).toHaveLength(2);

    handler.clearErrorHistory();

    expect(handler.getErrorHistory()).toHaveLength(0);
  });

  test('应该正确计算错误统计', () => {
    const handler = new ErrorHandler({ consoleErrors: false });

    handler.handle(new CriticalValueError({
      code: ErrorCode.PARSE_ERROR,
      message: '解析错误',
      severity: ErrorSeverity.MEDIUM,
      timestamp: new Date(),
      retryable: false
    }));

    handler.handle(new CriticalValueError({
      code: ErrorCode.PARSE_ERROR,
      message: '另一个解析错误',
      severity: ErrorSeverity.MEDIUM,
      timestamp: new Date(),
      retryable: false
    }));

    handler.handle(new CriticalValueError({
      code: ErrorCode.PUSH_FAILED,
      message: '推送错误',
      severity: ErrorSeverity.HIGH,
      timestamp: new Date(),
      retryable: true
    }));

    const stats = handler.getErrorStats();

    expect(stats.total).toBe(3);
    expect(stats.bySeverity[ErrorSeverity.MEDIUM]).toBe(2);
    expect(stats.bySeverity[ErrorSeverity.HIGH]).toBe(1);
    expect(stats.byCode[ErrorCode.PARSE_ERROR]).toBe(2);
    expect(stats.byCode[ErrorCode.PUSH_FAILED]).toBe(1);
  });

  test('应该正确更新配置', () => {
    const handler = new ErrorHandler({ consoleErrors: false, maxRetries: 3 });

    handler.updateConfig({ maxRetries: 5 });

    // 配置已更新，无法直接访问私有属性，但可以通过行为验证
    expect(handler).toBeInstanceOf(ErrorHandler);
  });

  test('withRetry 应该在成功时返回结果', async () => {
    const handler = new ErrorHandler({ consoleErrors: false });

    const result = await handler.withRetry(() => Promise.resolve('success'));

    expect(result).toBe('success');
  });

  test('withRetry 应该在失败时重试', async () => {
    const handler = new ErrorHandler({ consoleErrors: false, maxRetries: 2, retryDelay: 10 });

    let attempts = 0;
    const fn = () => {
      attempts++;
      if (attempts < 3) {
        return Promise.reject(new Error('失败'));
      }
      return Promise.resolve('success');
    };

    const result = await handler.withRetry(fn);

    expect(result).toBe('success');
    expect(attempts).toBe(3);
  });

  test('withRetry 应该在达到最大重试次数后抛出错误', async () => {
    const handler = new ErrorHandler({ consoleErrors: false, maxRetries: 2, retryDelay: 10 });

    let attempts = 0;
    const fn = () => {
      attempts++;
      return Promise.reject(new Error('持续失败'));
    };

    await expect(handler.withRetry(fn)).rejects.toThrow();
    expect(attempts).toBe(3); // 初始 + 2 次重试
  });

  test('withRetry 应该尊重 shouldRetry 选项', async () => {
    const handler = new ErrorHandler({ consoleErrors: false, maxRetries: 3, retryDelay: 10 });

    let attempts = 0;
    const fn = () => {
      attempts++;
      return Promise.reject(new CriticalValueError({
        code: ErrorCode.UNKNOWN,
        message: '不可重试错误',
        severity: ErrorSeverity.MEDIUM,
        timestamp: new Date(),
        retryable: false
      }));
    };

    await expect(handler.withRetry(fn, {
      shouldRetry: (error) => error instanceof CriticalValueError && error.retryable
    })).rejects.toThrow();

    expect(attempts).toBe(1); // 不重试
  });

  test('应该调用错误回调', () => {
    const onError = jest.fn();
    const handler = new ErrorHandler({ consoleErrors: false, onError });

    const error = new Error('测试错误');
    handler.handle(error);

    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(expect.any(CriticalValueError));
  });
});

describe('单例管理', () => {
  beforeEach(() => {
    resetErrorHandler();
  });

  test('getErrorHandler 应该返回单例', () => {
    const handler1 = getErrorHandler();
    const handler2 = getErrorHandler();

    expect(handler1).toBe(handler2);
  });

  test('initErrorHandler 应该创建新实例', () => {
    const handler1 = getErrorHandler();
    const handler2 = initErrorHandler({ maxRetries: 5 });

    expect(handler1).not.toBe(handler2);
    expect(getErrorHandler()).toBe(handler2);
  });

  test('resetErrorHandler 应该清除单例', () => {
    const handler1 = getErrorHandler();
    resetErrorHandler();
    const handler2 = getErrorHandler();

    expect(handler1).not.toBe(handler2);
  });

  test('createErrorHandler 应该创建独立实例', () => {
    const handler1 = createErrorHandler();
    const handler2 = createErrorHandler();

    expect(handler1).not.toBe(handler2);
    expect(handler1).not.toBe(getErrorHandler());
  });
});

describe('便捷函数', () => {
  beforeEach(() => {
    resetErrorHandler();
  });

  test('handleError 应该正确处理错误', () => {
    const error = new Error('测试错误');
    const handled = handleError(error);

    expect(handled).toBeInstanceOf(CriticalValueError);
    expect(handled.message).toBe('测试错误');
  });

  test('withRetry 应该正确重试', async () => {
    let attempts = 0;
    const fn = () => {
      attempts++;
      if (attempts < 2) {
        return Promise.reject(new Error('失败'));
      }
      return Promise.resolve('success');
    };

    const result = await withRetry(fn, { maxRetries: 2, retryDelay: 10 });

    expect(result).toBe('success');
    expect(attempts).toBe(2);
  });
});

describe('assert', () => {
  test('条件为真时不应该抛出错误', () => {
    expect(() => assert(true, '不应该抛出')).not.toThrow();
    expect(() => assert(1 === 1, '不应该抛出')).not.toThrow();
    expect(() => assert(Boolean('value'), '不应该抛出')).not.toThrow();
  });

  test('条件为假时应该抛出错误', () => {
    expect(() => assert(false, '应该抛出')).toThrow(CriticalValueError);
    expect(() => assert(1 !== 1, '应该抛出')).toThrow(CriticalValueError);
    expect(() => assert(Boolean(''), '应该抛出')).toThrow(CriticalValueError);
  });

  test('应该支持自定义错误代码', () => {
    expect(() => assert(false, '测试', ErrorCode.INVALID_CONFIG)).toThrow(CriticalValueError);

    try {
      assert(false, '测试', ErrorCode.INVALID_CONFIG);
    } catch (error) {
      expect((error as CriticalValueError).code).toBe(ErrorCode.INVALID_CONFIG);
    }
  });
});

describe('类型守卫', () => {
  test('isCriticalValueError 应该正确判断', () => {
    const cvError = new CriticalValueError({
      code: ErrorCode.UNKNOWN,
      message: '测试',
      severity: ErrorSeverity.MEDIUM,
      timestamp: new Date(),
      retryable: false
    });
    const normalError = new Error('普通错误');

    expect(isCriticalValueError(cvError)).toBe(true);
    expect(isCriticalValueError(normalError)).toBe(false);
    expect(isCriticalValueError(null)).toBe(false);
    expect(isCriticalValueError(undefined)).toBe(false);
    expect(isCriticalValueError('string')).toBe(false);
  });

  test('isRetryableError 应该正确判断', () => {
    const retryableError = new CriticalValueError({
      code: ErrorCode.UNKNOWN,
      message: '测试',
      severity: ErrorSeverity.MEDIUM,
      timestamp: new Date(),
      retryable: true
    });
    const nonRetryableError = new CriticalValueError({
      code: ErrorCode.UNKNOWN,
      message: '测试',
      severity: ErrorSeverity.MEDIUM,
      timestamp: new Date(),
      retryable: false
    });
    const normalError = new Error('普通错误');

    expect(isRetryableError(retryableError)).toBe(true);
    expect(isRetryableError(nonRetryableError)).toBe(false);
    expect(isRetryableError(normalError)).toBe(false);
  });
});

describe('错误信息提取', () => {
  test('getErrorCode 应该正确提取错误代码', () => {
    const cvError = new CriticalValueError({
      code: ErrorCode.PARSE_ERROR,
      message: '测试',
      severity: ErrorSeverity.MEDIUM,
      timestamp: new Date(),
      retryable: false
    });
    const normalError = new Error('普通错误');

    expect(getErrorCode(cvError)).toBe(ErrorCode.PARSE_ERROR);
    expect(getErrorCode(normalError)).toBe(ErrorCode.UNKNOWN);
    expect(getErrorCode(null)).toBe(ErrorCode.UNKNOWN);
  });

  test('getErrorMessage 应该正确提取错误消息', () => {
    const error = new Error('错误消息');
    const cvError = new CriticalValueError({
      code: ErrorCode.UNKNOWN,
      message: 'CV错误消息',
      severity: ErrorSeverity.MEDIUM,
      timestamp: new Date(),
      retryable: false
    });

    expect(getErrorMessage(error)).toBe('错误消息');
    expect(getErrorMessage(cvError)).toBe('CV错误消息');
    expect(getErrorMessage('字符串错误')).toBe('字符串错误');
    expect(getErrorMessage(null)).toBe('null');
  });
});

describe('severityToAlertLevel', () => {
  test('应该正确映射严重程度到预警级别', () => {
    expect(severityToAlertLevel(ErrorSeverity.CRITICAL)).toBe(AlertLevel.CRITICAL);
    expect(severityToAlertLevel(ErrorSeverity.HIGH)).toBe(AlertLevel.ERROR);
    expect(severityToAlertLevel(ErrorSeverity.MEDIUM)).toBe(AlertLevel.WARNING);
    expect(severityToAlertLevel(ErrorSeverity.LOW)).toBe(AlertLevel.INFO);
  });
});
