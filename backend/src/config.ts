import dotenv from 'dotenv';
dotenv.config();

export const config = {
  port: Number(process.env.PORT || 4000),
  jwtSecret: process.env.JWT_SECRET || 'calibpro-dev-secret-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  dataDir: process.env.DATA_DIR || './data',
  // Calibration due thresholds (days) — configurable business rules
  due: {
    upcoming: 90,
    soon: 30,
    urgent: 7,
    critical: 0,
  },
  // Scheduling match weights (percent)
  weights: {
    skill: 30,
    tool: 20,
    distance: 20,
    availability: 15,
    workload: 10,
    preference: 5,
  },
  workingHours: { from: '08:00', to: '20:00' },
  avgSpeedKmh: 40,
};
