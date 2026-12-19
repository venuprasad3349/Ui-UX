import PDFDocument from 'pdfkit';

export function streamAuditReportPdf(res, audit, report) {
  const doc = new PDFDocument({ margin: 48, size: 'A4' });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="panna-design-report-${audit.id.slice(0, 8)}.pdf"`
  );

  doc.pipe(res);

  doc.fontSize(20).fillColor('#0f172a').text('Panna Design AI — UI/UX Evaluation Report');
  doc.moveDown(0.3);
  doc.fontSize(11).fillColor('#475569').text(`Audit: ${audit.title}`);
  doc.text(`Audit ID: ${audit.id}`);
  doc.text(`Generated: ${new Date(report.generatedAt || Date.now()).toLocaleString()}`);
  doc.moveDown(1);

  // Winner
  doc.fontSize(14).fillColor('#065f46').text(`1. Overall Winner: ${report.winnerDeveloper || 'N/A'}`);
  doc.moveDown(0.3);
  doc.fontSize(10).fillColor('#1e293b');
  for (const reason of report.winnerReasons || []) {
    doc.text(`• ${reason}`, { indent: 10 });
  }
  doc.moveDown(1);

  // Ranking table
  doc.fontSize(14).fillColor('#0f172a').text('2. Developer Ranking & Scores');
  doc.moveDown(0.4);
  doc.fontSize(10);
  for (const row of report.ranking || []) {
    const s = row.scores || {};
    const d = s.desktop || {};
    const m = s.mobile || {};
    const t = s.tablet || {};
    doc.text(
      `#${row.rank}  ${row.developerLabel} (Website ${row.slot}) — Overall: ${row.overall ?? 'Not Tested'}/100 | Desktop: ${d.score ?? 'Not Tested'}/100 | Tablet: ${t.score ?? 'Not Tested'}/100 | Mobile: ${m.score ?? 'Not Tested'}/100`
    );
    doc.fontSize(8.5).fillColor('#334155').text(
      `     Desktop (20/15/15/5/15/10/15/5): Visual ${d.visualDesign ?? '—'}, UX ${d.ux ?? '—'}, Layout ${d.layout ?? '—'}, Resp ${d.responsiveness ?? '—'}, Func ${d.functionality ?? '—'}, A11y ${d.accessibility ?? '—'}, Perf ${d.performance ?? '—'}, Stab ${d.stability ?? '—'}`
    );
    doc.fontSize(8.5).fillColor('#334155').text(
      `     Mobile  (15/20/10/20/15/10/5/5):  Visual ${m.visualDesign ?? '—'}, UX ${m.ux ?? '—'}, Layout ${m.layout ?? '—'}, Resp ${m.responsiveness ?? '—'}, Func ${m.functionality ?? '—'}, A11y ${m.accessibility ?? '—'}, Perf ${m.performance ?? '—'}, Stab ${m.stability ?? '—'}`
    );
    doc.fontSize(9.5).fillColor('#64748b').text(`     URL: ${row.url}`).fillColor('#1e293b');
    doc.moveDown(0.35);
  }
  doc.moveDown(0.7);

  // Per-site strengths, weaknesses & improvements
  doc.fontSize(14).fillColor('#0f172a').text('3. Detailed Strengths, Weaknesses & Improvements');
  doc.moveDown(0.4);
  for (const site of audit.sites || []) {
    doc.fontSize(12).fillColor('#0f172a').text(`Website ${site.slot}: ${site.developerLabel}`);
    doc.fontSize(9.5).fillColor('#475569').text(site.url);
    doc.moveDown(0.2);

    const ai = site.aiEvaluation || {};
    doc.fontSize(10).fillColor('#065f46').text('Strengths:');
    doc.fillColor('#1e293b');
    for (const st of ai.strengths || []) doc.text(`• ${st}`, { indent: 10 });

    doc.fillColor('#9f1239').text('Weaknesses:');
    doc.fillColor('#1e293b');
    for (const wk of ai.weaknesses || []) doc.text(`• ${wk}`, { indent: 10 });

    doc.fillColor('#3730a3').text('Improvement Suggestions:');
    doc.fillColor('#1e293b');
    for (const imp of ai.improvements || []) doc.text(`• ${imp}`, { indent: 10 });

    doc.moveDown(0.6);
  }

  // Final Recommendation
  doc.fontSize(14).fillColor('#0f172a').text('4. Final Recommendation');
  doc.moveDown(0.3);
  doc.fontSize(10).fillColor('#1e293b').text(report.finalRecommendation || '');

  doc.end();
}

