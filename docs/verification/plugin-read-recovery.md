# Plugin read recovery

A reproduced invocation supplied the singular kind `skill` with the correct approved digest. This was previously rejected with the same 403 as permission failures.

Verify with:
```sh
pnpm exec vitest run server/routes/plugin-read-recovery.test.ts server/plugin-hub-hybrid.test.ts server/plugin-hub.test.ts server/skill-command.test.ts server/hybrid-plugin.e2e.test.ts
pnpm exec tsc -p tsconfig.server.json --noEmit
```

The isolated HTTP/agent-tool fixture tests the plural/singular calls, malformed revision recovery hint, exact component name, and denial after revoke. Direct route tests cover all four component kinds and input validation. Hub tests cover per-bot/group pins and no cross-bot or remote revision hints. A wrong digest never reads content; current assigned local metadata is only returned as an explicit one-time retry suggestion. No live user bot changes.

A separate existing failure was reproduced on 0.3.214: room and goal fixtures with a corrupt persisted tool selection refused dispatch but did not report the specific error. The room preflight now validates selection before preparing integrations, preserving the later readiness check. Goal records the reason. The two original negative E2E cases passed after this change. No provider was dispatched in either case.

Final local regression: 391 passed and one conditional skip across the plugin and tool-scope suites; 173 additional agent catalog, coordinator, goal and planning tests passed. Server typecheck and server bundle passed. Two consecutive full source reconstructions had zero drift. Both room/goal fail-closed regressions have been added to PR CI.
