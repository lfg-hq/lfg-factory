import { describe, it, expect } from 'bun:test';
import { copyFileSync, rmSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { uploadExcerpt, isQuotaError } from '../src/services/document-graph.ts';

// The graph worker retries; each retry used to re-parse every upload, which ran
// production out of memory daily. An unchanged upload must be parsed once.
describe('document graph upload reading', () => {
  it('parses an unchanged upload once and keeps only the excerpt', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'graph-'));
    const path = join(dir, 'notes.txt');
    writeFileSync(path, 'refund policy '.repeat(5000));
    const file = { id: 'u1', filePath: path, fileSize: 70000, uploadedAt: '2026-12-01', originalFilename: 'notes.txt', fileType: 'text/plain' };
    const first = await uploadExcerpt(file);
    expect(first.length).toBe(12000);
    rmSync(dir, { recursive: true });
    expect(await uploadExcerpt(file)).toBe(first);
  });

  it('reads a changed upload again', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'graph-'));
    const path = join(dir, 'notes.txt');
    writeFileSync(path, 'version two');
    const file = { id: 'u1', filePath: path, fileSize: 11, uploadedAt: '2026-12-02', originalFilename: 'notes.txt', fileType: 'text/plain' };
    expect(await uploadExcerpt(file)).toBe('version two');
    rmSync(dir, { recursive: true });
  });

  it('refuses files over the reading limit without reading them', async () => {
    const file = { id: 'u2', filePath: '/nonexistent', fileSize: 6 * 1024 * 1024, uploadedAt: 'x', originalFilename: 'big.docx', fileType: '' };
    await expect(uploadExcerpt(file)).rejects.toThrow('reading limit');
  });

  it('recognises quota errors so the worker waits an hour', () => {
    const limit = Object.assign(new Error('You have hit your usage limit'), { name: 'ChatGPTUsageLimit' });
    expect(isQuotaError(limit)).toBe(true);
    expect(isQuotaError(Object.assign(new Error('Too many'), { statusCode: 429 }))).toBe(true);
    expect(isQuotaError(new Error('Your credit balance is too low'))).toBe(true);
    expect(isQuotaError(new Error('socket hang up'))).toBe(false);
  });
});
