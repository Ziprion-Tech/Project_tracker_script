import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { config } from './config.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import authRouter from './routes/auth.js';
import customersRouter from './routes/customers.js';
import sitesRouter from './routes/sites.js';
import instrumentsRouter from './routes/instruments.js';
import jobsRouter from './routes/jobs.js';
import engineersRouter from './routes/engineers.js';
import toolsRouter from './routes/tools.js';
import calibrationRouter from './routes/calibration.js';
import schedulingRouter from './routes/scheduling.js';
import certificatesRouter from './routes/certificates.js';
import dashboardRouter from './routes/dashboard.js';
import exceptionsRouter from './routes/exceptions.js';
import reportsRouter from './routes/reports.js';
import { notifRouter, auditRouter, settingsRouter } from './routes/misc.js';

const app = express();

// Ensure data dirs exist
fs.mkdirSync(path.resolve(config.dataDir), { recursive: true });
fs.mkdirSync(path.resolve(config.dataDir, 'certificates'), { recursive: true });

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Simple request logger
app.use((req, _res, next) => {
  console.log(`${new Date().toISOString()} ${req.method} ${req.url}`);
  next();
});

// Health check
app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'calibrationpro-api' }));

app.use('/api/v1/auth', authRouter);
app.use('/api/v1/customers', customersRouter);
app.use('/api/v1/sites', sitesRouter);
app.use('/api/v1/instruments', instrumentsRouter);
app.use('/api/v1/jobs', jobsRouter);
app.use('/api/v1/engineers', engineersRouter);
app.use('/api/v1/tools', toolsRouter);
app.use('/api/v1/calibration', calibrationRouter);
app.use('/api/v1/scheduling', schedulingRouter);
app.use('/api/v1/certificates', certificatesRouter);
app.use('/api/v1/dashboard', dashboardRouter);
app.use('/api/v1/exceptions', exceptionsRouter);
app.use('/api/v1/reports', reportsRouter);
app.use('/api/v1/notifications', notifRouter);
app.use('/api/v1/audit-logs', auditRouter);
app.use('/api/v1/settings', settingsRouter);

app.use(notFoundHandler);
app.use(errorHandler);

app.listen(config.port, () => {
  console.log(`✅ CalibrationPro API running on http://localhost:${config.port}`);
});
