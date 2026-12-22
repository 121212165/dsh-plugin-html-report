/**
 * dsh wiring for html-report: renders the transcript sidecars (same JSONL
 * contract and default dataDir as dsh-plugin-transcript) into self-contained
 * HTML files. Read-only on the sidecars.
 */
import type { Context } from '@deepseek-ai/cordis';
import Schema from '@deepseek-ai/schemastery';
export declare const name = "html-report";
export declare const inject: string[];
export interface Config {
    enabled: boolean;
    dataDir?: string;
    outDir?: string;
    title: string;
}
export declare const Config: Schema<Schemastery.ObjectS<NoInfer<{
    enabled: Schema<boolean, boolean, "defined">;
    dataDir: Schema<string, string, "plain">;
    outDir: Schema<string, string, "plain">;
    title: Schema<string, string, "defined">;
}>>, Schemastery.ObjectT<NoInfer<{
    enabled: Schema<boolean, boolean, "defined">;
    dataDir: Schema<string, string, "plain">;
    outDir: Schema<string, string, "plain">;
    title: Schema<string, string, "defined">;
}>>, "plain">;
export declare function expandHome(path: string): string;
/** Never truncate the session id to 12 chars — distinct sessions sharing a
 * prefix used to overwrite each other's report file. */
export declare function reportFileName(sessionId: string): string;
export declare function apply(ctx: Context, config: Config): void;
//# sourceMappingURL=plugin.d.ts.map