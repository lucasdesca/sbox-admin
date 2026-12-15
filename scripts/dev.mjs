// Runs the panel in dev mode: plain HTTP on :37015, data in .dev-data/, a fake s&box server.
process.env.SBOXADMIN_DEV = '1';
if (!process.argv[2]) process.argv[2] = 'serve';
await import('../src/main.js');
