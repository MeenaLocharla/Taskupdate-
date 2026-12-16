(function () {
  'use strict';

  var state = {
    tasks: [],
    loaded: false,
    isAdmin: false,
    editingId: null,
    pendingFiles: []
  };

  var listRoot = document.getElementById('listRoot');
  var modalBackdrop = document.getElementById('modalBackdrop');
  var loginBackdrop = document.getElementById('loginBackdrop');
  var taskForm = document.getElementById('taskForm');
  var loginForm = document.getElementById('loginForm');
  var uploadList = document.getElementById('uploadList');
  var uploadStatus = document.getElementById('uploadStatus');
  var roleBadge = document.getElementById('roleBadge');
  var viewerHint = document.getElementById('viewerHint');
  var authBtn = document.getElementById('authBtn');

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function statusClass(status) {
    if (status === 'Done') return 'done';
    if (status === 'Blocked') return 'blocked';
    return 'progress';
  }

  function fmtDayHeading(dateStr) {
    var parts = (dateStr || '').split('-');
    if (parts.length !== 3) return dateStr || 'Undated';
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  }

  function todayStr() {
    var d = new Date();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }

  function getFilters() {
    return {
      q: document.getElementById('searchInput').value.trim().toLowerCase(),
      status: document.getElementById('statusFilter').value,
      from: document.getElementById('fromDate').value,
      to: document.getElementById('toDate').value
    };
  }

  function applyFilters(tasks) {
    var f = getFilters();
    return tasks.filter(function (t) {
      if (f.status && t.status !== f.status) return false;
      if (f.from && t.date < f.from) return false;
      if (f.to && t.date > f.to) return false;
      if (f.q) {
        var hay = ((t.title || '') + ' ' + (t.notes || '') + ' ' + (t.module || '')).toLowerCase();
        if (hay.indexOf(f.q) === -1) return false;
      }
      return true;
    });
  }

  function groupByDate(tasks) {
    var map = {};
    tasks.forEach(function (t) {
      var key = t.date || 'Undated';
      if (!map[key]) map[key] = [];
      map[key].push(t);
    });
    var dates = Object.keys(map).sort(function (a, b) { return a < b ? 1 : a > b ? -1 : 0; });
    return dates.map(function (d) { return { date: d, items: map[d] }; });
  }

  function render() {
    var filtered = applyFilters(state.tasks);

    document.getElementById('tileTotal').textContent = state.tasks.length;
    document.getElementById('tileDone').textContent = state.tasks.filter(function (t) { return t.status === 'Done'; }).length;
    var dayset = {};
    var fileCount = 0;
    state.tasks.forEach(function (t) {
      if (t.date) dayset[t.date] = true;
      fileCount += (t.files || []).length;
    });
    document.getElementById('tileDays').textContent = Object.keys(dayset).length;
    document.getElementById('tileFiles').textContent = fileCount;

    if (!state.loaded) {
      listRoot.innerHTML = '<div class="empty-state">Loading tasks…</div>';
      return;
    }

    if (filtered.length === 0) {
      listRoot.innerHTML = '<div class="empty-state">' +
        (state.tasks.length === 0 ? 'No tasks yet.' + (state.isAdmin ? ' Add your first task above.' : '') : 'No tasks match these filters.') +
        '</div>';
      return;
    }

    var groups = groupByDate(filtered);
    var html = groups.map(function (g) {
      var doneCount = g.items.filter(function (t) { return t.status === 'Done'; }).length;
      var cards = g.items.slice().sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); }).map(function (t) {
        var filesHtml = (t.files || []).map(function (f) {
          return '<a class="file-pill" href="' + escapeHtml(f.url) + '" target="_blank" rel="noopener">' +
            '📎 ' + escapeHtml(f.name) + '</a>';
        }).join('');
        var actionsHtml = state.isAdmin ?
          '<div class="task-actions">' +
            '<button type="button" class="edit-task" data-id="' + escapeHtml(t.id) + '">Edit</button>' +
            '<button type="button" class="danger-text delete-task" data-id="' + escapeHtml(t.id) + '">Delete</button>' +
          '</div>' : '';
        return '<div class="task-card">' +
          '<div class="task-top">' +
            '<div>' +
              '<div class="task-title">' + escapeHtml(t.title) + '</div>' +
              (t.module ? '<div class="task-module">' + escapeHtml(t.module) + '</div>' : '') +
            '</div>' +
            '<span class="chip ' + statusClass(t.status) + '">' + escapeHtml(t.status) + '</span>' +
          '</div>' +
          (t.notes ? '<div class="task-notes">' + escapeHtml(t.notes) + '</div>' : '') +
          (filesHtml ? '<div class="task-files">' + filesHtml + '</div>' : '') +
          actionsHtml +
        '</div>';
      }).join('');

      return '<div class="day-group">' +
        '<div class="day-head">' +
          '<span class="day-date">' + escapeHtml(fmtDayHeading(g.date)) + '</span>' +
          '<span class="day-stats">' + g.items.length + ' task' + (g.items.length === 1 ? '' : 's') + ' · ' + doneCount + ' done</span>' +
        '</div>' +
        cards +
      '</div>';
    }).join('');

    listRoot.innerHTML = html;

    listRoot.querySelectorAll('.edit-task').forEach(function (btn) {
      btn.addEventListener('click', function () { openModal(btn.getAttribute('data-id')); });
    });
    listRoot.querySelectorAll('.delete-task').forEach(function (btn) {
      btn.addEventListener('click', function () { deleteTask(btn.getAttribute('data-id')); });
    });
  }

  function setRoleUI() {
    document.getElementById('addBtn').style.display = state.isAdmin ? '' : 'none';
    authBtn.textContent = state.isAdmin ? 'Sign out' : 'Sign in';
    if (state.isAdmin) {
      roleBadge.textContent = 'Admin';
      roleBadge.style.display = '';
      viewerHint.style.display = 'none';
    } else {
      roleBadge.textContent = 'Viewer';
      roleBadge.style.display = '';
      viewerHint.style.display = 'block';
      viewerHint.textContent = 'You have read-only access to this report.';
    }
  }

  function openModal(editId) {
    state.editingId = editId || null;
    state.pendingFiles = [];
    document.getElementById('modalTitle').textContent = editId ? 'Edit task' : 'Add task';
    if (editId) {
      var t = state.tasks.find(function (x) { return x.id === editId; });
      if (t) {
        document.getElementById('f-date').value = t.date || todayStr();
        document.getElementById('f-status').value = t.status || 'Done';
        document.getElementById('f-title').value = t.title || '';
        document.getElementById('f-module').value = t.module || '';
        document.getElementById('f-notes').value = t.notes || '';
        state.pendingFiles = (t.files || []).slice();
      }
    } else {
      document.getElementById('f-date').value = todayStr();
      document.getElementById('f-status').value = 'Done';
      document.getElementById('f-title').value = '';
      document.getElementById('f-module').value = '';
      document.getElementById('f-notes').value = '';
    }
    renderUploadList();
    uploadStatus.textContent = '';
    modalBackdrop.classList.remove('hidden');
    document.getElementById('f-title').focus();
  }

  function closeModal() {
    modalBackdrop.classList.add('hidden');
    taskForm.reset();
    state.editingId = null;
    state.pendingFiles = [];
  }

  function renderUploadList() {
    uploadList.innerHTML = state.pendingFiles.map(function (f, i) {
      return '<span class="upload-chip">' + escapeHtml(f.name) + '<button type="button" data-i="' + i + '" class="remove-file">×</button></span>';
    }).join('');
    uploadList.querySelectorAll('.remove-file').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var i = Number(btn.getAttribute('data-i'));
        state.pendingFiles.splice(i, 1);
        renderUploadList();
      });
    });
  }

  async function handleFileInput(ev) {
    var files = Array.from(ev.target.files || []);
    ev.target.value = '';
    if (!files.length) return;
    var fd = new FormData();
    files.forEach(function (f) { fd.append('files', f); });
    uploadStatus.textContent = 'Uploading…';
    try {
      var res = await fetch('/api/upload', { method: 'POST', body: fd });
      if (!res.ok) {
        var err = await res.json().catch(function () { return {}; });
        throw new Error(err.error || 'Upload failed');
      }
      var data = await res.json();
      state.pendingFiles = state.pendingFiles.concat(data.files);
      renderUploadList();
      uploadStatus.textContent = '';
    } catch (err) {
      uploadStatus.textContent = 'Could not upload: ' + err.message;
    }
  }

  async function saveTask(ev) {
    ev.preventDefault();
    var saveBtn = document.getElementById('saveBtn');
    saveBtn.disabled = true;
    var data = {
      date: document.getElementById('f-date').value,
      status: document.getElementById('f-status').value,
      title: document.getElementById('f-title').value.trim(),
      module: document.getElementById('f-module').value.trim(),
      notes: document.getElementById('f-notes').value.trim(),
      files: state.pendingFiles
    };
    try {
      var url = state.editingId ? '/api/tasks/' + state.editingId : '/api/tasks';
      var method = state.editingId ? 'PUT' : 'POST';
      var res = await fetch(url, {
        method: method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (!res.ok) {
        var err = await res.json().catch(function () { return {}; });
        throw new Error(err.error || 'Save failed');
      }
      closeModal();
      await loadTasks();
    } catch (err) {
      uploadStatus.textContent = 'Could not save: ' + err.message;
    } finally {
      saveBtn.disabled = false;
    }
  }

  async function deleteTask(id) {
    try {
      var res = await fetch('/api/tasks/' + id, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed');
      await loadTasks();
    } catch (err) {
      alert('Could not delete task.');
    }
  }

  function copyReport() {
    var filtered = applyFilters(state.tasks);
    var groups = groupByDate(filtered);
    var lines = ['Daily Task Updates'];
    groups.forEach(function (g) {
      lines.push('');
      lines.push(fmtDayHeading(g.date) + ':');
      g.items.slice().sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); }).forEach(function (t) {
        var line = '- [' + t.status + '] ' + t.title;
        if (t.module) line += ' (' + t.module + ')';
        lines.push(line);
        if (t.notes) lines.push('  ' + t.notes.replace(/\n/g, '\n  '));
        if (t.files && t.files.length) {
          lines.push('  Files: ' + t.files.map(function (f) { return f.name; }).join(', '));
        }
      });
    });
    var text = lines.join('\n');
    var copyBtn = document.getElementById('copyBtn');
    navigator.clipboard.writeText(text).then(function () {
      var orig = copyBtn.textContent;
      copyBtn.textContent = 'Copied!';
      setTimeout(function () { copyBtn.textContent = orig; }, 1500);
    }).catch(function () {
      var orig = copyBtn.textContent;
      copyBtn.textContent = 'Could not copy';
      setTimeout(function () { copyBtn.textContent = orig; }, 1500);
    });
  }

  async function loadTasks() {
    try {
      var res = await fetch('/api/tasks');
      var data = await res.json();
      state.tasks = data.tasks || [];
      state.loaded = true;
      render();
    } catch (err) {
      state.loaded = true;
      listRoot.innerHTML = '<div class="empty-state">Could not load tasks. Is the server running?</div>';
    }
  }

  async function loadSession() {
    try {
      var res = await fetch('/api/session');
      var data = await res.json();
      state.isAdmin = !!data.isAdmin;
    } catch (err) {
      state.isAdmin = false;
    }
    setRoleUI();
  }

  function openLogin() {
    document.getElementById('loginStatus').textContent = '';
    document.getElementById('l-password').value = '';
    loginBackdrop.classList.remove('hidden');
    document.getElementById('l-password').focus();
  }
  function closeLogin() { loginBackdrop.classList.add('hidden'); }

  async function handleAuthClick() {
    if (state.isAdmin) {
      await fetch('/api/logout', { method: 'POST' });
      state.isAdmin = false;
      setRoleUI();
      render();
    } else {
      openLogin();
    }
  }

  async function handleLogin(ev) {
    ev.preventDefault();
    var password = document.getElementById('l-password').value;
    var statusEl = document.getElementById('loginStatus');
    try {
      var res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: password })
      });
      if (!res.ok) {
        var err = await res.json().catch(function () { return {}; });
        statusEl.textContent = err.error || 'Sign-in failed.';
        return;
      }
      state.isAdmin = true;
      closeLogin();
      setRoleUI();
      render();
    } catch (err) {
      statusEl.textContent = 'Could not reach the server.';
    }
  }

  function wire() {
    document.getElementById('addBtn').addEventListener('click', function () { openModal(null); });
    document.getElementById('cancelBtn').addEventListener('click', closeModal);
    modalBackdrop.addEventListener('click', function (ev) { if (ev.target === modalBackdrop) closeModal(); });
    taskForm.addEventListener('submit', saveTask);
    document.getElementById('f-files').addEventListener('change', handleFileInput);
    document.getElementById('copyBtn').addEventListener('click', copyReport);
    document.getElementById('searchInput').addEventListener('input', render);
    document.getElementById('statusFilter').addEventListener('change', render);
    document.getElementById('fromDate').addEventListener('change', render);
    document.getElementById('toDate').addEventListener('change', render);
    authBtn.addEventListener('click', handleAuthClick);
    document.getElementById('loginCancel').addEventListener('click', closeLogin);
    loginBackdrop.addEventListener('click', function (ev) { if (ev.target === loginBackdrop) closeLogin(); });
    loginForm.addEventListener('submit', handleLogin);
  }

  async function init() {
    wire();
    render();
    await loadSession();
    await loadTasks();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
