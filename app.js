require("dotenv").config();

const compression = require("compression");
const express = require("express");
const rateLimit = require("express-rate-limit");
const helmet = require("helmet");
const path = require("path");
const fs = require("fs");
const fsPromises = require("fs/promises");
const session = require("express-session");
const MemoryStore = require("memorystore")(session);
const multer = require("multer");
const questions = require("./data/questions");

const app = express();
const PORT = Number.parseInt(process.env.PORT || "3000", 10);
const SITE_NAME = "SSC mock test";
const IS_PRODUCTION = process.env.NODE_ENV === "production";
const SEO_KEYWORDS = [
  "SSC mock test",
  "SSC CGL mock test",
  "SSC CHSL mock test",
  "SSC MTS mock test",
  "SSC GD mock test",
  "RRB mock test",
  "RRB NTPC mock test",
  "RRB Group D mock test",
  "Banking mock test",
  "IBPS PO mock test",
  "IBPS Clerk mock test",
  "SBI PO mock test",
  "SBI Clerk mock test",
  "TNPSC mock test",
  "TNPSC Group 1 mock test",
  "TNPSC Group 2 mock test",
  "TNPSC Group 4 mock test",
  "government exam practice",
  "online competitive exam test"
];

const BOOK_REQUESTS_FILE = process.env.BOOK_REQUESTS_FILE
  ? path.resolve(process.env.BOOK_REQUESTS_FILE)
  : path.join(__dirname, "data", "book-requests.json");
const MOCK_TESTS_FILE = process.env.MOCK_TESTS_FILE
  ? path.resolve(process.env.MOCK_TESTS_FILE)
  : path.join(__dirname, "data", "mock-tests.json");
const MOCK_UPLOADS_DIR = process.env.MOCK_UPLOADS_DIR
  ? path.resolve(process.env.MOCK_UPLOADS_DIR)
  : path.join(__dirname, "uploads", "mock-tests");
const parsedMaxMb = Number.parseInt(process.env.MOCK_FILE_MAX_MB || "5", 10);
const MOCK_FILE_MAX_BYTES = (Number.isNaN(parsedMaxMb) ? 5 : parsedMaxMb) * 1024 * 1024;

if (!process.env.SESSION_SECRET && IS_PRODUCTION) {
  console.warn(
    "SESSION_SECRET is not set. Set a strong secret before production deployment."
  );
}

function ensureDirectory(targetDirectory) {
  if (!fs.existsSync(targetDirectory)) {
    fs.mkdirSync(targetDirectory, { recursive: true });
  }
}

function ensureJsonArrayFile(filePath) {
  ensureDirectory(path.dirname(filePath));

  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, "[]\n", "utf8");
  }
}

ensureDirectory(MOCK_UPLOADS_DIR);
ensureJsonArrayFile(BOOK_REQUESTS_FILE);
ensureJsonArrayFile(MOCK_TESTS_FILE);

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.set("trust proxy", 1);
app.disable("x-powered-by");

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false
  })
);
app.use(compression());
app.use(
  express.static(path.join(__dirname, "public"), {
    maxAge: IS_PRODUCTION ? "7d" : 0
  })
);
app.use(express.urlencoded({ extended: true, limit: "100kb" }));
app.use(
  session({
    name: "ssc.sid",
    secret: process.env.SESSION_SECRET || "ssc-mock-test-session-secret",
    resave: false,
    saveUninitialized: false,
    store: new MemoryStore({
      checkPeriod: 24 * 60 * 60 * 1000
    }),
    proxy: IS_PRODUCTION,
    cookie: {
      httpOnly: true,
      secure: IS_PRODUCTION,
      sameSite: "lax",
      maxAge: 1000 * 60 * 60 * 8
    }
  })
);

const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: "Too many login attempts. Please try again after 15 minutes."
});

const uploadMockFile = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, callback) => {
      callback(null, MOCK_UPLOADS_DIR);
    },
    filename: (_req, file, callback) => {
      callback(null, buildStoredMockFileName(file.originalname));
    }
  }),
  limits: { fileSize: MOCK_FILE_MAX_BYTES },
  fileFilter: (_req, file, callback) => {
    const extension = path.extname(file.originalname || "").toLowerCase();
    if (extension === ".html" || extension === ".htm" || extension === ".json") {
      callback(null, true);
      return;
    }

    callback(new Error("Only .html or .json mock test files are allowed."));
  }
}).single("mockFile");

function sanitizeText(value, maxLength) {
  return String(value || "")
    .trim()
    .slice(0, maxLength);
}

function getBaseUrl(req) {
  const configured = String(process.env.BASE_URL || "").trim().replace(/\/+$/, "");
  if (configured) {
    return configured;
  }

  return `${req.protocol}://${req.get("host")}`;
}

function buildSeo(req, options) {
  const seoOptions = options || {};
  const baseUrl = getBaseUrl(req);
  const pathName = seoOptions.path || req.path || "/";
  const canonicalUrl = new URL(pathName, `${baseUrl}/`).toString();
  const keywords = Array.from(new Set([...(seoOptions.keywords || []), ...SEO_KEYWORDS])).join(
    ", "
  );

  return {
    title:
      seoOptions.title ||
      `${SITE_NAME} | SSC, RRB, Banking, TNPSC Mock Tests`,
    description:
      seoOptions.description ||
      "Practice SSC, RRB, Banking and TNPSC mock tests online with updated question papers and random question order.",
    keywords,
    robots:
      seoOptions.index === false
        ? "noindex, nofollow"
        : "index, follow, max-image-preview:large",
    canonicalUrl,
    ogType: seoOptions.ogType || "website"
  };
}

function escapeXml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function cleanExtractedText(value) {
  return String(value || "")
    .replace(/\u00a0/g, " ")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\u00e2\u20ac\u2122|\u00e2\u20ac\u02dc/g, "'")
    .replace(/\u00e2\u20ac\u0153|\u00e2\u20ac\u009d/g, '"')
    .replace(/\u00e2\u20ac\u201c|\u00e2\u20ac\u201d/g, "-")
    .replace(/\u00e2\u20ac\u00a6/g, "...")
    .replace(/\u00c2/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function stripLeadingOptionMarker(value) {
  return cleanExtractedText(value)
    .replace(/^\s*[\(\[]?\s*(?:option\s*)?([a-z]|\d+)\s*[\)\].:-]\s*/i, "")
    .trim();
}

function normalizeForAnswerMatch(value) {
  return stripLeadingOptionMarker(value)
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function inferCorrectOptionIndex(record, options, answerText) {
  if (!Array.isArray(options) || !options.length) {
    return -1;
  }

  const directIndex = Number.parseInt(
    record.correctOptionIndex ??
      record.correctIndex ??
      record.answerIndex ??
      record.correctOptionNumber,
    10
  );

  if (!Number.isNaN(directIndex)) {
    if (directIndex >= 0 && directIndex < options.length) {
      return directIndex;
    }

    if (directIndex >= 1 && directIndex <= options.length) {
      return directIndex - 1;
    }
  }

  const rawAnswerText = cleanExtractedText(answerText);
  if (!rawAnswerText) {
    return -1;
  }

  const optionTexts = options.map((option) => stripLeadingOptionMarker(option));
  const normalizedAnswer = normalizeForAnswerMatch(rawAnswerText);
  const normalizedOptions = optionTexts.map((option) => normalizeForAnswerMatch(option));

  const exactMatchIndex = normalizedOptions.findIndex((option) => option === normalizedAnswer);
  if (exactMatchIndex >= 0) {
    return exactMatchIndex;
  }

  const prefixedOptionMatch = rawAnswerText.match(
    /^\s*[\(\[]?\s*(?:option\s*)?([a-z])\s*[\)\].:-]?\s*/i
  );
  if (prefixedOptionMatch) {
    const optionIndex = prefixedOptionMatch[1].toLowerCase().charCodeAt(0) - 97;
    if (optionIndex >= 0 && optionIndex < options.length) {
      return optionIndex;
    }
  }

  if (normalizedAnswer.length >= 3) {
    const fuzzyMatchIndex = normalizedOptions.findIndex(
      (option) => option.includes(normalizedAnswer) || normalizedAnswer.includes(option)
    );
    if (fuzzyMatchIndex >= 0) {
      return fuzzyMatchIndex;
    }
  }

  return -1;
}

function slugifyName(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function createId() {
  return `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
}

function buildStoredMockFileName(originalName) {
  const rawExt = path.extname(originalName || "").toLowerCase();
  const extension =
    rawExt === ".json" || rawExt === ".htm" || rawExt === ".html" ? rawExt : ".html";
  const baseName = path.basename(originalName || "mock-test", rawExt);
  const slug = slugifyName(baseName) || "mock-test";
  return `${Date.now()}-${slug}${extension}`;
}

function getMockFileTypeFromName(fileName) {
  const extension = path.extname(fileName || "").toLowerCase();
  if (extension === ".json") {
    return "json";
  }
  return "html";
}

function getAdsConfig() {
  return {
    clientId: process.env.ADSENSE_CLIENT_ID || "",
    leftSlot: process.env.ADSENSE_LEFT_SLOT || "",
    rightSlot: process.env.ADSENSE_RIGHT_SLOT || ""
  };
}

function getDefaultBookForm() {
  return {
    fullName: "",
    email: "",
    phone: "",
    bookTitle: "",
    details: ""
  };
}

function buildDashboardRedirect(type, message) {
  const safeType = type === "error" ? "error" : "success";
  const safeMessage = sanitizeText(message, 220);
  return `/admin/dashboard?type=${safeType}&message=${encodeURIComponent(
    safeMessage
  )}`;
}

function resolveStoredMockFile(storedFileName) {
  const safeFileName = path.basename(storedFileName || "");
  if (!safeFileName || safeFileName === "." || safeFileName === "..") {
    return null;
  }

  const absoluteUploadDir = path.resolve(MOCK_UPLOADS_DIR);
  const absoluteFile = path.resolve(absoluteUploadDir, safeFileName);

  if (
    absoluteFile !== absoluteUploadDir &&
    !absoluteFile.startsWith(`${absoluteUploadDir}${path.sep}`)
  ) {
    return null;
  }

  return absoluteFile;
}

function isMockFileAvailable(mockTest) {
  const filePath = resolveStoredMockFile(mockTest.storedFileName);
  if (!filePath || !fs.existsSync(filePath)) {
    return false;
  }

  try {
    return fs.statSync(filePath).isFile();
  } catch (_error) {
    return false;
  }
}

function getVisibleMockTests(mockTests) {
  return mockTests
    .filter((mockTest) => isMockFileAvailable(mockTest))
    .sort((first, second) => {
      if (first.isActive && !second.isActive) {
        return -1;
      }

      if (!first.isActive && second.isActive) {
        return 1;
      }

      return (
        new Date(second.uploadedAt || 0).getTime() - new Date(first.uploadedAt || 0).getTime()
      );
    });
}

function requireAdmin(req, res, next) {
  if (req.session && req.session.isAdmin) {
    next();
    return;
  }

  res.redirect("/admin/login");
}

function handleMockUpload(req, res, next) {
  uploadMockFile(req, res, (error) => {
    if (!error) {
      next();
      return;
    }

    const message =
      error.code === "LIMIT_FILE_SIZE"
        ? `File too large. Maximum file size is ${
            Math.round(MOCK_FILE_MAX_BYTES / (1024 * 1024) * 100) / 100
          } MB.`
        : error.message || "Mock file upload failed.";

    res.redirect(buildDashboardRedirect("error", message));
  });
}

async function readJsonArray(filePath) {
  let rawBuffer;

  try {
    rawBuffer = await fsPromises.readFile(filePath);
    const rawData = decodeJsonText(rawBuffer);
    if (!rawData.trim()) {
      return [];
    }

    const parsedData = JSON.parse(rawData);
    return Array.isArray(parsedData) ? parsedData : [];
  } catch (error) {
    console.error(`Failed to read JSON file ${filePath}:`, error);

    // Auto-repair invalid JSON files to keep the app running.
    if (error instanceof SyntaxError) {
      try {
        const backupFilePath = `${filePath}.invalid-${Date.now()}.bak`;
        if (rawBuffer) {
          await fsPromises.writeFile(backupFilePath, rawBuffer);
        }
        await writeJsonArray(filePath, []);
        console.warn(
          `Recovered invalid JSON in ${filePath}. Backup created at ${backupFilePath}.`
        );
      } catch (repairError) {
        console.error(`Failed to auto-repair JSON file ${filePath}:`, repairError);
      }
    }

    return [];
  }
}

function decodeJsonText(buffer) {
  if (!buffer || buffer.length === 0) {
    return "";
  }

  // UTF-8 with BOM
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return buffer.toString("utf8", 3).replace(/^\uFEFF/, "");
  }

  // UTF-16 LE with BOM
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return buffer.toString("utf16le", 2).replace(/^\uFEFF/, "");
  }

  // UTF-16 BE with BOM
  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    const swapped = Buffer.from(buffer.slice(2));
    for (let i = 0; i + 1 < swapped.length; i += 2) {
      const first = swapped[i];
      swapped[i] = swapped[i + 1];
      swapped[i + 1] = first;
    }
    return swapped.toString("utf16le").replace(/^\uFEFF/, "");
  }

  const utf8Text = buffer.toString("utf8");
  if (utf8Text.includes("\u0000")) {
    // Likely UTF-16 content without BOM
    return buffer.toString("utf16le").replace(/^\uFEFF/, "");
  }

  return utf8Text.replace(/^\uFEFF/, "");
}

function normalizeJsonQuestionRecord(record) {
  if (!record || typeof record !== "object") {
    return null;
  }

  const questionText = sanitizeText(
    cleanExtractedText(record.question || record.questionText || record.text || record.prompt || ""),
    5000
  );

  const rawOptions = Array.isArray(record.options)
    ? record.options
    : Array.isArray(record.choices)
      ? record.choices
      : [
          record.optionA,
          record.optionB,
          record.optionC,
          record.optionD,
          record.optionE
        ];

  const options = rawOptions
    .map((item) => {
      if (typeof item === "string") {
        return sanitizeText(cleanExtractedText(item), 500);
      }

      if (item && typeof item === "object") {
        return sanitizeText(
          cleanExtractedText(item.text || item.option || item.label || item.value || ""),
          500
        );
      }

      return "";
    })
    .filter(Boolean);

  if (!questionText || options.length < 2) {
    return null;
  }

  const answerText = sanitizeText(
    cleanExtractedText(
      record.answer ||
        record.correctAnswer ||
        record.correctOption ||
        record.answerText ||
        record.correct ||
        ""
    ),
    6000
  );
  const explanationText = sanitizeText(
    cleanExtractedText(
      record.explanation ||
        record.solution ||
        record.answerExplanation ||
        record.note ||
        record.description ||
        ""
    ),
    6000
  );
  const correctOptionIndex = inferCorrectOptionIndex(record, options, answerText);
  const resolvedAnswer =
    correctOptionIndex >= 0
      ? sanitizeText(stripLeadingOptionMarker(options[correctOptionIndex]), 6000)
      : answerText || "Answer not provided";

  return {
    question: questionText,
    options,
    answer: resolvedAnswer,
    explanation: explanationText,
    correctOptionIndex
  };
}

function extractJsonMockQuestions(payload) {
  if (!payload || typeof payload !== "object") {
    return [];
  }

  let rawQuestions = [];
  if (Array.isArray(payload.questions)) {
    rawQuestions = payload.questions;
  } else if (payload.data && Array.isArray(payload.data.questions)) {
    rawQuestions = payload.data.questions;
  }

  return rawQuestions
    .map((item) => normalizeJsonQuestionRecord(item))
    .filter(Boolean);
}

async function parseUploadedJsonMockFile(absoluteFilePath) {
  const rawBuffer = await fsPromises.readFile(absoluteFilePath);
  const rawText = decodeJsonText(rawBuffer);
  const parsed = JSON.parse(rawText);
  const questions = extractJsonMockQuestions(parsed);
  if (!questions.length) {
    return {
      ok: false,
      message:
        "JSON file has no valid questions. Add a `questions` array with question and options."
    };
  }

  return {
    ok: true,
    sourceFile: sanitizeText(parsed.sourceFile || parsed.source || "", 180),
    generatedAt: sanitizeText(parsed.generatedAt || parsed.createdAt || "", 80),
    questionCount: questions.length,
    questions
  };
}

async function writeJsonArray(filePath, data) {
  await fsPromises.writeFile(filePath, JSON.stringify(data, null, 2), "utf8");
}

async function readBookRequests() {
  return readJsonArray(BOOK_REQUESTS_FILE);
}

async function addBookRequest(newRequest) {
  const existingRequests = await readBookRequests();
  existingRequests.unshift(newRequest);
  await writeJsonArray(BOOK_REQUESTS_FILE, existingRequests);
}

async function readMockTests() {
  return readJsonArray(MOCK_TESTS_FILE);
}

async function writeMockTests(mockTests) {
  await writeJsonArray(MOCK_TESTS_FILE, mockTests);
}

async function readJsonMockPaper(mockTest) {
  const filePath = resolveStoredMockFile(mockTest.storedFileName);
  if (!filePath || !fs.existsSync(filePath)) {
    return {
      questionCount: 0,
      sourceFile: "",
      generatedAt: "",
      questions: []
    };
  }

  const fileType = mockTest.fileType || getMockFileTypeFromName(mockTest.originalFileName);
  if (fileType !== "json") {
    return {
      questionCount: 0,
      sourceFile: "",
      generatedAt: "",
      questions: []
    };
  }

  try {
    const parsed = await parseUploadedJsonMockFile(filePath);
    if (!parsed.ok) {
      return {
        questionCount: 0,
        sourceFile: "",
        generatedAt: "",
        questions: []
      };
    }
    return parsed;
  } catch (error) {
    console.error(`Failed to parse uploaded JSON mock file ${filePath}:`, error);
    return {
      questionCount: 0,
      sourceFile: "",
      generatedAt: "",
      questions: []
    };
  }
}

app.get("/", async (req, res, next) => {
  try {
    const mockTests = await readMockTests();
    const visibleMockTests = getVisibleMockTests(mockTests);

    res.render("home", {
      siteName: SITE_NAME,
      ads: getAdsConfig(),
      visibleMockTests,
      seo: buildSeo(req, {
        title: `${SITE_NAME} | SSC, RRB, Banking, TNPSC Mock Test Papers`,
        description:
          "Attempt SSC CGL, CHSL, MTS, RRB NTPC, RRB Group D, Banking and TNPSC mock tests with exam-style question papers."
      })
    });
  } catch (error) {
    next(error);
  }
});

app.get("/sample-test", (req, res) => {
  res.render("index", {
    siteName: SITE_NAME,
    questions,
    ads: getAdsConfig(),
    seo: buildSeo(req, {
      title: `Sample Test | ${SITE_NAME}`,
      description:
        "Practice a sample SSC mock test with randomized question order and 10 questions per page."
    })
  });
});

app.get("/mock-test/:id", async (req, res, next) => {
  try {
    const mockTests = await readMockTests();
    const visibleMockTests = getVisibleMockTests(mockTests);
    const selectedMockTest = visibleMockTests.find((item) => item.id === req.params.id);

    if (!selectedMockTest) {
      res.status(404).send("Question paper not found.");
      return;
    }

    const fileType =
      selectedMockTest.fileType || getMockFileTypeFromName(selectedMockTest.originalFileName);

    if (fileType === "json") {
      const paperDetails = await readJsonMockPaper(selectedMockTest);
      res.render("mock-json-host", {
        siteName: SITE_NAME,
        ads: getAdsConfig(),
        selectedMockTest,
        paperDetails,
        seo: buildSeo(req, {
          title: `${selectedMockTest.displayName} | ${SITE_NAME}`,
          description:
            "Attend this online mock question paper for SSC, RRB, Banking and TNPSC preparation."
        })
      });
      return;
    }

    res.render("mock-host", {
      siteName: SITE_NAME,
      ads: getAdsConfig(),
      selectedMockTest,
      seo: buildSeo(req, {
        title: `${selectedMockTest.displayName} | ${SITE_NAME}`,
        description:
          "Attend this online mock question paper for SSC, RRB, Banking and TNPSC preparation."
      })
    });
  } catch (error) {
    next(error);
  }
});

app.get("/mock-test/raw/:id", async (req, res, next) => {
  try {
    const mockTests = await readMockTests();
    const mockTest = mockTests.find((item) => item.id === req.params.id);

    if (!mockTest) {
      res.status(404).send("Mock test file not found.");
      return;
    }

    const filePath = resolveStoredMockFile(mockTest.storedFileName);
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).send("Mock test file is missing.");
      return;
    }

    const fileType = mockTest.fileType || getMockFileTypeFromName(mockTest.originalFileName);
    if (fileType === "json") {
      res.type("application/json");
    } else {
      res.type("html");
    }
    res.sendFile(filePath);
  } catch (error) {
    next(error);
  }
});

app.get("/healthz", (_req, res) => {
  res.status(200).json({
    status: "ok",
    uptimeSeconds: Math.round(process.uptime())
  });
});

app.get("/robots.txt", (req, res) => {
  const baseUrl = getBaseUrl(req);
  res.type("text/plain");
  res.send(
    [
      "User-agent: *",
      "Allow: /",
      "Disallow: /admin/",
      `Sitemap: ${baseUrl}/sitemap.xml`
    ].join("\n")
  );
});

app.get("/sitemap.xml", async (req, res, next) => {
  try {
    const baseUrl = getBaseUrl(req);
    const mockTests = await readMockTests();
    const visibleMockTests = getVisibleMockTests(mockTests);

    const staticUrls = [
      {
        loc: `${baseUrl}/`,
        changefreq: "daily",
        priority: "1.0",
        lastmod: new Date().toISOString()
      },
      {
        loc: `${baseUrl}/sample-test`,
        changefreq: "weekly",
        priority: "0.8",
        lastmod: new Date().toISOString()
      },
      {
        loc: `${baseUrl}/book-request`,
        changefreq: "weekly",
        priority: "0.6",
        lastmod: new Date().toISOString()
      }
    ];

    const dynamicMockUrls = visibleMockTests.map((mockTest) => ({
      loc: `${baseUrl}/mock-test/${mockTest.id}`,
      changefreq: "weekly",
      priority: "0.8",
      lastmod: mockTest.updatedAt || mockTest.uploadedAt || new Date().toISOString()
    }));

    const allUrls = [...staticUrls, ...dynamicMockUrls];
    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...allUrls.map(
        (item) =>
          [
            "  <url>",
            `    <loc>${escapeXml(item.loc)}</loc>`,
            `    <lastmod>${escapeXml(item.lastmod)}</lastmod>`,
            `    <changefreq>${escapeXml(item.changefreq)}</changefreq>`,
            `    <priority>${escapeXml(item.priority)}</priority>`,
            "  </url>"
          ].join("\n")
      ),
      "</urlset>"
    ].join("\n");

    res.type("application/xml");
    res.send(xml);
  } catch (error) {
    next(error);
  }
});

app.get("/book-request", (req, res) => {
  res.render("book-request", {
    siteName: SITE_NAME,
    ads: getAdsConfig(),
    success: req.query.success === "1",
    error: "",
    bookRequestAction: "/book-request",
    form: getDefaultBookForm(),
    seo: buildSeo(req, {
      title: `Book Request | ${SITE_NAME}`,
      description:
        "Request SSC, RRB, Banking, TNPSC and other government exam books for upcoming mock test papers."
    })
  });
});

app.post("/book-request", async (req, res, next) => {
  const form = {
    fullName: sanitizeText(req.body.fullName, 120),
    email: sanitizeText(req.body.email, 160),
    phone: sanitizeText(req.body.phone, 25),
    bookTitle: sanitizeText(req.body.bookTitle, 180),
    details: sanitizeText(req.body.details, 1000)
  };

  if (!form.fullName || !form.bookTitle) {
    res.status(400).render("book-request", {
      siteName: SITE_NAME,
      ads: getAdsConfig(),
      success: false,
      error: "Full name and book title are required.",
      bookRequestAction: "/book-request",
      form,
      seo: buildSeo(req, {
        title: `Book Request | ${SITE_NAME}`,
        description:
          "Request SSC, RRB, Banking, TNPSC and other government exam books for upcoming mock test papers."
      })
    });
    return;
  }

  try {
    await addBookRequest({
      id: createId(),
      ...form,
      createdAt: new Date().toISOString()
    });

    res.redirect("/book-request?success=1");
  } catch (error) {
    next(error);
  }
});

app.get("/admin/login", (req, res) => {
  if (req.session && req.session.isAdmin) {
    res.redirect("/admin/dashboard");
    return;
  }

  res.render("admin-login", {
    siteName: SITE_NAME,
    error: "",
    disableAdmin: false,
    seo: buildSeo(req, {
      title: `Admin Login | ${SITE_NAME}`,
      description: "Admin login page for managing mock tests and question papers.",
      index: false
    })
  });
});

app.post("/admin/login", adminLoginLimiter, (req, res) => {
  const inputUsername = sanitizeText(req.body.username, 80);
  const inputPassword = req.body.password || "";
  const adminUsername = process.env.ADMIN_USERNAME || "admin";
  const adminPassword = process.env.ADMIN_PASSWORD || "admin123";

  if (inputUsername === adminUsername && inputPassword === adminPassword) {
    req.session.isAdmin = true;
    req.session.adminUsername = inputUsername;
    res.redirect("/admin/dashboard");
    return;
  }

  res.status(401).render("admin-login", {
    siteName: SITE_NAME,
    error: "Invalid username or password.",
    disableAdmin: false,
    seo: buildSeo(req, {
      title: `Admin Login | ${SITE_NAME}`,
      description: "Admin login page for managing mock tests and question papers.",
      index: false
    })
  });
});

app.get("/admin/dashboard", requireAdmin, async (req, res, next) => {
  try {
    const [bookRequests, mockTests] = await Promise.all([
      readBookRequests(),
      readMockTests()
    ]);

    const dashboardMessage = sanitizeText(req.query.message, 220);
    const dashboardType = req.query.type === "error" ? "error" : "success";

    res.render("admin-dashboard", {
      siteName: SITE_NAME,
      adminUsername: req.session.adminUsername || "admin",
      bookRequests,
      mockTests,
      dashboardMessage,
      dashboardType,
      seo: buildSeo(req, {
        title: `Admin Dashboard | ${SITE_NAME}`,
        description: "Admin dashboard to upload and manage mock tests.",
        index: false
      })
    });
  } catch (error) {
    next(error);
  }
});

app.post(
  "/admin/mock-files/upload",
  requireAdmin,
  handleMockUpload,
  async (req, res, next) => {
    if (!req.file) {
      res.redirect(buildDashboardRedirect("error", "Please choose a mock file."));
      return;
    }

    try {
      const mockTests = await readMockTests();
      const fileType = getMockFileTypeFromName(req.file.originalname);
      const extension = path.extname(req.file.originalname || "").toLowerCase();
      const defaultName = path.basename(req.file.originalname || "Mock Test", extension);

      const uploadedAbsolutePath = resolveStoredMockFile(req.file.filename);
      if (!uploadedAbsolutePath) {
        res.redirect(buildDashboardRedirect("error", "Could not resolve uploaded file path."));
        return;
      }
      let extractedQuestionCount = 0;
      let extractedSourceFile = "";
      let extractedGeneratedAt = "";

      if (fileType === "json") {
        try {
          const parsedMockFile = await parseUploadedJsonMockFile(uploadedAbsolutePath);
          if (!parsedMockFile.ok) {
            if (uploadedAbsolutePath && fs.existsSync(uploadedAbsolutePath)) {
              await fsPromises.unlink(uploadedAbsolutePath);
            }
            res.redirect(buildDashboardRedirect("error", parsedMockFile.message));
            return;
          }
          extractedQuestionCount = parsedMockFile.questionCount;
          extractedSourceFile = parsedMockFile.sourceFile;
          extractedGeneratedAt = parsedMockFile.generatedAt;
        } catch (jsonParseError) {
          console.error("Uploaded JSON mock parsing failed:", jsonParseError);
          if (uploadedAbsolutePath && fs.existsSync(uploadedAbsolutePath)) {
            await fsPromises.unlink(uploadedAbsolutePath);
          }
          res.redirect(
            buildDashboardRedirect(
              "error",
              "Invalid JSON file format. Please upload a valid question JSON."
            )
          );
          return;
        }
      }

      const displayName = sanitizeText(req.body.displayName, 120) ||
        sanitizeText(extractedSourceFile || defaultName, 120);
      const shouldSetActive = !mockTests.some(
        (mockTest) => mockTest.isActive && isMockFileAvailable(mockTest)
      );

      const newMockTest = {
        id: createId(),
        displayName: displayName || "Mock Test",
        originalFileName: req.file.originalname,
        storedFileName: req.file.filename,
        fileType,
        questionCount: extractedQuestionCount || undefined,
        sourceFile: extractedSourceFile || undefined,
        generatedAt: extractedGeneratedAt || undefined,
        uploadedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        isActive: shouldSetActive
      };

      if (shouldSetActive) {
        mockTests.forEach((mockTest) => {
          mockTest.isActive = false;
        });
      }

      mockTests.unshift(newMockTest);
      await writeMockTests(mockTests);

      res.redirect(
        buildDashboardRedirect(
          "success",
          `Mock file "${newMockTest.displayName}" uploaded successfully.`
        )
      );
    } catch (error) {
      next(error);
    }
  }
);

app.post("/admin/mock-files/:id/activate", requireAdmin, async (req, res, next) => {
  try {
    const mockTests = await readMockTests();
    const targetMock = mockTests.find((mockTest) => mockTest.id === req.params.id);

    if (!targetMock) {
      res.redirect(buildDashboardRedirect("error", "Mock file not found."));
      return;
    }

    if (!isMockFileAvailable(targetMock)) {
      res.redirect(
        buildDashboardRedirect(
          "error",
          "Cannot activate this file because it is missing on disk."
        )
      );
      return;
    }

    const now = new Date().toISOString();
    mockTests.forEach((mockTest) => {
      mockTest.isActive = mockTest.id === targetMock.id;
      if (mockTest.id === targetMock.id) {
        mockTest.updatedAt = now;
      }
    });

    await writeMockTests(mockTests);

    res.redirect(
      buildDashboardRedirect("success", `Activated "${targetMock.displayName}".`)
    );
  } catch (error) {
    next(error);
  }
});

app.post("/admin/mock-files/:id/rename", requireAdmin, async (req, res, next) => {
  try {
    const newName = sanitizeText(req.body.displayName, 120);
    if (!newName) {
      res.redirect(buildDashboardRedirect("error", "Please enter a new file name."));
      return;
    }

    const mockTests = await readMockTests();
    const targetMock = mockTests.find((mockTest) => mockTest.id === req.params.id);

    if (!targetMock) {
      res.redirect(buildDashboardRedirect("error", "Mock file not found."));
      return;
    }

    targetMock.displayName = newName;
    targetMock.updatedAt = new Date().toISOString();
    await writeMockTests(mockTests);

    res.redirect(buildDashboardRedirect("success", "Mock file renamed successfully."));
  } catch (error) {
    next(error);
  }
});

app.post("/admin/mock-files/:id/delete", requireAdmin, async (req, res, next) => {
  try {
    const mockTests = await readMockTests();
    const targetIndex = mockTests.findIndex((mockTest) => mockTest.id === req.params.id);

    if (targetIndex === -1) {
      res.redirect(buildDashboardRedirect("error", "Mock file not found."));
      return;
    }

    const [removedMock] = mockTests.splice(targetIndex, 1);
    const filePath = resolveStoredMockFile(removedMock.storedFileName);

    if (filePath && fs.existsSync(filePath)) {
      await fsPromises.unlink(filePath);
    }

    if (removedMock.isActive && mockTests.length > 0) {
      mockTests[0].isActive = true;
      mockTests[0].updatedAt = new Date().toISOString();
    }

    await writeMockTests(mockTests);
    res.redirect(
      buildDashboardRedirect("success", `Deleted "${removedMock.displayName}" successfully.`)
    );
  } catch (error) {
    next(error);
  }
});

app.get("/admin/logout", (req, res) => {
  req.session.destroy(() => {
    res.redirect("/admin/login");
  });
});

app.use((_req, res) => {
  res.status(404).send("Page not found.");
});

app.use((error, _req, res, _next) => {
  console.error("Unhandled error:", error);
  res.status(500).send("Something went wrong.");
});

app.listen(PORT, () => {
  console.log(`SSC mock test website is running at http://localhost:${PORT}`);
});
