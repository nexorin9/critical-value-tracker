/**
 * parse 子命令 - 解析 LIS 日志文件
 */

import { parseFile } from '../../parsers/index.js';
import { writeFileSync, existsSync, mkdirSync } from 'fs';
import { dirname } from 'path';

interface ParseOptions {
  format: string;
  output?: string;
  outputFormat: string;
  fieldMapping?: string;
  encoding: string;
  delimiter: string;
  stats: boolean;
}

/**
 * 执行 parse 命令
 */
export async function action(file: string, options: ParseOptions): Promise<void> {
  console.log(`正在解析文件: ${file}`);

  // 解析文件
  const result = await parseFile(file, {
    format: options.format === 'auto' ? undefined : options.format,
    encoding: options.encoding,
    csvDelimiter: options.delimiter,
  });

  // 显示错误
  if (result.errors.length > 0) {
    console.error('\n解析错误:');
    result.errors.forEach(err => console.error(`  - ${err}`));
  }

  // 显示统计信息
  if (options.stats) {
    console.log('\n解析统计:');
    console.log(`  总记录数: ${result.data.length}`);
    console.log(`  成功: ${result.data.length}`);
    console.log(`  错误: ${result.errors.length}`);
  }

  // 输出结果
  if (options.output) {
    const outputDir = dirname(options.output);
    if (!existsSync(outputDir)) {
      mkdirSync(outputDir, { recursive: true });
    }

    if (options.outputFormat === 'csv') {
      // CSV 输出
      const headers = [
        'id',
        'patientId',
        'patientName',
        'department',
        'ward',
        'testItem',
        'testValue',
        'criticalType',
        'status',
        'lisIssuedAt',
        'nurseReceivedAt',
        'doctorViewedAt',
        'doctorConfirmedAt',
        'processedAt',
        'closedAt',
      ];
      const lines = [headers.join(',')];
      result.data.forEach(record => {
        const row = headers.map(h => {
          let value: unknown;
          switch (h) {
            case 'id':
              value = record.id;
              break;
            case 'patientId':
              value = record.patientId;
              break;
            case 'patientName':
              value = record.patientName;
              break;
            case 'department':
              value = record.departmentName;
              break;
            case 'ward':
              value = record.wardName;
              break;
            case 'testItem':
              value = record.testName;
              break;
            case 'testValue':
              value = record.resultValue;
              break;
            case 'criticalType':
              value = record.criticalType;
              break;
            case 'status':
              value = record.status;
              break;
            case 'lisIssuedAt':
              value = record.issuedAt;
              break;
            case 'nurseReceivedAt':
              value = record.receivedAt;
              break;
            case 'doctorViewedAt':
              value = record.viewedAt;
              break;
            case 'doctorConfirmedAt':
              value = record.confirmedAt;
              break;
            case 'processedAt':
              value = record.handledAt;
              break;
            case 'closedAt':
              value = record.closedAt;
              break;
            default:
              value = '';
          }
          if (value === null || value === undefined) return '';
          if (typeof value === 'string' && value.includes(',')) {
            return `"${value}"`;
          }
          return String(value);
        });
        lines.push(row.join(','));
      });
      writeFileSync(options.output, lines.join('\n'), 'utf-8');
    } else {
      // JSON 输出
      writeFileSync(
        options.output,
        JSON.stringify(
          {
            count: result.data.length,
            exportedAt: new Date().toISOString(),
            errors: result.errors,
            data: result.data,
          },
          null,
          2
        ),
        'utf-8'
      );
    }
    console.log(`\n结果已保存到: ${options.output}`);
  } else {
    // 输出到控制台
    console.log('\n解析结果:');
    console.log(JSON.stringify(result.data.slice(0, 10), null, 2));
    if (result.data.length > 10) {
      console.log(`... 还有 ${result.data.length - 10} 条记录`);
    }
  }
}
