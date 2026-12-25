#!/usr/bin/env node
/**
 * RNF-08: busca la clave del proveedor (y otros secretos del .env) dentro de un artefacto
 * de release (APK, AAB, IPA o carpeta) y en los logs. Sale con código 1 si la encuentra.
 *
 *   FOOTBALL_DATA_TOKEN=... node scripts/scan-artifact.mjs ../app/build/app/outputs/bundle/release/app-release.aab
 *   node scripts/scan-artifact.mjs ./logs   (lee los valores de .env si existe)
 *
 * Los APK/AAB/IPA son ZIP: se buscan los bytes tal cual y además dentro de cada entrada
 * descomprimida (deflate), para no depender de que la cadena quede sin comprimir.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';

const SECRET_KEYS = ['FOOTBALL_DATA_TOKEN', 'SMTP_URL', 'SEED_PASSWORD'];

function loadSecrets() {
  const values = new Map();
  if (existsSync('.env')) {
    for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
      const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
      if (m && SECRET_KEYS.includes(m[1]) && m[2].length >= 8) values.set(m[1], m[2]);
    }
  }
  for (const k of SECRET_KEYS) if (process.env[k] && process.env[k].length >= 8) values.set(k, process.env[k]);
  return values;
}

function* zipEntries(buf) {
  let i = 0;
  while ((i = buf.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]), i)) !== -1) {
    const method = buf.readUInt16LE(i + 8);
    const compSize = buf.readUInt32LE(i + 18);
    const nameLen = buf.readUInt16LE(i + 26);
    const extraLen = buf.readUInt16LE(i + 28);
    const start = i + 30 + nameLen + extraLen;
    const name = buf.toString('utf8', i + 30, i + 30 + nameLen);
    const data = buf.subarray(start, start + compSize);
    try {
      yield { name, data: method === 8 ? inflateRawSync(data) : data };
    } catch {
      /* entrada no descomprimible: ya se buscó en bruto */
    }
    i = start;
  }
}

function files(target) {
  const st = statSync(target);
  if (st.isFile()) return [target];
  return readdirSync(target, { recursive: true })
    .map((f) => path.join(target, String(f)))
    .filter((f) => statSync(f).isFile());
}

const target = process.argv[2];
if (!target) {
  console.error('Uso: node scripts/scan-artifact.mjs <archivo-o-carpeta>');
  process.exit(2);
}
const secrets = loadSecrets();
if (secrets.size === 0) {
  console.error('No hay secretos que buscar: define FOOTBALL_DATA_TOKEN en el entorno o en .env');
  process.exit(2);
}

let found = 0;
for (const file of files(target)) {
  const buf = readFileSync(file);
  const blobs = [{ where: file, data: buf }];
  if (/\.(apk|aab|ipa|zip|jar)$/i.test(file)) for (const e of zipEntries(buf)) blobs.push({ where: `${file}!${e.name}`, data: e.data });
  for (const { where, data } of blobs) {
    for (const [key, value] of secrets) {
      if (data.includes(Buffer.from(value)) || data.includes(Buffer.from(value, 'utf16le'))) {
        console.error(`✗ ${key} aparece en ${where}`);
        found++;
      }
    }
  }
}
if (found) process.exit(1);
console.log(`✓ Ningún secreto (${[...secrets.keys()].join(', ')}) en ${target}`);
