import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server.js";
import { createSavedJobsStore } from "../lib/savedJobs.js";

async function withTempDir(fn) {
  const dir = await mkdtemp(join(tmpdir(), "job-board-test-"));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function withServer(savedJobsPath, fn) {
  const app = createApp({ savedJobsPath });
  await new Promise((resolve) => app.listen(0, "127.0.0.1", resolve));
  const { port } = app.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    return await fn(baseUrl);
  } finally {
    await new Promise((resolve, reject) => app.close((err) => (err ? reject(err) : resolve())));
  }
}

test("handles missing and initially empty saved-jobs storage files", async () => {
  await withTempDir(async (dir) => {
    const missingPath = join(dir, "missing.json");
    await withServer(missingPath, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/saved`);
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), []);
    });

    const emptyPath = join(dir, "empty.json");
    await writeFile(emptyPath, "   \n", "utf8");
    await withServer(emptyPath, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/saved`);
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), []);
    });
  });
});

test("saves a valid job and retrieves saved jobs", async () => {
  await withTempDir(async (dir) => {
    const savedPath = join(dir, "saved-jobs.json");
    await withServer(savedPath, async (baseUrl) => {
      const postRes = await fetch(`${baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: "j2" }),
      });
      assert.equal(postRes.status, 201);
      const saved = await postRes.json();
      assert.equal(saved.id, "j2");
      assert.equal(saved.company, "Kite Learning");

      const getRes = await fetch(`${baseUrl}/api/saved`);
      assert.equal(getRes.status, 200);
      const list = await getRes.json();
      assert.equal(list.length, 1);
      assert.equal(list[0].id, "j2");
    });
  });
});

test("prevents duplicate saved jobs", async () => {
  await withTempDir(async (dir) => {
    const savedPath = join(dir, "saved-jobs.json");
    await withServer(savedPath, async (baseUrl) => {
      const first = await fetch(`${baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: "j1" }),
      });
      assert.equal(first.status, 201);

      const second = await fetch(`${baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: "j1" }),
      });
      assert.equal(second.status, 409);
      const errorBody = await second.json();
      assert.match(errorBody.error, /already saved/i);

      const listRes = await fetch(`${baseUrl}/api/saved`);
      const list = await listRes.json();
      assert.equal(list.length, 1);
    });
  });
});

test("removes a saved job and rejects unknown or unsaved IDs", async () => {
  await withTempDir(async (dir) => {
    const savedPath = join(dir, "saved-jobs.json");
    await withServer(savedPath, async (baseUrl) => {
      await fetch(`${baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: "j3" }),
      });

      const delOk = await fetch(`${baseUrl}/api/saved/j3`, { method: "DELETE" });
      assert.equal(delOk.status, 200);
      const delOkBody = await delOk.json();
      assert.equal(delOkBody.removed.id, "j3");

      const listAfter = await (await fetch(`${baseUrl}/api/saved`)).json();
      assert.deepEqual(listAfter, []);

      // Valid job ID that is not currently saved
      const delUnsaved = await fetch(`${baseUrl}/api/saved/j3`, { method: "DELETE" });
      assert.equal(delUnsaved.status, 404);
      assert.match((await delUnsaved.json()).error, /not saved/i);

      // Unknown job ID
      const delUnknown = await fetch(`${baseUrl}/api/saved/unknown-id`, { method: "DELETE" });
      assert.equal(delUnknown.status, 404);
      assert.match((await delUnknown.json()).error, /unknown job id/i);
    });
  });
});

test("returns clear errors for unknown job IDs and invalid POST payloads", async () => {
  await withTempDir(async (dir) => {
    const savedPath = join(dir, "saved-jobs.json");
    await withServer(savedPath, async (baseUrl) => {
      const unknownRes = await fetch(`${baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: "nonexistent" }),
      });
      assert.equal(unknownRes.status, 404);
      assert.match((await unknownRes.json()).error, /unknown job id/i);

      const missingIdRes = await fetch(`${baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      assert.equal(missingIdRes.status, 400);

      const badJsonRes = await fetch(`${baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{not-json",
      });
      assert.equal(badJsonRes.status, 400);
    });
  });
});

test("persists saved jobs across server restarts", async () => {
  await withTempDir(async (dir) => {
    const savedPath = join(dir, "nested", "saved-jobs.json");

    await withServer(savedPath, async (baseUrl) => {
      const res1 = await fetch(`${baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: "j4" }),
      });
      assert.equal(res1.status, 201);

      const res2 = await fetch(`${baseUrl}/api/saved`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jobId: "j6" }),
      });
      assert.equal(res2.status, 201);
    });

    // Start a fresh server instance reading the same file
    await withServer(savedPath, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/saved`);
      assert.equal(res.status, 200);
      const saved = await res.json();
      assert.deepEqual(
        saved.map((j) => j.id),
        ["j4", "j6"],
      );
    });

    const raw = await readFile(savedPath, "utf8");
    assert.equal(JSON.parse(raw).length, 2);
  });
});

test("serializes concurrent store writes without data corruption", async () => {
  await withTempDir(async (dir) => {
    const savedPath = join(dir, "concurrent.json");
    const store = createSavedJobsStore(savedPath);

    const results = await Promise.all([
      store.save({ id: "j1", title: "Job 1" }),
      store.save({ id: "j2", title: "Job 2" }),
      store.save({ id: "j3", title: "Job 3" }),
      store.save({ id: "j2", title: "Job 2" }),
    ]);

    assert.equal(results.filter((r) => r.status === "saved").length, 3);
    assert.equal(results.filter((r) => r.status === "duplicate").length, 1);

    const persisted = JSON.parse(await readFile(savedPath, "utf8"));
    assert.deepEqual(
      persisted.map((j) => j.id),
      ["j1", "j2", "j3"],
    );
  });
});
