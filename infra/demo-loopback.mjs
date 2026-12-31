// Historical entry point. Reuse the authenticated operator session and its durable meter.
if (process.argv.length !== 2) throw Error('This session does not take arguments');
process.argv.push('--session');
await import('./demo-agent.mjs');
