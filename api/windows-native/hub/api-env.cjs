'use strict';
/**
 * HUB-NATIVE - the API's environment, taken from docker-compose.edge.yml.
 *
 * The compose file's `api.environment` block is the single source of truth for
 * what the hub API receives. At bundle-build time `extractApiEnv` copies that
 * block into api-env.json; at run time `resolveApiEnv` fills in the ${VAR} /
 * ${VAR:-default} references from .env.edge, exactly as compose would. So a
 * variable added to the compose file reaches the native hub with no extra work.
 *
 *   node api-env.cjs <docker-compose.edge.yml> <api-env.json>
 */
const fs = require('fs');

/** Pull [key, rawValue] pairs out of the `api:` service's `environment:` block. */
function extractApiEnv(composeText) {
  const lines = composeText.split(/\r?\n/);
  let i = lines.findIndex((l) => /^  api:\s*$/.test(l));
  if (i < 0) throw new Error('No `api:` service in the compose file');
  for (i++; i < lines.length; i++) {
    if (/^    environment:\s*$/.test(lines[i])) break;
    if (/^  \S/.test(lines[i])) throw new Error('The `api:` service has no environment block');
  }
  const pairs = [];
  for (i++; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(#.*)?$/.test(line)) continue;
    const m = /^      ([A-Za-z_][A-Za-z0-9_]*):\s*(.*?)\s*$/.exec(line);
    if (!m) {
      if (/^ {0,4}\S/.test(line)) break; // next key of the service / next service
      throw new Error(`Unexpected line in api.environment: ${line}`);
    }
    let value = m[2];
    const quoted = /^(['"])(.*)\1$/.exec(value);
    if (quoted) value = quoted[2];
    pairs.push([m[1], value]);
  }
  if (pairs.length === 0) throw new Error('api.environment is empty');
  return pairs;
}

/** Compose-style interpolation: ${VAR} and ${VAR:-default} (default when unset OR empty). */
function interpolate(raw, vars) {
  return raw.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)(?::-([^}]*))?\}/g, (_all, name, fallback) => {
    const value = vars[name];
    return value !== undefined && value !== '' ? value : fallback || '';
  });
}

function resolveApiEnv(pairs, vars) {
  const env = {};
  for (const [key, raw] of pairs) env[key] = interpolate(String(raw), vars);
  return env;
}

/** Parse a KEY=VALUE env file (comments, blank lines, optional quotes). */
function parseEnvFile(text) {
  const out = {};
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/.exec(line);
    if (!m) continue;
    let value = m[2].trim();
    const quoted = /^(['"])(.*)\1$/.exec(value);
    if (quoted) value = quoted[2];
    out[m[1]] = value;
  }
  return out;
}

module.exports = { extractApiEnv, interpolate, resolveApiEnv, parseEnvFile };

if (require.main === module) {
  const [composePath, outPath] = process.argv.slice(2);
  if (!composePath || !outPath) {
    console.error('usage: node api-env.cjs <docker-compose.edge.yml> <api-env.json>');
    process.exit(2);
  }
  const pairs = extractApiEnv(fs.readFileSync(composePath, 'utf8'));
  fs.writeFileSync(outPath, JSON.stringify(pairs, null, 2) + '\n');
  console.log(`wrote ${pairs.length} api env entries to ${outPath}`);
}
