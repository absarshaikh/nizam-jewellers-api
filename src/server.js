const { config } = require('./config');
const { connectDb } = require('./db');
const { createApp } = require('./expressApp');

async function start() {
  await connectDb();

  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log(`Nizam Jewellers API listening on http://localhost:${config.port}`);
  });

  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`Port ${config.port} is already in use. Set PORT in .env to a free port.`);
    } else {
      console.error(error);
    }
    process.exit(1);
  });
}

start().catch((error) => {
  console.error(error);
  process.exit(1);
});