import 'dotenv/config';
import { app } from './app.js';
import { config } from './config/index.js';
import { logger } from './config/winstonLogger.js';
(async () => {
  app.listen(config.PORT, () => {
    logger.info(`server is running on ${config.APP_URL}`);
  });
})();
