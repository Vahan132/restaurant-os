'use strict';
/**
 * HUB-NATIVE - minimal zip extractor (no dependencies).
 *
 * The Windows hub bundle is shipped as plain .zip files. Old Windows 10 builds
 * have no tar.exe and PowerShell's Expand-Archive breaks on long paths, so the
 * installer and the updater extract with this instead (Node handles long paths).
 * Supports stored + deflated entries and zip64 (the app bundle can exceed 65535
 * files). Integrity is checked by the caller (sha256 of the whole zip).
 *
 *   node unzip.cjs <archive.zip> <destination-folder>
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SIG_EOCD = 0x06054b50;
const SIG_EOCD64 = 0x06064b50;
const SIG_EOCD64_LOCATOR = 0x07064b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_LOCAL = 0x04034b50;

function readAt(fd, length, position) {
  const buf = Buffer.alloc(length);
  let done = 0;
  while (done < length) {
    const n = fs.readSync(fd, buf, done, length - done, position + done);
    if (n === 0) throw new Error('Unexpected end of zip file');
    done += n;
  }
  return buf;
}

function findCentralDirectory(fd, size) {
  const tailLen = Math.min(size, 65557); // EOCD (22) + max comment (65535)
  const tail = readAt(fd, tailLen, size - tailLen);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tail.readUInt32LE(i) === SIG_EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Not a zip file (no end-of-central-directory record)');
  let count = tail.readUInt16LE(eocd + 10);
  let cdSize = tail.readUInt32LE(eocd + 12);
  let cdOffset = tail.readUInt32LE(eocd + 16);

  const eocdPos = size - tailLen + eocd;
  if (eocdPos >= 20) {
    const loc = readAt(fd, 20, eocdPos - 20);
    if (loc.readUInt32LE(0) === SIG_EOCD64_LOCATOR) {
      const eocd64Pos = Number(loc.readBigUInt64LE(8));
      const rec = readAt(fd, 56, eocd64Pos);
      if (rec.readUInt32LE(0) !== SIG_EOCD64) throw new Error('Corrupt zip64 record');
      count = Number(rec.readBigUInt64LE(32));
      cdSize = Number(rec.readBigUInt64LE(40));
      cdOffset = Number(rec.readBigUInt64LE(48));
    }
  }
  return { count, cdSize, cdOffset };
}

function readEntries(fd, size) {
  const { count, cdSize, cdOffset } = findCentralDirectory(fd, size);
  const cd = readAt(fd, cdSize, cdOffset);
  const entries = [];
  let p = 0;
  for (let i = 0; i < count; i++) {
    if (cd.readUInt32LE(p) !== SIG_CENTRAL) throw new Error('Corrupt zip central directory');
    const flags = cd.readUInt16LE(p + 8);
    const method = cd.readUInt16LE(p + 10);
    let compSize = cd.readUInt32LE(p + 20);
    let uncompSize = cd.readUInt32LE(p + 24);
    const nameLen = cd.readUInt16LE(p + 28);
    const extraLen = cd.readUInt16LE(p + 30);
    const commentLen = cd.readUInt16LE(p + 32);
    let offset = cd.readUInt32LE(p + 42);
    const name = cd.toString('utf8', p + 46, p + 46 + nameLen);
    // zip64 extended information: present fields follow in a fixed order.
    let e = p + 46 + nameLen;
    const extraEnd = e + extraLen;
    while (e + 4 <= extraEnd) {
      const id = cd.readUInt16LE(e);
      const len = cd.readUInt16LE(e + 2);
      if (id === 0x0001) {
        let q = e + 4;
        if (uncompSize === 0xffffffff) { uncompSize = Number(cd.readBigUInt64LE(q)); q += 8; }
        if (compSize === 0xffffffff) { compSize = Number(cd.readBigUInt64LE(q)); q += 8; }
        if (offset === 0xffffffff) { offset = Number(cd.readBigUInt64LE(q)); q += 8; }
      }
      e += 4 + len;
    }
    if (flags & 0x1) throw new Error(`Encrypted zip entries are not supported: ${name}`);
    entries.push({ name, method, compSize, uncompSize, offset });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

/** Resolve an entry name inside `dest`, refusing anything that would escape it. */
function safeTarget(dest, name) {
  const clean = name.replace(/\\/g, '/');
  if (clean.startsWith('/') || /^[A-Za-z]:/.test(clean) || clean.split('/').includes('..')) {
    throw new Error(`Unsafe path in zip: ${name}`);
  }
  const target = path.resolve(dest, clean);
  const root = path.resolve(dest);
  if (target !== root && !target.startsWith(root + path.sep)) {
    throw new Error(`Unsafe path in zip: ${name}`);
  }
  return target;
}

function inflateToFile(fd, entry, dataStart, target) {
  return new Promise((resolve, reject) => {
    const input = fs.createReadStream(null, {
      fd,
      autoClose: false,
      start: dataStart,
      end: dataStart + entry.compSize - 1,
    });
    const out = fs.createWriteStream(target);
    const fail = (err) => { out.destroy(); reject(err); };
    out.on('error', fail).on('close', resolve);
    input.on('error', fail);
    if (entry.method === 8) {
      const inflate = zlib.createInflateRaw();
      inflate.on('error', fail);
      input.pipe(inflate).pipe(out);
    } else {
      input.pipe(out);
    }
  });
}

/** Extract every entry of `zipPath` into `dest`. Returns the number of files written. */
async function extractZip(zipPath, dest) {
  const fd = fs.openSync(zipPath, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const entries = readEntries(fd, size);
    const madeDirs = new Set();
    const mkdir = (dir) => {
      if (!madeDirs.has(dir)) {
        fs.mkdirSync(dir, { recursive: true });
        madeDirs.add(dir);
      }
    };
    mkdir(path.resolve(dest));
    let files = 0;
    for (const entry of entries) {
      const target = safeTarget(dest, entry.name);
      if (/[\\/]$/.test(entry.name)) {
        mkdir(target);
        continue;
      }
      if (entry.method !== 0 && entry.method !== 8) {
        throw new Error(`Unsupported zip compression (${entry.method}) for ${entry.name}`);
      }
      mkdir(path.dirname(target));
      const local = readAt(fd, 30, entry.offset);
      if (local.readUInt32LE(0) !== SIG_LOCAL) throw new Error(`Corrupt zip entry: ${entry.name}`);
      const dataStart = entry.offset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28);
      if (entry.compSize === 0) {
        fs.writeFileSync(target, Buffer.alloc(0));
      } else if (entry.compSize <= 16 * 1024 * 1024) {
        const raw = readAt(fd, entry.compSize, dataStart);
        fs.writeFileSync(target, entry.method === 8 ? zlib.inflateRawSync(raw) : raw);
      } else {
        await inflateToFile(fd, entry, dataStart, target);
      }
      files++;
    }
    return files;
  } finally {
    fs.closeSync(fd);
  }
}

module.exports = { extractZip };

if (require.main === module) {
  const [zipPath, dest] = process.argv.slice(2);
  if (!zipPath || !dest) {
    console.error('usage: node unzip.cjs <archive.zip> <destination-folder>');
    process.exit(2);
  }
  extractZip(zipPath, dest).then(
    (n) => console.log(`extracted ${n} files`),
    (err) => { console.error(`unzip failed: ${err.message}`); process.exit(1); },
  );
}
