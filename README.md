# SSC mock test

Simple Node.js website for SSC mock tests with side ads, admin login, mock-file manager, and user book-request form.

## Features

- Site title: **SSC mock test**
- Center question area with left and right ad slots
- Home page for users to select question paper
- Sample test shows randomized question order and 10 questions per page
- Admin login and protected dashboard
- Admin mock-file management: upload (`.json`/`.html`), activate, rename, delete
- User book-request page
- Health endpoint: `/healthz`
- SEO basics: meta tags, keywords, canonical URLs, `robots.txt`, and `sitemap.xml`
- Hosting-ready security defaults

## Local setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create `.env`:

   ```bash
   copy .env.example .env
   ```

3. Start:

   ```bash
   npm start
   ```

4. Open:

   - `http://localhost:3000`
   - `http://localhost:3000/book-request`
   - `http://localhost:3000/admin/login`

## Environment variables

- `PORT` (default: `3000`)
- `NODE_ENV` (`production` on host)
- `BASE_URL` (example: `https://your-domain.com`)
- `ADSENSE_CLIENT_ID`
- `ADSENSE_LEFT_SLOT`
- `ADSENSE_RIGHT_SLOT`
- `ADMIN_USERNAME`
- `ADMIN_PASSWORD`
- `SESSION_SECRET` (use a long random value)
- `BOOK_REQUESTS_FILE` (example: `/var/data/book-requests.json` on host with persistent disk)
- `MOCK_TESTS_FILE` (example: `/var/data/mock-tests.json`)
- `MOCK_UPLOADS_DIR` (example: `/var/data/mock-uploads`)
- `MOCK_FILE_MAX_MB` (default: `5`)
- `GOOGLE_ADS_CUSTOMER_ID` (optional reference)

## Add mock questions

Edit `data/questions.js` using:

```js
{
  id: 1,
  question: "Your question text",
  options: ["Option 1", "Option 2", "Option 3", "Option 4"],
  answerIndex: 0
}
```

## Hosting notes

- Book requests and mock-file metadata are file-based. Use persistent storage in hosting.
- If storage is not persistent, uploaded mock files and request data will reset on restart.
- Admin login is rate-limited.
- In production, cookies are `secure` and `sameSite=lax`.

## Upload mock tests from admin

1. Open `/admin/login`.
2. In dashboard, upload your `.json` question file (recommended) or `.html` file.
3. Home page (`/`) will list all uploaded papers for users to choose.
4. Click `Set Active` to mark a featured paper badge on home.
5. Use `Rename` to change display name.
6. Use `Delete` to remove file and metadata.

## JSON paper format

Uploaded JSON should follow this structure:

```json
{
  "sourceFile": "original.pdf",
  "generatedAt": "2026-04-07T07:07:01.801Z",
  "questionCount": 2,
  "questions": [
    {
      "question": "Question text",
      "options": ["A) ...", "B) ...", "C) ...", "D) ..."],
      "answer": "Answer / explanation"
    }
  ]
}
```

The UI will automatically render 10 randomized questions per page for JSON papers.

## SEO

- Keywords are included for SSC, RRB, Banking, and TNPSC related searches.
- Sitemap URL: `/sitemap.xml`
- Robots file URL: `/robots.txt`
- Set `BASE_URL` correctly in production for canonical and sitemap links.

## Deploy on Cloudflare Pages (free)

The codebase now ships with a static build plus a lightweight Pages Function for book requests.

1. Build the static site (sets canonical links):

   ```bash
   BASE_URL=https://your-site.pages.dev npm run build
   ```

   The output goes to `dist/`.

2. Create a KV namespace for book requests (run once):

   ```bash
   npx wrangler kv:namespace create book_requests --preview
   npx wrangler kv:namespace create book_requests --env production
   ```

   Copy the IDs into `wrangler.toml` under `preview-book-requests-kv-id` and `prod-book-requests-kv-id`.

3. Publish to Cloudflare Pages (free):

   ```bash
   npx wrangler pages publish dist --project-name ssc-mock-test --branch production
   ```

4. In the Pages dashboard, set environment variables (used at build time):
   - `BASE_URL` (your final domain)
   - Optional ad keys: `ADSENSE_CLIENT_ID`, `ADSENSE_LEFT_SLOT`, `ADSENSE_RIGHT_SLOT`

Notes:
- Admin upload/dashboard is disabled in the static Pages build; update `data/mock-tests.json` and the files in `uploads/mock-tests/`, then rerun `npm run build` to add new papers.
- Book request submissions are stored in the `BOOK_REQUESTS` KV namespace via `/api/book-request`.

## Deploy on Render

This repo still includes `render.yaml` for a stateful Node/Express deploy.

## Deploy with Docker

Build:

```bash
docker build -t ssc-mock-test .
```

Run with persistent data volume:

```bash
docker run -d -p 3000:3000 --name ssc-mock-test ^
  -e NODE_ENV=production ^
  -e BOOK_REQUESTS_FILE=/var/data/book-requests.json ^
  -e MOCK_TESTS_FILE=/var/data/mock-tests.json ^
  -e MOCK_UPLOADS_DIR=/var/data/mock-uploads ^
  -e MOCK_FILE_MAX_MB=5 ^
  -e ADSENSE_CLIENT_ID=ca-pub-xxxx ^
  -e ADSENSE_LEFT_SLOT=1111111111 ^
  -e ADSENSE_RIGHT_SLOT=2222222222 ^
  -e ADMIN_USERNAME=admin ^
  -e ADMIN_PASSWORD=change_me ^
  -e SESSION_SECRET=change_me_long_random ^
  -v ssc_data:/var/data ^
  ssc-mock-test
```
