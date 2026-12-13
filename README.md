# Job Board Application

## 1. Project Overview

A lightweight Node.js job board application built on top of the starter project. It lists sample internship roles with live search and includes a persistent **Saved Jobs** feature so users can bookmark listings, view their saved jobs on the same page, and remove them when no longer needed.

## 2. Features Implemented

- **Job Listings & Search**: Displays jobs from `jobs.json` and filters by title, company, or location via `GET /api/jobs?q=`.
- **Save Jobs**: Each job listing has a **Save** button that persists the job via `POST /api/saved`, updates the UI immediately, and disables duplicate saving (**Saved** state).
- **Saved Jobs Section**: Dedicated section on the same page showing all saved jobs with a live count and a clear empty-state message when no jobs are saved.
- **Remove Saved Jobs**: Each saved job includes a **Remove** button calling `DELETE /api/saved/:jobId`, updating both the Saved Jobs section and the main listings immediately.
- **Persistent Server Storage**: Saved jobs are stored in `saved-jobs.json` on the server so they remain available across page refreshes and server restarts.

## 3. Technologies Used

- **Runtime**: Node.js (v20+, ES modules)
- **Backend**: Built-in `node:http`, `node:fs/promises`, `node:path`, and `node:url` (zero external runtime dependencies)
- **Frontend**: Vanilla HTML, CSS, and browser ES modules (`fetch` API and DOM manipulation)
- **Testing**: Node.js built-in test runner (`node:test`) and `node:assert/strict`

## 4. Project Structure

```text
job-board-starter/
├── lib/
│   ├── jobs.js            # Loads, searches, and looks up jobs from jobs.json
│   └── savedJobs.js       # File-backed store for persisting saved jobs safely
├── public/
│   ├── index.html         # Single-page UI and styles
│   └── app.js             # Frontend logic for job search, saving, and removing
├── test/
│   ├── jobs.test.js       # Unit tests for job loading, searching, and lookup
│   └── savedJobs.test.js  # Integration & persistence tests for saved jobs APIs
├── jobs.json              # Sample job listings dataset
├── saved-jobs.json        # Created automatically at runtime to store saved jobs (gitignored)
├── server.js              # HTTP server and JSON API endpoints
├── package.json           # Project scripts and Node engine configuration
├── .gitignore             # Excludes node_modules, runtime storage, and OS files
└── README.md              # Project documentation
```

## 5. Prerequisites

- **Node.js 20 or newer** (verified with Node v24.13.0)
- No external npm packages are required.

## 6. Installation and Setup

1. Clone the repository and open the project directory:
   ```bash
   git clone <repository-url>
   cd job-board-starter
   ```
2. Verify your Node.js version:
   ```bash
   node -v
   ```
3. (Optional) No `npm install` step is needed because the project uses only Node.js built-in modules.

## 7. Running the Application Locally

Start the server with:

```bash
npm start
```

Then open [http://localhost:3000](http://localhost:3000) in your browser. You can also set a custom port using the `PORT` environment variable.

## 8. Running the Tests

Run all unit and integration tests using Node's built-in test runner:

```bash
npm test
```

## 9. API Endpoint Documentation

### `GET /api/jobs`
Returns all jobs, optionally filtered by query string `q` (matches title, company, or location, case-insensitive).

- **Example**: `GET /api/jobs?q=remote`
- **Response (`200 OK`)**:
  ```json
  [
    {
      "id": "j1",
      "title": "Data Analyst Intern",
      "company": "Brightlane Retail",
      "location": "Remote",
      "stipend": 12000
    }
  ]
  ```

### `GET /api/saved`
Returns all currently saved jobs (or `[]` when none are saved).

- **Response (`200 OK`)**:
  ```json
  [
    {
      "id": "j2",
      "title": "Frontend Developer Intern",
      "company": "Kite Learning",
      "location": "Pune",
      "stipend": 15000
    }
  ]
  ```

### `POST /api/saved`
Saves a job by `jobId`.

- **Request Body**:
  ```json
  {
    "jobId": "j2"
  }
  ```
- **Responses**:
  - `201 Created`: Returns the saved job object.
  - `400 Bad Request`: `{ "error": "jobId must be a non-empty string" }` or `{ "error": "Invalid JSON body" }`
  - `404 Not Found`: `{ "error": "Unknown job ID: <jobId>" }`
  - `409 Conflict`: `{ "error": "Job is already saved" }`

### `DELETE /api/saved/:jobId`
Removes a saved job by ID.

- **Example**: `DELETE /api/saved/j2`
- **Responses**:
  - `200 OK`: `{ "removed": { "id": "j2", ... } }`
  - `404 Not Found`: `{ "error": "Unknown job ID: <jobId>" }` or `{ "error": "Job is not saved: <jobId>" }`

## 10. Key Technical Decision

**Serialized write queue with atomic temporary-file writes (`lib/savedJobs.js`)**: Instead of calling `fs.writeFile` directly on `saved-jobs.json` for every request, all mutations (`save` and `remove`) run through an in-process promise queue and write to a temporary file before renaming over `saved-jobs.json`. This prevents race conditions from concurrent requests (lost updates) and avoids leaving a half-written or corrupted JSON file if a write fails mid-operation, without introducing an external database or third-party dependencies.

## 11. Future Improvements

- Add multi-user support or browser session/account scoping instead of a single shared `saved-jobs.json` file.
- Store saved jobs in SQLite or PostgreSQL if concurrent multi-process scaling is needed.
- Add filtering/sorting options (e.g., by minimum stipend or location) and UI confirmation/undo for removals.

## 12. AI Assistance Disclosure

AI assistance was used during development to draft parts of the implementation, documentation, and test cases. All code, API error handling, file-persistence logic, UI behavior, and README documentation were reviewed, manually verified against the running local server (including page refresh and server restart persistence checks), and tested with `npm test` to confirm accuracy and reliability.
