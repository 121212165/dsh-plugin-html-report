/** Session selection for /report: no argument means the most recently active
 * session, `all` means every session, anything else is an id prefix match.
 * A leading `session-` on the user argument is accepted whether or not the
 * stored ids carry that prefix. */
export interface SessionRecord {
    sessionId: string;
    at: string;
}
export declare function pickSessions(records: SessionRecord[], argument: string): string[];
//# sourceMappingURL=select.d.ts.map