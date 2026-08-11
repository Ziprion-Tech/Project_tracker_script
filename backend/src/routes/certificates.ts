import { Router } from 'express';
import { z } from 'zod';
import fs from 'fs';
import { prisma } from '../lib/prisma.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler, badRequest, notFound } from '../lib/errors.js';
import { logAudit } from '../services/audit.js';
import { generateCertificatePdf, certDir } from '../services/certificates.js';
import { Role } from '@prisma/client';

const router = Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Number(req.query.pageSize) || 20);
    const status = String(req.query.status || '');
    const where: Record<string, unknown> = {};
    if (status) where.status = status;
    const [total, certificates] = await Promise.all([
      prisma.certificate.count({ where }),
      prisma.certificate.findMany({
        where,
        include: {
          customer: { select: { companyName: true } },
          instrument: { select: { instrumentId: true, instrumentType: true, model: true } },
          site: { select: { name: true } },
          engineer: { select: { name: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    res.json({ data: certificates, total, page, pageSize });
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const cert = await prisma.certificate.findUnique({
      where: { id: Number(req.params.id) },
      include: { customer: true, site: true, instrument: true, engineer: true, job: true },
    });
    if (!cert) throw notFound('Certificate not found.');
    res.json({ data: cert });
  }),
);

// Download the generated PDF (streams the stored file)
router.get(
  '/:id/download',
  asyncHandler(async (req, res) => {
    const cert = await prisma.certificate.findUnique({ where: { id: Number(req.params.id) } });
    if (!cert) throw notFound('Certificate not found.');
    const pdfPath = `${certDir}/${cert.certificateNumber}.pdf`;
    if (!fs.existsSync(pdfPath)) {
      // lazy-generate if the file is missing (e.g. after DB reseed)
      await generateCertificatePdf(cert.certificateNumber, cert.jobId, cert.instrumentId);
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${cert.certificateNumber}.pdf"`);
    fs.createReadStream(pdfPath).pipe(res);
  }),
);

// Approve a draft certificate
router.post(
  '/:id/approve',
  requireRole(Role.ADMIN, Role.SERVICE_MANAGER),
  asyncHandler(async (req, res) => {
    const cert = await prisma.certificate.findUnique({ where: { id: Number(req.params.id) } });
    if (!cert) throw notFound('Certificate not found.');
    if (cert.status !== 'DRAFT') throw badRequest('Only DRAFT certificates can be approved.');
    const updated = await prisma.certificate.update({
      where: { id: cert.id },
      data: { status: 'APPROVED', reviewerId: req.user!.id, issuedAt: new Date() },
    });
    await logAudit({ user: req.user, entity: 'Certificate', entityId: cert.certificateNumber, action: 'APPROVE', before: { status: cert.status }, after: { status: 'APPROVED' } });
    res.json({ data: updated });
  }),
);

// Manually generate a PDF for a certificate (regenerate)
router.post(
  '/:id/generate-pdf',
  requireRole(Role.ADMIN, Role.SERVICE_MANAGER),
  asyncHandler(async (req, res) => {
    const cert = await prisma.certificate.findUnique({ where: { id: Number(req.params.id) } });
    if (!cert) throw notFound('Certificate not found.');
    const pdfPath = await generateCertificatePdf(cert.certificateNumber, cert.jobId, cert.instrumentId);
    const updated = await prisma.certificate.update({
      where: { id: cert.id },
      data: { pdfPath, status: 'ISSUED' },
    });
    await logAudit({ user: req.user, entity: 'Certificate', entityId: cert.certificateNumber, action: 'GENERATE_PDF', after: { status: 'ISSUED' } });
    res.json({ data: updated });
  }),
);

export default router;
