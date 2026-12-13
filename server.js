// A small job board: a JSON API and one page. Run with `npm start`.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { findJob, loadJobs, searchJobs } from "./lib/jobs.js";
import { createSavedJobsStore } from "./lib/savedJobs.js";

const PORT = Number(process.env.PORT ?? 3000);
const MAX_BODY_BYTES = 64 * 1024;

function sendJson(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

async function readJsonBody(req) {
  const chunks = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    totalBytes += chunk.length;
    if (totalBytes > MAX_BODY_BYTES) {
      const err = new Error("Request body too large");
      err.statusCode = 413;
      throw err;
    }
    chunks.push(chunk);
  }

  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) {
    const err = new Error("Request body must be valid JSON");
    err.statusCode = 400;
    throw err;
  }

  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error("Invalid JSON body");
    err.statusCode = 400;
    throw err;
  }
}

export function createApp(options = {}) {
  const { jobsPath, savedJobsPath } = options;
  const savedJobs = createSavedJobsStore(savedJobsPath);

  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");

      if (req.method === "GET" && url.pathname === "/api/jobs") {
        const jobs = await loadJobs(jobsPath);
        return sendJson(res, 200, searchJobs(jobs, url.searchParams.get("q")));
      }

      if (req.method === "GET" && url.pathname === "/api/saved") {
        const items = await savedJobs.list();
        return sendJson(res, 200, items);
      }

      if (req.method === "POST" && url.pathname === "/api/saved") {
        const body = await readJsonBody(req);
        if (!body || typeof body !== "object" || Array.isArray(body) || typeof body.jobId !== "string" || !body.jobId.trim()) {
          return sendJson(res, 400, { error: "jobId must be a non-empty string" });
        }

        const jobId = body.jobId.trim();
        const jobs = await loadJobs(jobsPath);
        const job = findJob(jobs, jobId);
        if (!job) {
          return sendJson(res, 404, { error: `Unknown job ID: ${jobId}` });
        }

        const result = await savedJobs.save(job);
        if (result.status === "duplicate") {
          return sendJson(res, 409, { error: "Job is already saved" });
        }

        return sendJson(res, 201, result.job);
      }

      const deleteMatch = req.method === "DELETE" ? url.pathname.match(/^\/api\/saved\/([^/]+)$/) : null;
      if (deleteMatch) {
        let jobId;
        try {
          jobId = decodeURIComponent(deleteMatch[1]).trim();
        } catch {
          return sendJson(res, 400, { error: "Invalid job ID" });
        }
        if (!jobId) {
          return sendJson(res, 400, { error: "Invalid job ID" });
        }

        const result = await savedJobs.remove(jobId);
        if (result.status === "removed") {
          return sendJson(res, 200, { removed: result.job });
        }

        const jobs = await loadJobs(jobsPath);
        const job = findJob(jobs, jobId);
        if (!job) {
          return sendJson(res, 404, { error: `Unknown job ID: ${jobId}` });
        }
        return sendJson(res, 404, { error: `Job is not saved: ${jobId}` });
      }

      if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/app.js")) {
        const file = url.pathname === "/" ? "index.html" : "app.js";
        const type = file.endsWith(".html") ? "text/html" : "text/javascript";
        const body = await readFile(new URL(`./public/${file}`, import.meta.url));
        res.writeHead(200, { "content-type": `${type}; charset=utf-8` });
        return res.end(body);
      }

      sendJson(res, 404, { error: "Not found" });
    } catch (err) {
      if (err && typeof err.statusCode === "number") {
        return sendJson(res, err.statusCode, { error: err.message });
      }
      console.error(err);
      sendJson(res, 500, { error: "Something went wrong" });
    }
  });
}

// Started directly (npm start), not imported by a test.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createApp().listen(PORT, () => console.log(`Job board on http://localhost:${PORT}`));
}
