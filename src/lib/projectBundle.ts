import {
  COLLECTION_PREFIX,
  MAX_COLLECTION_REVIEWS,
  contentSha256,
  redactReview,
  replay,
  seal,
  type LocalReview,
  type Transfer,
} from './designReview.ts';
import {
  WORKSPACE_SCHEMA_VERSION,
  isWorkspaceDocument,
  mergeWorkspaceDocumentsWithResult,
  persistWorkspace,
  projectDocument,
  type WorkspaceDocument,
  type WorkspaceProject,
} from './workspace.ts';

export const MAX_BUNDLE_BYTES = 2_000_000;
export const BUNDLE_FORMAT = 'engcalc.project-bundle.v1';
const oversized = 'Bundle exceeds 2 MB. Choose fewer reviews or export them separately.';
const invalid = 'Invalid project bundle. Keep the original file for recovery.';
const bytes = (value: string) => new TextEncoder().encode(value).length;

function requireValid(check: unknown, message = invalid): asserts check {
  if (!check) throw new Error(message);
}

export function outsideParents(files: Transfer[]) {
  const ids = new Set(files.map(({ revision }) => revision.id));
  return [...new Set(files.map(({ revision }) => revision.parentId).filter((id) => id && !ids.has(id)))];
}

async function manifestFor(project: WorkspaceProject, reviews: Transfer[], omitted: number) {
  requireValid(project && isWorkspaceDocument(projectDocument(project)), 'Invalid project or workflow evidence.');
  requireValid(Number.isSafeInteger(omitted) && omitted >= 0);
  const parents = new Map(reviews.map(({ revision: r }) => [r.id, r.parentId]));
  requireValid(parents.size === reviews.length, 'Select only one copy of each review revision.');
  for (const id of parents.keys()) {
    const visited = new Set<string>();
    let cursor: string | undefined = id;
    while (cursor) {
      requireValid(!visited.has(cursor), 'A review links back to itself. Check the parent revisions.');
      visited.add(cursor);
      cursor = parents.get(cursor);
    }
  }
  return {
    schema: WORKSPACE_SCHEMA_VERSION,
    project: { id: project.id, bytes: bytes(JSON.stringify(project)), sha256: await contentSha256(project) },
    reviews: reviews.map((file) => ({
      id: file.revision.id,
      parentId: file.revision.parentId,
      bytes: bytes(JSON.stringify(file)),
      sha256: file.sha256,
    })),
    omitted,
    outsideParents: outsideParents(reviews),
  };
}

async function verifyReviews(files: unknown, redact = false) {
  requireValid(Array.isArray(files) && files.length <= MAX_COLLECTION_REVIEWS, 'Choose up to 32 reviews per bundle.');
  return Promise.all(files.map(async (file) => {
    const original = await replay(JSON.stringify(file));
    return redact ? seal(redactReview(original.revision)) : original;
  }));
}

export async function encodeProjectBundle(
  source: WorkspaceProject,
  selected: LocalReview[],
  omitted = 0,
  redact = false,
) {
  requireValid(selected.every((record) => record.projectId === source.id), 'Select reviews from this project only.');
  // Hash exactly the persisted project, without optional undefined JS properties.
  const raw = JSON.stringify(source);
  requireValid(bytes(raw) <= MAX_BUNDLE_BYTES, oversized);
  const project = JSON.parse(raw) as WorkspaceProject;
  const reviews = await verifyReviews(selected.map(({ file }) => file), redact);
  const manifest = await manifestFor(project, reviews, omitted);
  const text = JSON.stringify({ format: BUNDLE_FORMAT, manifest, sha256: await contentSha256(manifest), project, reviews });
  requireValid(bytes(text) <= MAX_BUNDLE_BYTES, oversized);
  return text;
}

export async function readProjectBundle(text: string) {
  requireValid(bytes(text) <= MAX_BUNDLE_BYTES, oversized);
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(invalid);
  }
  requireValid(data?.format === BUNDLE_FORMAT && data.manifest?.schema === WORKSPACE_SCHEMA_VERSION,
    'Unsupported bundle. Use Import copy for a workspace backup or keep the file for a compatible release.');
  requireValid(Object.keys(data).length === 5 && typeof data.sha256 === 'string');
  const reviews = await verifyReviews(data.reviews);
  const project = data.project as WorkspaceProject;
  const manifest = await manifestFor(project, reviews, data.manifest.omitted);
  requireValid(
    data.sha256 === await contentSha256(data.manifest) && data.sha256 === await contentSha256(manifest),
    'Bundle checksum mismatch. The project or review list changed after export.',
  );
  return { project, reviews, manifest };
}

export async function importProjectBundle(storage: Storage, current: WorkspaceDocument, text: string) {
  // Recheck the exact file at commit time, independently of the preview.
  const { project, reviews } = await readProjectBundle(text);
  const { document, importedCount } = mergeWorkspaceDocumentsWithResult(current, projectDocument(project));
  requireValid(importedCount === 1, 'This workspace has reached its 100-project limit.');
  const projectId = document.activeProjectId;
  const name = COLLECTION_PREFIX + projectId;
  const collection = reviews.map((file) => ({ file, key: crypto.randomUUID(), projectId }));
  const staged = collection.length ? JSON.stringify({ items: collection, sha256: await contentSha256(collection) }) : '';
  const commit = () => {
    // Stage all reviews under one fresh ID before publishing the project.
    // The workspace write is the only visibility switch in listReviews.
    requireValid(storage.getItem(name) === null, 'Project ID conflict. Retry the import.');
    if (staged) storage.setItem(name, staged);
    if (!persistWorkspace(storage, document, current)) {
      if (staged) storage.removeItem(name);
      throw new Error('The workspace changed or storage is full. Check your projects and retry the import.');
    }
    return document;
  };
  // Serialise simultaneous bundle imports from tabs on the same origin where supported.
  return typeof window !== 'undefined' && window.navigator?.locks
    ? window.navigator.locks.request('engcalc.import-project', async () => commit())
    : commit();
}
