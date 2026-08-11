import { PrismaClient, Role, JobType, JobStatus, EngineerStatus, ToolStatus, SkillLevel } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

function daysFromNow(days: number): Date {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d;
}

function monthsFromNow(months: number): Date {
  const d = new Date();
  d.setMonth(d.getMonth() + months);
  return d;
}

async function main() {
  console.log('🌱 Seeding CalibrationPro demo data...');

  // ── clean slate ──────────────────────────────────────────────
  await prisma.auditLog.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.certificate.deleteMany();
  await prisma.calibrationReading.deleteMany();
  await prisma.calibrationResult.deleteMany();
  await prisma.instrumentCalibrationHistory.deleteMany();
  await prisma.jobStatusHistory.deleteMany();
  await prisma.toolAssignment.deleteMany();
  await prisma.toolMaintenance.deleteMany();
  await prisma.toolCalibrationHistory.deleteMany();
  await prisma.jobItem.deleteMany();
  await prisma.serviceJob.deleteMany();
  await prisma.instrument.deleteMany();
  await prisma.site.deleteMany();
  await prisma.customerContact.deleteMany();
  await prisma.customer.deleteMany();
  await prisma.engineerSkill.deleteMany();
  await prisma.engineerCertification.deleteMany();
  await prisma.engineerAvailability.deleteMany();
  await prisma.engineerLocation.deleteMany();
  await prisma.engineer.deleteMany();
  await prisma.tool.deleteMany();
  await prisma.toolType.deleteMany();
  await prisma.skill.deleteMany();
  await prisma.skillCategory.deleteMany();
  await prisma.calibrationProcedure.deleteMany();
  await prisma.user.deleteMany();

  // Reset autoincrement counters (SQLite) so demo IDs stay stable across reseeds
  const tables = ['User','Customer','CustomerContact','Site','Instrument','ServiceJob','JobItem','Engineer','EngineerSkill','Tool','ToolType','Skill','SkillCategory','Certificate','CalibrationReading','CalibrationResult','Notification','AuditLog','JobStatusHistory','ToolAssignment'];
  for (const t of tables) {
    try {
      await prisma.$executeRawUnsafe(`DELETE FROM sqlite_sequence WHERE name = '${t}'`);
    } catch { /* non-SQLite databases ignore this */ }
  }

  // ── users ────────────────────────────────────────────────────
  const hash = (p: string) => bcrypt.hashSync(p, 10);
  const admin = await prisma.user.create({ data: { name: 'Admin', email: 'admin@calibpro.com', passwordHash: hash('admin123'), role: Role.ADMIN } });
  const manager = await prisma.user.create({ data: { name: 'Service Manager', email: 'manager@calibpro.com', passwordHash: hash('manager123'), role: Role.SERVICE_MANAGER } });

  // ── skill matrix ─────────────────────────────────────────────
  const tempCat = await prisma.skillCategory.create({ data: { name: 'Temperature Calibration', order: 1 } });
  const pressCat = await prisma.skillCategory.create({ data: { name: 'Pressure Calibration', order: 2 } });
  const elecCat = await prisma.skillCategory.create({ data: { name: 'Electrical Calibration', order: 3 } });
  const [rtd, tc, tempInd] = await Promise.all([
    prisma.skill.create({ data: { name: 'RTD', categoryId: tempCat.id } }),
    prisma.skill.create({ data: { name: 'Thermocouple', categoryId: tempCat.id } }),
    prisma.skill.create({ data: { name: 'Temperature Indicator', categoryId: tempCat.id } }),
  ]);
  const [pg, pt, pc] = await Promise.all([
    prisma.skill.create({ data: { name: 'Pressure Gauge', categoryId: pressCat.id } }),
    prisma.skill.create({ data: { name: 'Pressure Transmitter', categoryId: pressCat.id } }),
    prisma.skill.create({ data: { name: 'Pressure Calibrator', categoryId: pressCat.id } }),
  ]);
  const [mm, cm, it] = await Promise.all([
    prisma.skill.create({ data: { name: 'Multimeter', categoryId: elecCat.id } }),
    prisma.skill.create({ data: { name: 'Clamp Meter', categoryId: elecCat.id } }),
    prisma.skill.create({ data: { name: 'Insulation Tester', categoryId: elecCat.id } }),
  ]);

  // ── customers & sites ────────────────────────────────────────
  const abc = await prisma.customer.create({
    data: {
      customerId: 'CUST-0001',
      companyName: 'ABC Pharmaceuticals',
      industry: 'Pharmaceuticals',
      gstNumber: '29AAACB1234F1Z5',
      billingAddress: '4th Floor, Pharma Tower, Salt Lake, Kolkata 700091',
      contractRef: 'AMC-2026-014',
      slaText: '72-hour SLA for calibration visits',
      contacts: { create: [{ name: 'Dr. Meera Iyer', phone: '+91 98300 11223', email: 'meera.iyer@abcpharma.in', role: 'Plant Manager', isPrimary: true }] },
    },
  });
  const xyz = await prisma.customer.create({
    data: {
      customerId: 'CUST-0002',
      companyName: 'XYZ Manufacturing',
      industry: 'Automotive Components',
      gstNumber: '27AAACX9876Q1Z4',
      billingAddress: 'MIDC Industrial Area, Chakan, Pune 410501',
      contractRef: 'ON-2026-003',
      slaText: 'Standard 7-day SLA',
      contacts: { create: [{ name: 'Rajesh Kumar', phone: '+91 98220 44556', email: 'rajesh@xyzman.com', role: 'Maintenance Head', isPrimary: true }] },
    },
  });
  const tata = await prisma.customer.create({
    data: {
      customerId: 'CUST-0003',
      companyName: 'Tata Industrial Services',
      industry: 'Steel & Metals',
      gstNumber: '27AAACT5555K1ZC',
      billingAddress: 'Jamshedpur Works, Jamshedpur 831001',
      slaText: '48-hour emergency SLA',
      contacts: { create: [{ name: 'Suresh Menon', phone: '+91 90040 77889', email: 'suresh.menon@tataindustrial.com', role: 'Facilities Head', isPrimary: true }] },
    },
  });
  const def = await prisma.customer.create({
    data: {
      customerId: 'CUST-0004',
      companyName: 'DEF Pharma',
      industry: 'Pharmaceuticals',
      gstNumber: '24AAACD3333H1Z2',
      billingAddress: 'Plot 7, GIDC, Vapi, Gujarat 396195',
      contractRef: 'AMC-2026-022',
      slaText: '72-hour SLA',
      contacts: { create: [{ name: 'Anita Shah', phone: '+91 99090 33445', email: 'anita.shah@defpharma.com', role: 'Quality Head', isPrimary: true }] },
    },
  });

  const kolkata = await prisma.site.create({
    data: { siteId: 'SITE-0001', customerId: abc.id, name: 'Kolkata Plant', address: 'Salt Lake, Kolkata 700091', latitude: 22.5726, longitude: 88.3639, contactPerson: 'Dr. Meera Iyer', contactNumber: '+91 98300 11223', workingHours: '09:00-18:00', accessRequirements: 'PPE + lab coat required; prior security clearance', safetyRequirements: 'No smoking; controlled cleanroom zones', priority: 1 },
  });
  const mumbai = await prisma.site.create({
    data: { siteId: 'SITE-0002', customerId: abc.id, name: 'Mumbai Plant', address: 'TTC Industrial Area, Navi Mumbai 400701', latitude: 19.076, longitude: 72.8777, contactPerson: 'Rohit Verma', contactNumber: '+91 98200 55667', workingHours: '08:00-20:00', priority: 2 },
  });
  const bangalore = await prisma.site.create({
    data: { siteId: 'SITE-0003', customerId: abc.id, name: 'Bangalore R&D', address: 'Whitefield, Bengaluru 560066', latitude: 12.9716, longitude: 77.5946, contactPerson: 'Priya Nair', contactNumber: '+91 99000 22334', workingHours: '09:30-18:30', priority: 3 },
  });
  const chakan = await prisma.site.create({
    data: { siteId: 'SITE-0004', customerId: xyz.id, name: 'Chakan Plant', address: 'MIDC, Chakan, Pune 410501', latitude: 18.7605, longitude: 73.8646, contactPerson: 'Rajesh Kumar', contactNumber: '+91 98220 44556', workingHours: '08:00-20:00', priority: 2 },
  });
  const jamshedpur = await prisma.site.create({
    data: { siteId: 'SITE-0005', customerId: tata.id, name: 'Jamshedpur Works', address: 'Jamshedpur 831001', latitude: 22.8046, longitude: 86.2029, contactPerson: 'Suresh Menon', contactNumber: '+91 90040 77889', workingHours: '06:00-18:00', safetyRequirements: 'Full PPE, steel-toe boots, hard hat', priority: 1 },
  });
  const vapi = await prisma.site.create({
    data: { siteId: 'SITE-0006', customerId: def.id, name: 'Vapi Plant', address: 'GIDC, Vapi 396195', latitude: 20.3718, longitude: 72.9087, contactPerson: 'Anita Shah', contactNumber: '+91 99090 33445', workingHours: '09:00-18:00', priority: 2 },
  });

  // ── instruments ──────────────────────────────────────────────
  const instruments: any[] = [];
  const mkInstrument = async (i: number, siteId: number, customerId: number, type: string, model: string, serial: string, rangeMin: number, rangeMax: number, unit: string, interval: number, lastCalDaysAgo: number, procedure: string) => {
    const inst = await prisma.instrument.create({
      data: {
        instrumentId: `${type.slice(0, 4).toUpperCase()}-${String(i).padStart(3, '0')}`,
        assetId: `AST-${String(1000 + i)}`,
        customerId,
        siteId,
        instrumentType: type,
        manufacturer: type.includes('Temp') ? 'WIKA' : type.includes('Pressure') ? 'Rosemount' : 'Fluke',
        model,
        serialNumber: serial,
        rangeMin, rangeMax, unit,
        accuracy: type.includes('Temp') ? '±0.1°C' : '±0.05% FS',
        calibrationIntervalMonths: interval,
        lastCalibrationDate: daysFromNow(-lastCalDaysAgo),
        nextCalibrationDueDate: monthsFromNow(interval - lastCalDaysAgo / 30),
        calibrationProcedure: procedure,
      },
    });
    instruments.push(inst);
    return inst;
  };

  let n = 1;
  const temp1 = await mkInstrument(n++, kolkata.id, abc.id, 'Temperature Sensor', 'WIKA TR10', 'T1001', -20, 150, '°C', 12, 10, 'PT100 Comparison');
  const temp2 = await mkInstrument(n++, kolkata.id, abc.id, 'Temperature Sensor', 'WIKA TR10', 'T1002', -20, 150, '°C', 12, 40, 'PT100 Comparison');
  const temp3 = await mkInstrument(n++, kolkata.id, abc.id, 'Temperature Indicator', 'OMEGA DP41', 'TI2001', 0, 200, '°C', 12, 5, 'Dry Block Comparison');
  const temp4 = await mkInstrument(n++, mumbai.id, abc.id, 'Temperature Sensor', 'WIKA TR24', 'T2001', 0, 250, '°C', 12, 100, 'PT100 Comparison');
  const temp5 = await mkInstrument(n++, mumbai.id, abc.id, 'Temperature Chamber', 'ESPEC SH-261', 'TC2002', -40, 150, '°C', 24, 300, 'Chamber Mapping');
  const temp6 = await mkInstrument(n++, bangalore.id, abc.id, 'Temperature Sensor', 'PT100 Class A', 'T3001', -50, 200, '°C', 12, 20, 'PT100 Comparison');
  const press1 = await mkInstrument(n++, kolkata.id, abc.id, 'Pressure Gauge', 'Ashcroft 1279', 'P1001', 0, 10, 'bar', 12, 15, 'Dead Weight Tester');
  const press2 = await mkInstrument(n++, chakan.id, xyz.id, 'Pressure Transmitter', 'Rosemount 3051', 'PT4001', 0, 25, 'bar', 12, 8, 'Pressure Calibrator');
  const press3 = await mkInstrument(n++, jamshedpur.id, tata.id, 'Pressure Gauge', 'WIKA 232.50', 'P5001', 0, 100, 'bar', 12, 45, 'Dead Weight Tester');
  const elec1 = await mkInstrument(n++, kolkata.id, abc.id, 'Multimeter', 'Keysight 34461A', 'M1001', 0, 1000, 'V', 12, 3, 'Electrical Calibration');
  const elec2 = await mkInstrument(n++, chakan.id, xyz.id, 'Clamp Meter', 'Fluke 381', 'CM4002', 0, 1000, 'A', 12, 25, 'Electrical Calibration');
  const elec3 = await mkInstrument(n++, vapi.id, def.id, 'Insulation Tester', 'Megger MIT515', 'IT6001', 0, 10000, 'MΩ', 12, 60, 'Electrical Calibration');
  const temp7 = await mkInstrument(n++, vapi.id, def.id, 'Temperature Sensor', 'WIKA TR10', 'T6002', -20, 150, '°C', 12, 12, 'PT100 Comparison');

  // ── tool types & tools ───────────────────────────────────────
  const tempCalType = await prisma.toolType.create({ data: { name: 'Temperature Calibrator' } });
  const pressCalType = await prisma.toolType.create({ data: { name: 'Pressure Calibrator' } });
  const elecType = await prisma.toolType.create({ data: { name: 'Multimeter' } });
  const refType = await prisma.toolType.create({ data: { name: 'Reference PT100' } });
  const clampType = await prisma.toolType.create({ data: { name: 'Clamp Meter' } });
  const magType = await prisma.toolType.create({ data: { name: 'Magnetic Base' } });

  const fluke724 = await prisma.tool.create({
    data: {
      toolId: 'TOOL-001', assetNumber: 'AST-9001', toolTypeId: tempCalType.id, manufacturer: 'Fluke',
      model: 'Fluke 724', serialNumber: 'F724-8812', rangeMin: -10, rangeMax: 100, unit: 'mA', accuracy: '±0.02%',
      location: 'Kolkata HQ', status: ToolStatus.AVAILABLE, calibrationDate: daysFromNow(-30), calibrationDueDate: daysFromNow(335),
    },
  });
  const fluke729 = await prisma.tool.create({
    data: {
      toolId: 'TOOL-002', assetNumber: 'AST-9002', toolTypeId: tempCalType.id, manufacturer: 'Fluke',
      model: 'Fluke 729', serialNumber: 'F729-1120', rangeMin: -10, rangeMax: 100, unit: 'mA', accuracy: '±0.02%',
      location: 'Kolkata HQ', status: ToolStatus.EXPIRED, calibrationDate: daysFromNow(-400), calibrationDueDate: daysFromNow(-35),
      notes: 'Calibration certificate expired on ' + daysFromNow(-35).toISOString().slice(0, 10) + ' — must be re-calibrated before use',
    },
  });
  const fluke87v = await prisma.tool.create({
    data: {
      toolId: 'TOOL-003', assetNumber: 'AST-9003', toolTypeId: elecType.id, manufacturer: 'Fluke',
      model: 'Fluke 87V', serialNumber: 'F87V-5543', rangeMin: 0, rangeMax: 1000, unit: 'V', accuracy: '±0.05%',
      location: 'Kolkata HQ', status: ToolStatus.AVAILABLE, calibrationDate: daysFromNow(-60), calibrationDueDate: daysFromNow(305),
    },
  });
  const pt100 = await prisma.tool.create({
    data: {
      toolId: 'TOOL-004', assetNumber: 'AST-9004', toolTypeId: refType.id, manufacturer: 'Fluke',
      model: 'Reference PT100', serialNumber: 'PT100-9911', rangeMin: -50, rangeMax: 300, unit: '°C', accuracy: '±0.03°C',
      location: 'Mumbai Branch', status: ToolStatus.AVAILABLE, calibrationDate: daysFromNow(-20), calibrationDueDate: daysFromNow(345),
    },
  });
  const druck = await prisma.tool.create({
    data: {
      toolId: 'TOOL-005', assetNumber: 'AST-9005', toolTypeId: pressCalType.id, manufacturer: 'GE Druck',
      model: 'Druck DPI 620', serialNumber: 'DPI620-3344', rangeMin: 0, rangeMax: 400, unit: 'bar', accuracy: '±0.025% FS',
      location: 'Kolkata HQ', status: ToolStatus.AVAILABLE, calibrationDate: daysFromNow(-10), calibrationDueDate: daysFromNow(355),
    },
  });
  const clamp = await prisma.tool.create({
    data: {
      toolId: 'TOOL-006', assetNumber: 'AST-9006', toolTypeId: clampType.id, manufacturer: 'Fluke',
      model: 'Fluke 381', serialNumber: 'F381-7732', rangeMin: 0, rangeMax: 1000, unit: 'A', accuracy: '±0.5%',
      location: 'Kolkata HQ', status: ToolStatus.AVAILABLE, calibrationDate: daysFromNow(-90), calibrationDueDate: daysFromNow(275),
    },
  });

  // ── engineers ────────────────────────────────────────────────
  const rahulUser = await prisma.user.create({ data: { name: 'Rahul Sharma', email: 'rahul@calibpro.com', passwordHash: hash('engineer123'), role: Role.SERVICE_ENGINEER } });
  const amitUser = await prisma.user.create({ data: { name: 'Amit Verma', email: 'amit@calibpro.com', passwordHash: hash('engineer123'), role: Role.SERVICE_ENGINEER } });

  const rahul = await prisma.engineer.create({
    data: {
      employeeId: 'ENG-001', userId: rahulUser.id, name: 'Rahul Sharma', phone: '+91 98111 22233', email: 'rahul@calibpro.com',
      branch: 'Kolkata', joiningDate: daysFromNow(-800), status: EngineerStatus.AVAILABLE, latitude: 22.5726, longitude: 88.3639, homeBase: 'Kolkata HQ',
      skills: {
        create: [
          { skillId: rtd.id, level: SkillLevel.EXPERT, certified: true, expiryDate: monthsFromNow(6) },
          { skillId: tc.id, level: SkillLevel.EXPERT, certified: true, expiryDate: monthsFromNow(6) },
          { skillId: tempInd.id, level: SkillLevel.INTERMEDIATE, certified: true },
          { skillId: pg.id, level: SkillLevel.INTERMEDIATE, certified: false },
          { skillId: mm.id, level: SkillLevel.BEGINNER, certified: false },
        ],
      },
    },
  });
  const amit = await prisma.engineer.create({
    data: {
      employeeId: 'ENG-002', userId: amitUser.id, name: 'Amit Verma', phone: '+91 98122 33445', email: 'amit@calibpro.com',
      branch: 'Mumbai', joiningDate: daysFromNow(-600), status: EngineerStatus.AVAILABLE, latitude: 19.076, longitude: 72.8777, homeBase: 'Mumbai Branch',
      skills: {
        create: [
          { skillId: pg.id, level: SkillLevel.EXPERT, certified: true, expiryDate: monthsFromNow(9) },
          { skillId: pt.id, level: SkillLevel.EXPERT, certified: true },
          { skillId: pc.id, level: SkillLevel.INTERMEDIATE, certified: true },
          { skillId: mm.id, level: SkillLevel.INTERMEDIATE, certified: true },
          { skillId: cm.id, level: SkillLevel.INTERMEDIATE, certified: false },
        ],
      },
    },
  });
  const suman = await prisma.engineer.create({
    data: {
      employeeId: 'ENG-003', name: 'Suman Ghosh', phone: '+91 98133 44556', email: 'suman@calibpro.com',
      branch: 'Kolkata', joiningDate: daysFromNow(-400), status: EngineerStatus.AVAILABLE, latitude: 22.5626, longitude: 88.3639, homeBase: 'Kolkata HQ',
      skills: {
        create: [
          { skillId: pg.id, level: SkillLevel.INTERMEDIATE, certified: true },
          { skillId: mm.id, level: SkillLevel.INTERMEDIATE, certified: true },
          { skillId: it.id, level: SkillLevel.INTERMEDIATE, certified: true },
          { skillId: cm.id, level: SkillLevel.BEGINNER, certified: false },
        ],
      },
    },
  });
  const priya = await prisma.engineer.create({
    data: {
      employeeId: 'ENG-004', name: 'Priya Nair', phone: '+91 98144 55667', email: 'priya@calibpro.com',
      branch: 'Bangalore', joiningDate: daysFromNow(-300), status: EngineerStatus.AVAILABLE, latitude: 12.9716, longitude: 77.5946, homeBase: 'Bangalore Branch',
      skills: {
        create: [
          { skillId: rtd.id, level: SkillLevel.EXPERT, certified: true, expiryDate: monthsFromNow(12) },
          { skillId: tc.id, level: SkillLevel.INTERMEDIATE, certified: true },
          { skillId: tempInd.id, level: SkillLevel.EXPERT, certified: true },
        ],
      },
    },
  });

  // ── calibration procedures ───────────────────────────────────
  await prisma.calibrationProcedure.createMany({
    data: [
      { instrumentType: 'Temperature Sensor', name: 'PT100 Comparison', testPoints: JSON.stringify([0, 50, 100]), tolerance: '±0.5', steps: 'Compare DUT against reference PT100 at each test point in a dry-block' },
      { instrumentType: 'Temperature Indicator', name: 'Dry Block Comparison', testPoints: JSON.stringify([0, 100, 200]), tolerance: '±1.0', steps: 'Insert probe, compare against reference thermometer' },
      { instrumentType: 'Pressure Gauge', name: 'Dead Weight Tester', testPoints: JSON.stringify([0, 25, 50, 75, 100]), tolerance: '±0.5', steps: 'Apply reference pressure using dead weight tester, record DUT reading' },
      { instrumentType: 'Pressure Transmitter', name: 'Pressure Calibrator', testPoints: JSON.stringify([0, 6.25, 12.5, 18.75, 25]), tolerance: '±0.5', steps: 'Apply pressure via calibrator, read mA output' },
      { instrumentType: 'Multimeter', name: 'Electrical Calibration', testPoints: JSON.stringify([0, 100, 500, 1000]), tolerance: '±0.5', steps: 'Apply reference voltage, record DUT reading' },
      { instrumentType: 'Clamp Meter', name: 'Electrical Calibration', testPoints: JSON.stringify([0, 200, 500, 1000]), tolerance: '±1.0', steps: 'Apply reference current through loop' },
      { instrumentType: 'Insulation Tester', name: 'Insulation Test', testPoints: JSON.stringify([250, 500, 1000]), tolerance: '±5.0', steps: 'Test insulation resistance at each voltage' },
      { instrumentType: 'Temperature Chamber', name: 'Chamber Mapping', testPoints: JSON.stringify([-40, 0, 50, 100, 150]), tolerance: '±2.0', steps: 'Map chamber uniformity at each set point' },
    ],
  });

  // ── jobs ─────────────────────────────────────────────────────
  const jc = (job: any, status: JobStatus, engineerId?: number, from?: JobStatus) => ({
    job,
    status,
    engineerId,
    history: [{ from: from ?? 'NEW', to: status, note: 'Seeded workflow progression' }],
  });

  const mkJob = async (i: number, customerId: number, siteId: number, jobType: JobType, status: JobStatus, engineerId: number | undefined, instrumentIds: number[], priority: string, scheduledDays: number, requiredSkills: string[], requiredToolTypes: string[], slaHours?: number) => {
    const scheduledDate = daysFromNow(scheduledDays);
    const startTime = new Date(scheduledDate); startTime.setHours(10, 0, 0, 0);
    const endTime = new Date(scheduledDate); endTime.setHours(12, 0, 0, 0);
    const job = await prisma.serviceJob.create({
      data: {
        jobNumber: `JOB-2026-${String(i).padStart(4, '0')}`,
        customerId, siteId, jobType, priority,
        slaHours,
        requestedDate: daysFromNow(scheduledDays - 2),
        scheduledDate, startTime, endTime,
        requiredSkills: JSON.stringify(requiredSkills),
        requiredToolTypes: JSON.stringify(requiredToolTypes),
        status,
        engineerId,
        raisedById: admin.id,
        notes: `Seeded ${jobType.toLowerCase().replaceAll('_', ' ')} job`,
        items: { create: instrumentIds.map((instrumentId) => ({ instrumentId })) },
      },
    });
    await prisma.jobStatusHistory.create({ data: { jobId: job.id, to: JobStatus.NEW, changedBy: admin.id, note: 'Job created (seed)' } });
    if (status !== JobStatus.NEW) {
      await prisma.jobStatusHistory.create({ data: { jobId: job.id, from: JobStatus.NEW, to: status, changedBy: admin.id, note: 'Seeded status' } });
    }
    return job;
  };

  // Today's jobs (scheduledDays = 0)
  const todayJob1 = await mkJob(1, abc.id, kolkata.id, JobType.SCHEDULED_CALIBRATION, JobStatus.TOOLS_ASSIGNED, rahul.id, [temp1.id, temp2.id, temp3.id], 'HIGH', 0, ['RTD', 'Temperature Indicator'], ['Temperature Calibrator', 'Reference PT100'], 48);
  const todayJob2 = await mkJob(2, xyz.id, chakan.id, JobType.SCHEDULED_CALIBRATION, JobStatus.ENGINEER_ASSIGNED, amit.id, [press2.id, elec2.id], 'NORMAL', 0, ['Pressure Calibrator', 'Clamp Meter'], ['Pressure Calibrator', 'Clamp Meter'], 72);
  const todayJob3 = await mkJob(3, tata.id, jamshedpur.id, JobType.EMERGENCY_SERVICE, JobStatus.DISPATCHED, suman.id, [press3.id], 'CRITICAL', 0, ['Pressure Gauge'], ['Pressure Calibrator'], 24);
  const todayJob4 = await mkJob(4, abc.id, bangalore.id, JobType.SCHEDULED_CALIBRATION, JobStatus.IN_PROGRESS, priya.id, [temp6.id], 'HIGH', 0, ['RTD'], ['Temperature Calibrator', 'Reference PT100'], 48);

  // Upcoming
  await mkJob(5, abc.id, kolkata.id, JobType.SCHEDULED_CALIBRATION, JobStatus.ENGINEER_ASSIGNED, rahul.id, [press1.id], 'NORMAL', 1, ['Pressure Gauge'], ['Pressure Calibrator'], 72);
  await mkJob(6, abc.id, mumbai.id, JobType.SCHEDULED_CALIBRATION, JobStatus.READY_FOR_SCHEDULING, undefined, [temp4.id, temp5.id], 'NORMAL', 2, ['RTD'], ['Temperature Calibrator', 'Reference PT100'], 96);
  await mkJob(7, def.id, vapi.id, JobType.SCHEDULED_CALIBRATION, JobStatus.SCHEDULED, amit.id, [elec3.id, temp7.id], 'NORMAL', 3, ['Insulation Tester', 'RTD'], ['Multimeter', 'Temperature Calibrator'], 72);
  await mkJob(8, xyz.id, chakan.id, JobType.RECALIBRATION, JobStatus.READY_FOR_SCHEDULING, undefined, [elec2.id], 'NORMAL', 4, ['Clamp Meter'], ['Clamp Meter'], 96);
  await mkJob(9, tata.id, jamshedpur.id, JobType.SCHEDULED_CALIBRATION, JobStatus.NEW, undefined, [press3.id], 'LOW', 5, ['Pressure Gauge'], ['Pressure Calibrator'], 168);

  // In-flight & recent
  await mkJob(10, abc.id, kolkata.id, JobType.AMC_VISIT, JobStatus.CALIBRATION_COMPLETED, rahul.id, [elec1.id], 'HIGH', -1, ['Multimeter'], ['Multimeter'], 48);

  // Some readings/results on the in-progress job (todayJob4) for realism
  await prisma.calibrationReading.createMany({
    data: [
      { jobId: todayJob4.id, instrumentId: temp6.id, engineerId: priya.id, testPoint: 0, referenceValue: 0.02, dutValue: 0.11, error: 0.09, correction: -0.09, tolerance: 0.5, result: 'PASS', uncertainty: 0.05 },
      { jobId: todayJob4.id, instrumentId: temp6.id, engineerId: priya.id, testPoint: 50, referenceValue: 50.02, dutValue: 50.2, error: 0.18, correction: -0.18, tolerance: 0.5, result: 'PASS', uncertainty: 0.05 },
    ],
  });

  // ── availability slots for today + tomorrow ──────────────────
  const slotData: any[] = [];
  for (const eng of [rahul, amit, suman, priya]) {
    for (const offset of [0, 1]) {
      slotData.push({ engineerId: eng.id, date: daysFromNow(offset), from: '08:00', to: '18:00', status: 'AVAILABLE' });
    }
  }
  await prisma.engineerAvailability.createMany({ data: slotData });

  // ── a few notifications & audit entries for realism ──────────
  await prisma.notification.createMany({
    data: [
      { userId: manager.id, type: 'SCHEDULING_FAILED', title: 'Jobs awaiting scheduling', message: 'Job JOB-2026-0006 (Temperature Calibration, Mumbai Plant) is ready for scheduling but has no engineer. Run auto-assign.', read: false },
      { userId: manager.id, type: 'TOOL_EXPIRING', title: 'Expired tool in inventory', message: 'Fluke 729 calibration expired. It cannot be assigned to any job until re-calibrated.', read: false },
      { userId: rahulUser.id, type: 'JOB_ASSIGNED', title: 'New calibration job assigned', message: 'Job JOB-2026-0001 (Scheduled Calibration) at ABC Pharmaceuticals — Kolkata Plant.', read: false },
      { userId: amitUser.id, type: 'JOB_ASSIGNED', title: 'New calibration job assigned', message: 'Job JOB-2026-0002 (Scheduled Calibration) at XYZ Manufacturing — Chakan Plant.', read: false },
    ],
  });
  await prisma.auditLog.createMany({
    data: [
      { userId: admin.id, role: Role.ADMIN, entity: 'System', entityId: 'seed', action: 'SEED', note: 'Demo dataset loaded' },
      { userId: manager.id, role: Role.SERVICE_MANAGER, entity: 'Tool', entityId: 'TOOL-002', action: 'WARN_EXPIRED', note: 'Fluke 729 calibration expired — assignment blocked' },
    ],
  });

  console.log('✅ Seed complete!');
  console.log('   Login:  admin@calibpro.com / admin123');
  console.log('   Login:  manager@calibpro.com / manager123');
  console.log('   Login:  rahul@calibpro.com / engineer123');
  console.log(`   Instruments: ${instruments.length} | Customers: 4 | Sites: 6 | Engineers: 4 | Tools: 6 | Jobs: 10`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
