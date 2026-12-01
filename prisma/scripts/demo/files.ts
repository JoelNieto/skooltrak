/**
 * Placeholder documents every demo hand-in points at. A few objects are uploaded once to R2 under
 * `demo/<org slug>/`, instead of one object per submission.
 */
import { DeleteObjectsCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { ORG_SLUG } from './fixtures';

const PLACEHOLDERS = [
  { name: 'tarea.pdf', title: 'Tarea entregada', lines: ['Documento de demostración de Skooltrak.', 'Este archivo reemplaza la entrega real de un estudiante ficticio.'] },
  { name: 'informe.pdf', title: 'Informe de investigación', lines: ['Documento de demostración de Skooltrak.', 'Introducción, desarrollo, conclusiones y fuentes.'] },
  { name: 'proyecto.pdf', title: 'Proyecto de grupo', lines: ['Documento de demostración de Skooltrak.', 'Integrantes, objetivo, materiales y resultados.'] },
];

/** A one-page PDF with a title and a few lines (Helvetica, WinAnsi text only). */
export function makePdf(title: string, lines: string[]): Buffer {
  const esc = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[\\()]/g, (c) => `\\${c}`);
  const text = [`BT /F1 22 Tf 72 720 Td (${esc(title)}) Tj ET`, ...lines.map((l, i) => `BT /F1 12 Tf 72 ${680 - i * 20} Td (${esc(l)}) Tj ET`)].join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out);
}

const prefix = `demo/${ORG_SLUG}/`;

function r2(): { client: S3Client; bucket: string } | null {
  const { CLOUDFLARE_R2_ENDPOINT: endpoint, CLOUDFLARE_R2_ACCESS_KEY_ID: accessKeyId, CLOUDFLARE_R2_SECRET_ACCESS_KEY: secretAccessKey, CLOUDFLARE_R2_BUCKET: bucket } = process.env;
  if (!endpoint || !accessKeyId || !secretAccessKey || !bucket) return null;
  return { client: new S3Client({ region: 'auto', endpoint, credentials: { accessKeyId, secretAccessKey }, forcePathStyle: true }), bucket };
}

export async function preparePlaceholders(): Promise<{ files: Array<{ key: string; name: string; mimeType: string; size: number }>; uploaded: boolean }> {
  const storage = r2();
  const files = [];
  for (const p of PLACEHOLDERS) {
    const body = makePdf(p.title, p.lines);
    const key = `${prefix}${p.name}`;
    if (storage) {
      await storage.client.send(new PutObjectCommand({ Bucket: storage.bucket, Key: key, Body: body, ContentType: 'application/pdf' }));
    }
    files.push({ key, name: p.name, mimeType: 'application/pdf', size: body.length });
  }
  return { files, uploaded: !!storage };
}

export async function removePlaceholders(): Promise<number> {
  const storage = r2();
  if (!storage) return 0;
  const listed = await storage.client.send(new ListObjectsV2Command({ Bucket: storage.bucket, Prefix: prefix }));
  const keys = (listed.Contents ?? []).map((o) => ({ Key: o.Key! }));
  if (keys.length) await storage.client.send(new DeleteObjectsCommand({ Bucket: storage.bucket, Delete: { Objects: keys } }));
  return keys.length;
}
