/**
 * dsh wiring for html-report: renders the transcript sidecars (same JSONL
 * contract and default dataDir as dsh-plugin-transcript) into self-contained
 * HTML files. Read-only on the sidecars.
 */
import type { Context } from '@deepseek-ai/cordis';
import Schema from '@deepseek-ai/schemastery';
import type {} from '@deepseek-ai/dsh-commands';
import type {} from '@deepseek-ai/dsh-tools';
import { defineTool } from '@deepseek-ai/dsh-tools';
import { mkdirSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { writeFileAtomic } from '@dsh-family/kit';

import { parseJsonl, type TranscriptLine } from './line.ts';
import { pickSessions } from './select.ts';
import { renderHtml, reportStats } from './render.ts';

export const name = 'html-report';
export const inject = ['commands', 'tools'];

export interface Config {
  enabled: boolean;
  dataDir?: string;
  outDir?: string;
  title: string;
}

export const Config = Schema.object({
  enabled: Schema.boolean().default(true),
  dataDir: Schema.string(),
  outDir: Schema.string(),
  title: Schema.string().default('Session Report'),
});

export function expandHome(path: string): string {
  return path.startsWith('~') ? join(homedir(), path.slice(1)) : path;
}

function readAllLines(dataDir: string): { records: TranscriptLine[]; skipped: number } {
  const records: TranscriptLine[] = [];
  let skipped = 0;
  if (!existsSync(dataDir)) return { records, skipped };
  for (const name of readdirSync(dataDir)) {
    if (!/^transcript-(\d{4})-(\d{2})\.jsonl$/.test(name)) continue;
    const parsed = parseJsonl(readFileSync(join(dataDir, name), 'utf8'));
    records.push(...parsed.records);
    skipped += parsed.skipped;
  }
  return { records, skipped };
}

/** Never truncate the session id to 12 chars — distinct sessions sharing a
 * prefix used to overwrite each other's report file. */
export function reportFileName(sessionId: string): string {
  const base = sessionId.replace(/^session-/, '').replace(/[^A-Za-z0-9._-]+/g, '_');
  return `${base || 'session'}.html`;
}

export function apply(ctx: Context, config: Config): void {
  const log = ctx.logger('html-report');
  if (!config.enabled) return void log.info('disabled by config');
  const dataDir = config.dataDir ? expandHome(config.dataDir) : join(homedir(), '.dsh', 'transcripts');
  const outDir = config.outDir ? expandHome(config.outDir) : join(homedir(), '.dsh', 'html-reports');

  /** Render `argument` (sessionId | all | empty = newest) into self-contained
   * HTML files. The agent tool face shares exactly this implementation and is
   * bounded by it: no path parameters — dataDir is read-only and outDir is the
   * owner's config, never caller-chosen. */
  const renderReports = (argument: string): { kind: 'success' | 'error'; text: string } => {
    const { records, skipped } = readAllLines(dataDir);
    if (!records.length) return { kind: 'error', text: `还没有归档转录（${dataDir}）。` };
    const targets = new Set(pickSessions(records, argument));
    if (!targets.size) return { kind: 'error', text: `没有匹配 ${argument || '(最新)'} 的会话。` };
    const groups = new Map<string, TranscriptLine[]>();
    for (const record of records) {
      if (!targets.has(record.sessionId)) continue;
      const group = groups.get(record.sessionId);
      if (group) group.push(record);
      else groups.set(record.sessionId, [record]);
    }
    const written: string[] = [];
    try {
      mkdirSync(outDir, { recursive: true });
      for (const sessionId of targets) {
        const lines = groups.get(sessionId)!;
        const stats = reportStats(lines);
        const file = join(outDir, reportFileName(sessionId));
        writeFileAtomic(file, renderHtml(lines, { sessionId, title: config.title }));
        written.push(`${file}（${stats.entries} 条 / ${stats.chars.toLocaleString()} 字符）`);
      }
    } catch (error) {
      // A blocked/unwritable outDir must surface as a normal command/tool error,
      // never as an uncaught exception escaping into the host loop.
      const code = (error as NodeJS.ErrnoException | undefined)?.code;
      const reason = code === 'EEXIST' || code === 'ENOTDIR'
        ? '目标路径被同名文件占用，无法创建目录'
        : code === 'EACCES' || code === 'EPERM'
          ? '没有写入权限'
          : error instanceof Error ? error.message : String(error);
      const partial = written.length ? `已渲染 ${written.length} 份，` : '';
      return { kind: 'error', text: `${partial}无法写入报告目录（${outDir}）：${reason}。` };
    }
    const skippedNote = skipped > 0 ? `（另跳过 ${skipped} 行无法解析的转录）` : '';
    return { kind: 'success', text: `已渲染 ${written.length} 份报告${skippedNote}：\n${written.join('\n')}` };
  };

  ctx.commands.register({
    name: 'report',
    description: '把会话转录渲染成自包含 HTML 报告：/report [sessionId|all]（缺省最新）',
    input: { hint: '[sessionId|all]' },
    handler: ({ rawInput }) => renderReports(String(rawInput ?? '').trim()),
  });

  ctx.tools.register(
    defineTool({
      name: 'report_create',
      description:
        '把归档会话转录渲染成自包含 HTML 报告（默认落 ~/.dsh/html-reports/，可用 outDir 配置）。用户要"生成会话报告/汇编这份对话"时用它。缺省渲染最新会话，或指定 sessionId（reports 目录里看到的完整 id，全渲染用 all）。',
      parameters: {
        sessionId: { type: 'string', description: '目标 sessionId；缺省最新，all=全部' },
      },
      output: {
        schema: { type: 'string' } as const,
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      presentCall: () => ({ card: 'generic' as const, title: '渲染会话报告', kind: 'edit' as const }),
      presentResult: (_args, value) => ({
        card: 'generic' as const,
        title: String(value).split('\n')[0]!.slice(0, 60),
        kind: 'edit' as const,
        rawInput: value,
      }),
      async execute(args) {
        const result = renderReports(String(args.sessionId ?? '').trim());
        if (result.kind === 'error') return result.text;
        return result.text;
      },
    }),
  );

  log.info(`mounted · outDir=${outDir}`);
}
