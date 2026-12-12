import { DESIGN_ENGINE_VERSION, evaluateDesign, type DesignLink } from '../../../../lib/designEngine.ts';
import { isAllowedOriginForHosts } from '../../../../lib/originPolicy.ts';
import { getClientIp, rateLimit } from '../../../../lib/rateLimit.ts';
import { readTextWithLimit } from '../../../../lib/requestBody.ts';
import { getSiteUrl } from '../../../../lib/site.ts';

const MAX_BATCH_BYTES = 32 * 1024;
const MAX_CASES = 20;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isLink(value: unknown): value is DesignLink {
  return record(value) && Object.keys(value).length === 4 &&
    ['fromNode', 'outputId', 'toNode', 'inputId'].every((key) => typeof value[key] === 'string');
}

function problem(status: number, error: string, index?: number) {
  return Response.json({ error, index }, { status });
}

export async function POST(request: Request) {
  if (!isAllowedOriginForHosts(request.headers.get('origin'), request.url, getSiteUrl())) {
    return problem(403, 'Origin denied.');
  }
  const limit = rateLimit(`design-evaluate:${getClientIp(request)}`, 60);
  if (!limit.ok) {
    return Response.json({ error: 'Request limit reached.' }, {
      status: 429, headers: { 'Retry-After': String(limit.retryAfterSeconds) },
    });
  }
  const contentType = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  if (contentType !== 'application/json') return problem(415, 'Send application/json.');
  const body = await readTextWithLimit(request, MAX_BATCH_BYTES);
  if (!body.ok) {
    return body.reason === 'too_large' ? problem(413, 'Batch exceeds 32 KiB.') : problem(400, 'Cannot read request body.');
  }

  let batch: unknown;
  try {
    batch = JSON.parse(body.text);
  } catch {
    return problem(400, 'Malformed JSON.');
  }
  if (!record(batch) || Object.keys(batch).length !== 2 || typeof batch.engineVersion !== 'string' ||
      !Array.isArray(batch.cases) || batch.cases.length < 1 || batch.cases.length > MAX_CASES) {
    return problem(400, 'Provide engineVersion and 1–20 cases.');
  }
  if (batch.engineVersion !== DESIGN_ENGINE_VERSION) {
    return problem(409, `Unsupported engine version. This deployment supports ${DESIGN_ENGINE_VERSION}.`);
  }

  const ids = new Set<string>();
  const results = [];
  for (const [index, item] of batch.cases.entries()) {
    if (!record(item) || Object.keys(item).some((key) => !['id', 'template', 'inputs', 'units', 'links'].includes(key)) ||
        typeof item.id !== 'string' || !/^[A-Za-z0-9_.-]{1,64}$/.test(item.id) || ids.has(item.id) ||
        (item.template !== 'rack' && item.template !== 'drive')) {
      return problem(422, 'Each case needs a unique ID, a supported template and only recognised keys.', index);
    }
    const { inputs, units = {}, links } = item;
    if (!record(inputs) || !Object.values(inputs).every(Number.isFinite) ||
        !record(units) || !Object.values(units).every((unit) => typeof unit === 'string' && unit.length <= 32) ||
        (links !== undefined && (!Array.isArray(links) || links.length > 16 || !links.every(isLink)))) {
      return problem(422, 'Provide numeric inputs, valid unit labels and complete link definitions.', index);
    }
    const result = evaluateDesign(item.template, inputs as Record<string, number>, units as Record<string, string>, links);
    if (result.status === 'invalid') return problem(422, result.reasons.join(' '), index);
    results.push({ id: item.id, ...result });
    ids.add(item.id);
  }
  return Response.json({ engineVersion: DESIGN_ENGINE_VERSION, results }, { headers: { 'Cache-Control': 'no-store' } });
}
