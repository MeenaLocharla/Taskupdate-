require('dotenv').config();
const path = require('path');
const fs = require('fs');
const express = require('express');
const session = require('express-session');
const multer = require('multer');
const { DatabaseSync } = require('node:sqlite');
const { nanoid } = require('nanoid');

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'changeme';
const SESSION_SECRET = process.env.SESSION_SECRET || 'daily-task-updates-dev-secret';

const STORAGE_ROOT = process.env.STORAGE_ROOT || __dirname;
const DATA_DIR = path.join(STORAGE_ROOT, 'data');
const UPLOADS_DIR = path.join(STORAGE_ROOT, 'uploads');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

// --- database ---
const db = new DatabaseSync(path.join(DATA_DIR, 'tasks.db'));
db.exec('PRAGMA journal_mode = WAL;');
db.exec(`
  CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    date TEXT NOT NULL,
    status TEXT NOT NULL,
    title TEXT NOT NULL,
    module TEXT,
    notes TEXT,
    files TEXT NOT NULL DEFAULT '[]',
    createdAt INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL
  );
`);

const stmts = {
  all: db.prepare('SELECT * FROM tasks ORDER BY date DESC, createdAt DESC'),
  get: db.prepare('SELECT * FROM tasks WHERE id = ?'),
  insert: db.prepare(`INSERT INTO tasks (id, date, status, title, module, notes, files, createdAt, updatedAt)
                       VALUES (@id, @date, @status, @title, @module, @notes, @files, @createdAt, @updatedAt)`),
  update: db.prepare(`UPDATE tasks SET date=@date, status=@status, title=@title, module=@module,
                       notes=@notes, files=@files, updatedAt=@updatedAt WHERE id=@id`),
  delete: db.prepare('DELETE FROM tasks WHERE id = ?')
};

function rowToTask(row) {
  return {
    id: row.id,
    date: row.date,
    status: row.status,
    title: row.title,
    module: row.module || '',
    notes: row.notes || '',
    files: JSON.parse(row.files || '[]'),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

// --- app setup ---
const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(session({
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', maxAge: 30 * 24 * 60 * 60 * 1000 }
}));

function isAdmin(req) {
  return !!(req.session && req.session.isAdmin);
}

function requireAdmin(req, res, next) {
  if (!isAdmin(req)) return res.status(403).json({ error: 'Read-only: sign in as admin to make changes.' });
  next();
}

// --- auth routes ---
app.post('/api/login', (req, res) => {
  const { password } = req.body || {};
  if (typeof password === 'string' && password === ADMIN_PASSWORD) {
    req.session.isAdmin = true;
    return res.json({ ok: true });
  }
  res.status(401).json({ error: 'Incorrect password.' });
});

app.post('/api/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.get('/api/session', (req, res) => {
  res.json({ isAdmin: isAdmin(req) });
});

// --- task routes ---
app.get('/api/tasks', (req, res) => {
  const tasks = stmts.all.all().map(rowToTask);
  res.json({ tasks });
});

app.post('/api/tasks', requireAdmin, (req, res) => {
  const b = req.body || {};
  if (!b.date || !b.title || !b.status) {
    return res.status(400).json({ error: 'date, title and status are required.' });
  }
  const now = Date.now();
  const task = {
    id: nanoid(12),
    date: String(b.date),
    status: String(b.status),
    title: String(b.title).slice(0, 500),
    module: String(b.module || '').slice(0, 200),
    notes: String(b.notes || '').slice(0, 10000),
    files: JSON.stringify(Array.isArray(b.files) ? b.files : []),
    createdAt: now,
    updatedAt: now
  };
  stmts.insert.run(task);
  res.status(201).json({ task: rowToTask(task) });
});

app.put('/api/tasks/:id', requireAdmin, (req, res) => {
  const existing = stmts.get.get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Task not found.' });
  const b = req.body || {};
  const task = {
    id: req.params.id,
    date: String(b.date || existing.date),
    status: String(b.status || existing.status),
    title: String(b.title || existing.title).slice(0, 500),
    module: String(b.module || '').slice(0, 200),
    notes: String(b.notes || '').slice(0, 10000),
    files: JSON.stringify(Array.isArray(b.files) ? b.files : JSON.parse(existing.files || '[]')),
    updatedAt: Date.now()
  };
  stmts.update.run(task);
  res.json({ task: rowToTask(stmts.get.get(req.params.id)) });
});

app.delete('/api/tasks/:id', requireAdmin, (req, res) => {
  const existing = stmts.get.get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Task not found.' });
  const files = JSON.parse(existing.files || '[]');
  files.forEach((f) => {
    if (f && f.storedName) {
      const p = path.join(UPLOADS_DIR, f.storedName);
      fs.unlink(p, () => {});
    }
  });
  stmts.delete.run(req.params.id);
  res.json({ ok: true });
});

// --- file uploads ---
const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOADS_DIR,
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).slice(0, 20);
      cb(null, nanoid(16) + ext);
    }
  }),
  limits: { fileSize: 25 * 1024 * 1024, files: 10 }
});

app.post('/api/upload', requireAdmin, upload.array('files', 10), (req, res) => {
  const files = (req.files || []).map((f) => ({
    name: f.originalname,
    storedName: f.filename,
    url: '/uploads/' + f.filename,
    contentType: f.mimetype,
    sizeBytes: f.size
  }));
  res.json({ files });
});

app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '7d' }));
app.use(express.static(path.join(__dirname, 'public')));

app.listen(PORT, () => {
  console.log(`Daily Task Updates running at http://localhost:${PORT}`);
  if (ADMIN_PASSWORD === 'changeme') {
    console.log('Using the default admin password "changeme". Set ADMIN_PASSWORD in your environment to change it.');
  }
});
