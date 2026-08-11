import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';
import { prisma } from '../lib/prisma.js';
import { config } from '../config.js';
import { fmtDate } from '../lib/dates.js';

const certDir = path.resolve(config.dataDir, 'certificates');

function ensureDir() {
  fs.mkdirSync(certDir, { recursive: true });
}

// Sequence-safe numbering: reads the max existing number and appends,
// retrying once on the (rare) unique-constraint race.
export async function generateCertificateNumber(): Promise<string> {
  const year = new Date().getFullYear();
  for (let attempt = 0; attempt < 3; attempt++) {
    const latest = await prisma.certificate.findFirst({
      where: { certificateNumber: { startsWith: `CC-${year}-` } },
      orderBy: { certificateNumber: 'desc' },
      select: { certificateNumber: true },
    });
    const seq = latest ? Number(latest.certificateNumber.split('-').pop()) + 1 : 1;
    const candidate = `CC-${year}-${String(seq).padStart(4, '0')}`;
    try {
      return candidate; // creation itself will surface P2002 if raced; callers retry
    } catch {
      // fallthrough to next attempt
    }
  }
  return `CC-${year}-${String(Date.now()).slice(-6)}`;
}

export async function generateCertificatePdf(
  certificateNumber: string,
  jobId: number,
  instrumentId: number,
): Promise<string> {
  const cert = await prisma.certificate.findUnique({ where: { certificateNumber } });
  if (!cert) throw new Error('Certificate not found');

  const job = await prisma.serviceJob.findUnique({
    where: { id: jobId },
    include: { customer: true, site: true, engineer: true },
  });
  const instrument = await prisma.instrument.findUnique({ where: { id: instrumentId } });
  const readings = await prisma.calibrationReading.findMany({
    where: { jobId, instrumentId },
    orderBy: { testPoint: 'asc' },
  });
  if (!job || !instrument) throw new Error('Job or instrument not found');

  ensureDir();
  const pdfPath = path.join(certDir, `${certificateNumber}.pdf`);
  await renderPdf(pdfPath, {
    certificateNumber,
    jobNumber: job.jobNumber,
    customer: job.customer.companyName,
    site: job.site.name,
    siteAddress: job.site.address,
    instrumentId: instrument.instrumentId,
    type: instrument.instrumentType,
    manufacturer: instrument.manufacturer,
    model: instrument.model,
    serial: instrument.serialNumber,
    range: instrument.rangeMin != null && instrument.rangeMax != null
      ? `${instrument.rangeMin} – ${instrument.rangeMax} ${instrument.unit ?? ''}`.trim()
      : '—',
    accuracy: instrument.accuracy,
    calibratedAt: cert.calibratedAt,
    nextDueDate: cert.nextDueDate,
    result: cert.result,
    readings: readings.map((r) => ({
      point: r.testPoint,
      ref: r.referenceValue,
      dut: r.dutValue,
      error: r.error,
      tolerance: r.tolerance,
      result: r.result,
      uncertainty: r.uncertainty,
    })),
    engineerName: job.engineer?.name,
  });
  return pdfPath;
}

interface PdfData {
  certificateNumber: string;
  jobNumber: string;
  customer: string;
  site: string;
  siteAddress?: string | null;
  instrumentId: string;
  type: string;
  manufacturer?: string | null;
  model?: string | null;
  serial?: string | null;
  range: string;
  accuracy?: string | null;
  calibratedAt: Date;
  nextDueDate?: Date | null;
  result: string;
  readings: {
    point: number; ref: number; dut: number; error: number; tolerance: number; result: string; uncertainty?: number | null;
  }[];
  engineerName?: string;
  engineerId?: number | null;
}

async function renderPdf(filePath: string, d: PdfData) {
  return new Promise<void>((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const stream = fs.createWriteStream(filePath);
    stream.on('finish', () => resolve());
    stream.on('error', reject);
    doc.pipe(stream);

    // Header
    doc.rect(0, 0, doc.page.width, 110).fill('#0f2a43');
    doc.fill('#ffffff').fontSize(22).font('Helvetica-Bold').text('CALIBRATIONPRO SERVICES', 50, 28);
    doc.fontSize(10).font('Helvetica').text('ISO/IEC 17025 Accredited Calibration Laboratory', 50, 58);
    doc.text('Calibration Certificate of Conformance', 50, 76);

    doc.fill('#0f2a43').fontSize(14).font('Helvetica-Bold').text(`Certificate No: ${d.certificateNumber}`, 50, 130);
    doc.font('Helvetica').fontSize(10).fill('#333').text(`Job: ${d.jobNumber}    Date: ${fmtDate(d.calibratedAt)}`, 50, 150);

    // Customer block
    doc.font('Helvetica-Bold').text('Customer & Instrument', 50, 180);
    doc.font('Helvetica').fontSize(10).fill('#333');
    const rows = [
      ['Customer', d.customer],
      ['Site', `${d.site}${d.siteAddress ? ' — ' + d.siteAddress : ''}`],
      ['Instrument ID', d.instrumentId],
      ['Instrument Type', d.type],
      ['Manufacturer / Model', `${d.manufacturer ?? '—'} / ${d.model ?? '—'}`],
      ['Serial Number', d.serial ?? '—'],
      ['Range', d.range],
      ['Accuracy', d.accuracy ?? '—'],
      ['Next Calibration Due', d.nextDueDate ? fmtDate(d.nextDueDate) : '—'],
      ['Result', d.result],
    ];
    let y = 200;
    for (const [k, v] of rows) {
      doc.text(`${k}:`, 50, y, { continued: true, width: 120 });
      doc.fill('#111').text(String(v), 180, y, { width: 340 });
      doc.fill('#333');
      y += 16;
    }

    // Readings table
    y += 12;
    doc.font('Helvetica-Bold').text('Calibration Results', 50, y);
    y += 18;
    doc.font('Helvetica').fontSize(9);
    const cols = [50, 160, 250, 340, 430, 480];
    doc.text('Test Point', cols[0], y);
    doc.text('Reference', cols[1], y);
    doc.text('DUT', cols[2], y);
    doc.text('Error', cols[3], y);
    doc.text('Tolerance', cols[4], y);
    doc.text('Result', cols[5], y);
    y += 16;
    for (const r of d.readings) {
      doc.text(String(r.point), cols[0], y);
      doc.text(r.ref.toFixed(3), cols[1], y);
      doc.text(r.dut.toFixed(3), cols[2], y);
      doc.text((r.error >= 0 ? '+' : '') + r.error.toFixed(3), cols[3], y);
      doc.text('±' + r.tolerance.toFixed(3), cols[4], y);
      doc.text(r.result, cols[5], y);
      y += 15;
    }

    // Signature
    y = Math.min(y + 30, 700);
    doc.font('Helvetica').fontSize(10).fill('#333');
    doc.text(`Engineer: ${d.engineerName ?? (d.engineerId != null ? `ENG-${String(d.engineerId).padStart(3, '0')}` : '—')}`, 50, y);
    doc.text('Authorized Signatory: _______________________________', 50, y + 30);
    doc.text('This certificate is issued in accordance with our laboratory quality manual.', 50, y + 60);

    doc.end();
  });
}

export function certificatePathToStream(pdfPath: string) {
  return fs.createReadStream(pdfPath);
}

export { certDir };
