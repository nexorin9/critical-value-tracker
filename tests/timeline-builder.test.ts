/**
 * 时间轴构建器单元测试
 */

import {
  TimelineBuilder,
  createTimelineBuilder,
  buildTimeline,
  buildTimelines
} from '../src/timeline/builder';
import {
  CriticalValue,
  TimelineNode,
  TimelineNodeType,
  CriticalValueStatus
} from '../src/types';

// 辅助函数：创建测试用危急值记录
function createTestCriticalValue(overrides: Partial<CriticalValue> = {}): CriticalValue {
  const now = new Date();
  return {
    id: 'CV001',
    patientId: 'P001',
    patientName: '张三',
    testCode: 'K',
    testName: '钾',
    resultValue: 6.5,
    unit: 'mmol/L',
    referenceLow: 3.5,
    referenceHigh: 5.5,
    criticalType: 'high',
    specimenId: 'S001',
    departmentCode: 'DEPT001',
    departmentName: '内科',
    wardCode: 'W001',
    wardName: '内科一病区',
    bedNo: '01',
    issuedAt: new Date(now.getTime() - 60 * 60 * 1000), // 1小时前
    receivedAt: new Date(now.getTime() - 55 * 60 * 1000), // 55分钟前
    receivedBy: 'N001',
    receivedByName: '护士李',
    viewedAt: new Date(now.getTime() - 50 * 60 * 1000), // 50分钟前
    viewedBy: 'D001',
    viewedByName: '医生王',
    confirmedAt: new Date(now.getTime() - 45 * 60 * 1000), // 45分钟前
    confirmedBy: 'D001',
    confirmedByName: '医生王',
    status: CriticalValueStatus.CONFIRMED,
    ...overrides
  };
}

describe('TimelineBuilder', () => {
  describe('buildFromCriticalValue', () => {
    it('应该从完整的危急值记录构建时间轴', () => {
      const cv = createTestCriticalValue();
      const builder = new TimelineBuilder();
      const timeline = builder.buildFromCriticalValue(cv);

      expect(timeline).toBeDefined();
      expect(timeline.criticalValueId).toBe('CV001');
      expect(timeline.patientId).toBe('P001');
      expect(timeline.patientName).toBe('张三');
      expect(timeline.testName).toBe('钾');
      expect(timeline.department).toBe('内科');
      expect(timeline.ward).toBe('内科一病区');
      expect(timeline.bedNo).toBe('01');
      expect(timeline.nodes.length).toBe(4); // ISSUE, RECEIVE, VIEW, CONFIRM
    });

    it('应该正确创建各类型节点', () => {
      const cv = createTestCriticalValue();
      const builder = new TimelineBuilder();
      const timeline = builder.buildFromCriticalValue(cv);

      const nodeTypes = timeline.nodes.map(n => n.type);
      expect(nodeTypes).toContain(TimelineNodeType.ISSUE);
      expect(nodeTypes).toContain(TimelineNodeType.RECEIVE);
      expect(nodeTypes).toContain(TimelineNodeType.VIEW);
      expect(nodeTypes).toContain(TimelineNodeType.CONFIRM);
    });

    it('应该正确设置节点名称', () => {
      const cv = createTestCriticalValue();
      const builder = new TimelineBuilder();
      const timeline = builder.buildFromCriticalValue(cv);

      const issueNode = timeline.nodes.find(n => n.type === TimelineNodeType.ISSUE);
      expect(issueNode?.name).toBe('LIS发出');

      const receiveNode = timeline.nodes.find(n => n.type === TimelineNodeType.RECEIVE);
      expect(receiveNode?.name).toBe('护士站接收');

      const viewNode = timeline.nodes.find(n => n.type === TimelineNodeType.VIEW);
      expect(viewNode?.name).toBe('医生查看');

      const confirmNode = timeline.nodes.find(n => n.type === TimelineNodeType.CONFIRM);
      expect(confirmNode?.name).toBe('医生确认');
    });

    it('应该正确设置操作人信息', () => {
      const cv = createTestCriticalValue();
      const builder = new TimelineBuilder();
      const timeline = builder.buildFromCriticalValue(cv);

      const receiveNode = timeline.nodes.find(n => n.type === TimelineNodeType.RECEIVE);
      expect(receiveNode?.operatorId).toBe('N001');
      expect(receiveNode?.operatorName).toBe('护士李');

      const viewNode = timeline.nodes.find(n => n.type === TimelineNodeType.VIEW);
      expect(viewNode?.operatorId).toBe('D001');
      expect(viewNode?.operatorName).toBe('医生王');
    });

    it('应该按时间戳正确排序节点', () => {
      const cv = createTestCriticalValue();
      const builder = new TimelineBuilder();
      const timeline = builder.buildFromCriticalValue(cv);

      for (let i = 1; i < timeline.nodes.length; i++) {
        const prevTime = timeline.nodes[i - 1].timestamp.getTime();
        const currTime = timeline.nodes[i].timestamp.getTime();
        expect(currTime).toBeGreaterThanOrEqual(prevTime);
      }
    });

    it('应该正确计算节点耗时', () => {
      const now = new Date();
      const cv = createTestCriticalValue({
        issuedAt: new Date(now.getTime() - 60 * 60 * 1000), // 60分钟前
        receivedAt: new Date(now.getTime() - 30 * 60 * 1000), // 30分钟前
        viewedAt: undefined,
        viewedBy: undefined,
        viewedByName: undefined,
        confirmedAt: undefined,
        confirmedBy: undefined,
        confirmedByName: undefined,
      });

      const builder = new TimelineBuilder();
      const timeline = builder.buildFromCriticalValue(cv);

      const receiveNode = timeline.nodes.find(n => n.type === TimelineNodeType.RECEIVE);
      // 60分钟 - 30分钟 = 30分钟 = 1800000毫秒
      expect(receiveNode?.duration).toBeCloseTo(30 * 60 * 1000, -3);
    });

    it('应该正确计算总流转时间', () => {
      const now = new Date();
      const cv = createTestCriticalValue({
        issuedAt: new Date(now.getTime() - 60 * 60 * 1000), // 60分钟前
        confirmedAt: new Date(now.getTime() - 10 * 60 * 1000), // 10分钟前
      });

      const builder = new TimelineBuilder();
      const timeline = builder.buildFromCriticalValue(cv);

      // 总流转时间约 50 分钟
      expect(timeline.totalDuration).toBeCloseTo(50 * 60 * 1000, -3);
    });

    it('应该正确处理部分时间字段缺失的情况', () => {
      const cv = createTestCriticalValue({
        receivedAt: undefined,
        receivedBy: undefined,
        receivedByName: undefined,
        viewedAt: undefined,
        viewedBy: undefined,
        viewedByName: undefined,
      });

      const builder = new TimelineBuilder();
      const timeline = builder.buildFromCriticalValue(cv);

      // 只有 ISSUE 和 CONFIRM 节点
      expect(timeline.nodes.length).toBe(2);
      const nodeTypes = timeline.nodes.map(n => n.type);
      expect(nodeTypes).toContain(TimelineNodeType.ISSUE);
      expect(nodeTypes).toContain(TimelineNodeType.CONFIRM);
      expect(nodeTypes).not.toContain(TimelineNodeType.RECEIVE);
      expect(nodeTypes).not.toContain(TimelineNodeType.VIEW);
    });

    it('应该正确处理只有发出时间的情况', () => {
      const now = new Date();
      const cv = createTestCriticalValue({
        issuedAt: now,
        receivedAt: undefined,
        viewedAt: undefined,
        confirmedAt: undefined,
        status: CriticalValueStatus.ISSUED,
      });

      const builder = new TimelineBuilder();
      const timeline = builder.buildFromCriticalValue(cv);

      expect(timeline.nodes.length).toBe(1);
      expect(timeline.nodes[0].type).toBe(TimelineNodeType.ISSUE);
      expect(timeline.totalDuration).toBe(0);
    });

    it('应该正确处理包含处理和关闭节点的情况', () => {
      const now = new Date();
      const cv = createTestCriticalValue({
        handledAt: new Date(now.getTime() - 30 * 60 * 1000),
        handledBy: 'D001',
        handledByName: '医生王',
        closedAt: new Date(now.getTime() - 20 * 60 * 1000),
        status: CriticalValueStatus.CLOSED,
      });

      const builder = new TimelineBuilder();
      const timeline = builder.buildFromCriticalValue(cv);

      const nodeTypes = timeline.nodes.map(n => n.type);
      expect(nodeTypes).toContain(TimelineNodeType.HANDLE);
      expect(nodeTypes).toContain(TimelineNodeType.CLOSE);
    });

    it('应该正确检测超时', () => {
      const now = new Date();
      // 创建一个超时场景：LIS发出后超过30分钟未接收
      const cv = createTestCriticalValue({
        issuedAt: new Date(now.getTime() - 60 * 60 * 1000), // 60分钟前
        receivedAt: undefined, // 未接收
        viewedAt: undefined,
        confirmedAt: undefined,
        status: CriticalValueStatus.ISSUED,
      });

      const builder = new TimelineBuilder({ calculateTimeout: true });
      const timeline = builder.buildFromCriticalValue(cv);

      expect(timeline.hasTimeout).toBe(true);
      expect(timeline.timeoutNodes.length).toBeGreaterThan(0);
    });

    it('应该在不计算超时时返回空超时列表', () => {
      const now = new Date();
      const cv = createTestCriticalValue({
        issuedAt: new Date(now.getTime() - 60 * 60 * 1000),
        receivedAt: undefined,
        status: CriticalValueStatus.ISSUED,
      });

      const builder = new TimelineBuilder({ calculateTimeout: false });
      const timeline = builder.buildFromCriticalValue(cv);

      expect(timeline.timeoutNodes.length).toBe(0);
    });
  });

  describe('buildFromCriticalValues', () => {
    it('应该从多个危急值记录构建多条时间轴', () => {
      const cv1 = createTestCriticalValue({ id: 'CV001' });
      const cv2 = createTestCriticalValue({ id: 'CV002', patientId: 'P002', patientName: '李四' });

      const builder = new TimelineBuilder();
      const timelines = builder.buildFromCriticalValues([cv1, cv2]);

      expect(timelines.length).toBe(2);
      expect(timelines.map(t => t.criticalValueId)).toContain('CV001');
      expect(timelines.map(t => t.criticalValueId)).toContain('CV002');
    });

    it('应该正确处理空数组', () => {
      const builder = new TimelineBuilder();
      const timelines = builder.buildFromCriticalValues([]);

      expect(timelines.length).toBe(0);
    });

    it('应该按危急值ID正确分组', () => {
      const now = new Date();
      // 同一个危急值的不同状态记录
      const cv1Issued = createTestCriticalValue({
        id: 'CV001',
        status: CriticalValueStatus.ISSUED,
        issuedAt: new Date(now.getTime() - 60 * 60 * 1000),
        receivedAt: undefined,
        viewedAt: undefined,
        confirmedAt: undefined,
      });
      const cv1Received = createTestCriticalValue({
        id: 'CV001',
        status: CriticalValueStatus.RECEIVED,
        issuedAt: new Date(now.getTime() - 60 * 60 * 1000),
        receivedAt: new Date(now.getTime() - 30 * 60 * 1000),
        viewedAt: undefined,
        confirmedAt: undefined,
      });

      const builder = new TimelineBuilder();
      const timelines = builder.buildFromCriticalValues([cv1Issued, cv1Received]);

      // 应该只有一条时间轴
      expect(timelines.length).toBe(1);
      expect(timelines[0].criticalValueId).toBe('CV001');
    });

    it('应该使用最新状态的记录构建时间轴', () => {
      const now = new Date();
      const cv1Issued = createTestCriticalValue({
        id: 'CV001',
        status: CriticalValueStatus.ISSUED,
        issuedAt: new Date(now.getTime() - 60 * 60 * 1000),
        receivedAt: undefined,
        viewedAt: undefined,
        confirmedAt: undefined,
      });
      const cv1Confirmed = createTestCriticalValue({
        id: 'CV001',
        status: CriticalValueStatus.CONFIRMED,
        issuedAt: new Date(now.getTime() - 60 * 60 * 1000),
        receivedAt: new Date(now.getTime() - 50 * 60 * 1000),
        viewedAt: new Date(now.getTime() - 40 * 60 * 1000),
        confirmedAt: new Date(now.getTime() - 30 * 60 * 1000),
      });

      const builder = new TimelineBuilder();
      const timelines = builder.buildFromCriticalValues([cv1Issued, cv1Confirmed]);

      // 应该使用 confirmed 状态的记录（有更多节点）
      expect(timelines[0].nodes.length).toBe(4);
    });
  });

  describe('静态方法', () => {
    describe('getDurationBetween', () => {
      it('应该正确计算两个节点之间的时间差', () => {
        const nodes: TimelineNode[] = [
          {
            id: 'N1',
            criticalValueId: 'CV001',
            type: TimelineNodeType.ISSUE,
            name: 'LIS发出',
            timestamp: new Date('2024-01-01T10:00:00'),
          },
          {
            id: 'N2',
            criticalValueId: 'CV001',
            type: TimelineNodeType.RECEIVE,
            name: '护士站接收',
            timestamp: new Date('2024-01-01T10:30:00'),
          },
        ];

        const duration = TimelineBuilder.getDurationBetween(
          nodes,
          TimelineNodeType.ISSUE,
          TimelineNodeType.RECEIVE
        );

        expect(duration).toBe(30 * 60 * 1000); // 30分钟
      });

      it('应该在节点不存在时返回 null', () => {
        const nodes: TimelineNode[] = [
          {
            id: 'N1',
            criticalValueId: 'CV001',
            type: TimelineNodeType.ISSUE,
            name: 'LIS发出',
            timestamp: new Date(),
          },
        ];

        const duration = TimelineBuilder.getDurationBetween(
          nodes,
          TimelineNodeType.ISSUE,
          TimelineNodeType.RECEIVE
        );

        expect(duration).toBeNull();
      });
    });

    describe('getNodeByType', () => {
      it('应该返回指定类型的节点', () => {
        const nodes: TimelineNode[] = [
          {
            id: 'N1',
            criticalValueId: 'CV001',
            type: TimelineNodeType.ISSUE,
            name: 'LIS发出',
            timestamp: new Date(),
          },
          {
            id: 'N2',
            criticalValueId: 'CV001',
            type: TimelineNodeType.RECEIVE,
            name: '护士站接收',
            timestamp: new Date(),
          },
        ];

        const node = TimelineBuilder.getNodeByType(nodes, TimelineNodeType.RECEIVE);
        expect(node?.id).toBe('N2');
      });

      it('应该在节点不存在时返回 undefined', () => {
        const nodes: TimelineNode[] = [
          {
            id: 'N1',
            criticalValueId: 'CV001',
            type: TimelineNodeType.ISSUE,
            name: 'LIS发出',
            timestamp: new Date(),
          },
        ];

        const node = TimelineBuilder.getNodeByType(nodes, TimelineNodeType.VIEW);
        expect(node).toBeUndefined();
      });
    });

    describe('getLastNode', () => {
      it('应该返回最后一个节点', () => {
        const nodes: TimelineNode[] = [
          {
            id: 'N1',
            criticalValueId: 'CV001',
            type: TimelineNodeType.ISSUE,
            name: 'LIS发出',
            timestamp: new Date(),
          },
          {
            id: 'N2',
            criticalValueId: 'CV001',
            type: TimelineNodeType.RECEIVE,
            name: '护士站接收',
            timestamp: new Date(),
          },
        ];

        const node = TimelineBuilder.getLastNode(nodes);
        expect(node?.id).toBe('N2');
      });

      it('应该在空数组时返回 undefined', () => {
        const node = TimelineBuilder.getLastNode([]);
        expect(node).toBeUndefined();
      });
    });

    describe('getFirstNode', () => {
      it('应该返回第一个节点', () => {
        const nodes: TimelineNode[] = [
          {
            id: 'N1',
            criticalValueId: 'CV001',
            type: TimelineNodeType.ISSUE,
            name: 'LIS发出',
            timestamp: new Date(),
          },
          {
            id: 'N2',
            criticalValueId: 'CV001',
            type: TimelineNodeType.RECEIVE,
            name: '护士站接收',
            timestamp: new Date(),
          },
        ];

        const node = TimelineBuilder.getFirstNode(nodes);
        expect(node?.id).toBe('N1');
      });

      it('应该在空数组时返回 undefined', () => {
        const node = TimelineBuilder.getFirstNode([]);
        expect(node).toBeUndefined();
      });
    });
  });

  describe('便捷函数', () => {
    it('createTimelineBuilder 应该创建构建器实例', () => {
      const builder = createTimelineBuilder();
      expect(builder).toBeInstanceOf(TimelineBuilder);
    });

    it('createTimelineBuilder 应该接受配置', () => {
      const builder = createTimelineBuilder({ calculateTimeout: false });
      expect(builder).toBeInstanceOf(TimelineBuilder);
    });

    it('buildTimeline 应该正确构建时间轴', () => {
      const cv = createTestCriticalValue();
      const timeline = buildTimeline(cv);

      expect(timeline).toBeDefined();
      expect(timeline.criticalValueId).toBe('CV001');
    });

    it('buildTimelines 应该正确构建多条时间轴', () => {
      const cv1 = createTestCriticalValue({ id: 'CV001' });
      const cv2 = createTestCriticalValue({ id: 'CV002' });

      const timelines = buildTimelines([cv1, cv2]);

      expect(timelines.length).toBe(2);
    });
  });

  describe('边界情况', () => {
    it('应该处理危急值类型为低的情况', () => {
      const cv = createTestCriticalValue({
        criticalType: 'low',
        resultValue: 2.5,
      });

      const timeline = buildTimeline(cv);
      expect(timeline).toBeDefined();
    });

    it('应该处理缺少可选字段的情况', () => {
      const now = new Date();
      const cv: CriticalValue = {
        id: 'CV001',
        patientId: 'P001',
        patientName: '张三',
        testCode: 'K',
        testName: '钾',
        resultValue: 6.5,
        criticalType: 'high',
        specimenId: 'S001',
        departmentCode: 'DEPT001',
        departmentName: '内科',
        issuedAt: now,
        status: CriticalValueStatus.ISSUED,
      };

      const timeline = buildTimeline(cv);
      expect(timeline).toBeDefined();
      expect(timeline.ward).toBeUndefined();
      expect(timeline.bedNo).toBeUndefined();
    });

    it('应该处理字符串类型的日期', () => {
      const cv = createTestCriticalValue({
        issuedAt: new Date('2024-01-01T10:00:00'),
        receivedAt: new Date('2024-01-01T10:30:00'),
      });

      const timeline = buildTimeline(cv);
      expect(timeline).toBeDefined();
    });
  });
});
