// Reading and persisting saved jobs in a JSON file with serialized atomic writes.
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const DEFAULT_SAVED_JOBS_PATH = new URL("../saved-jobs.json", import.meta.url);

/**
 * Creates a file-backed store for saved jobs.
 * Serializes mutations to avoid read-modify-write races and writes via temp file + rename.
 */
export function createSavedJobsStore(filePath = DEFAULT_SAVED_JOBS_PATH) {
  let writeQueue = Promise.resolve();

  function enqueue(operation) {
    const next = writeQueue.then(operation, operation);
    writeQueue = next.catch(() => {});
    return next;
  }

  async function readAll() {
    try {
      const raw = await readFile(filePath, "utf8");
      if (!raw.trim()) {
        return [];
      }
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      if (err && err.code === "ENOENT") {
        return [];
      }
      throw err;
    }
  }

  async function writeAll(jobs) {
    const targetPath = filePath instanceof URL ? filePath.pathname : String(filePath);
    const parentDir = filePath instanceof URL ? new URL(".", filePath) : dirname(targetPath);
    await mkdir(parentDir, { recursive: true });

    const suffix = `.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`;
    const tempPath =
      filePath instanceof URL
        ? new URL(`${filePath.href}${suffix}`)
        : `${targetPath}${suffix}`;

    const payload = `${JSON.stringify(jobs, null, 2)}\n`;
    try {
      await writeFile(tempPath, payload, "utf8");
      await rename(tempPath, filePath);
    } catch (err) {
      await rm(tempPath, { force: true }).catch(() => {});
      throw err;
    }
  }

  async function list() {
    await writeQueue;
    return readAll();
  }

  function save(job) {
    return enqueue(async () => {
      const saved = await readAll();
      if (saved.some((item) => item.id === job.id)) {
        return { status: "duplicate", job: null };
      }
      const updated = [...saved, job];
      await writeAll(updated);
      return { status: "saved", job };
    });
  }

  function remove(jobId) {
    return enqueue(async () => {
      const saved = await readAll();
      const index = saved.findIndex((item) => item.id === jobId);
      if (index === -1) {
        return { status: "not_found", job: null };
      }
      const [removed] = saved.splice(index, 1);
      await writeAll(saved);
      return { status: "removed", job: removed };
    });
  }

  return { list, save, remove };
}
