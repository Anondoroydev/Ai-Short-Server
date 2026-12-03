import cookie from 'cookie-parser';
import cors from 'cors';
import e, {
  type Application,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express';
import * as helmet from 'helmet';
import type { HttpError } from 'http-errors';
import { config } from './config/index.js';
import { logger } from './config/winstonLogger.js';
import { authRouter } from './routes/auth.route.js';
import { projectRouter } from './routes/project.route.js';
import { paymentRouter } from './routes/payment.route.js';

function isHelmetFactory(value: unknown): value is () => RequestHandler {
  return typeof value === 'function';
}

const helmetFactory: unknown = helmet.default;
if (!isHelmetFactory(helmetFactory)) {
  throw new TypeError('Helmet did not export a middleware factory');
}

const app: Application = e();

app.use(
  cors({
    origin: new URL(config.FRONTEND_URL).origin,
    credentials: true,
  }),
);
app.use(helmetFactory());
app.use(cookie());
app.use('/api/v1/payments/webhook', e.raw({ type: 'application/json' }));
app.use(e.json());
app.use(e.urlencoded({ extended: true }));

app.get('/', (_req, res) => {
  res.type('text/plain').send('Backend server is running');
});

app.use('/api/v1', authRouter);
app.use('/api/v1', projectRouter);
app.use('/api/v1', paymentRouter);

app.get('/debug-sentry', function mainHandler() {
  throw logger.error('This is an error log 2');
});

app.use(function (
  err: HttpError,
  req: Request,
  res: Response,
  next: NextFunction,
) {
  void next;
  logger.error(err.message || err);
  const statusCode = err.status || err.statusCode || 500;
  res.status(statusCode).json({
    success: false,
    message: err.message || 'Internal Server Error',
  });
});

export { app };
export default app;
