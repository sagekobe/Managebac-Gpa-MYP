// ManageBac GPA Calculator v6 - 支持下载 CSV/JSON
(function () {
  'use strict';

  let lastProcessed = 0;
  let gpaConfig = { labels: [{ name: '家庭作业', weight: 1 }] };

  function loadConfig(cb) {
    if (typeof chrome !== 'undefined' && chrome.storage) {
      chrome.storage.local.get('gpaConfig', res => {
        if (res.gpaConfig) gpaConfig = res.gpaConfig;
        cb();
      });
    } else { cb(); }
  }

  function parseGradeCell(cell) {
    const text = cell.innerText || '';
    const m = text.match(/(\d+)\s*\/\s*(\d+)/);
    if (!m) return null;
    const earned = parseFloat(m[1]);
    const total  = parseFloat(m[2]);
    if (total === 0) return null;
    return (earned / total) * 100;
  }

  function gradeColor(pct) {
    if (pct >= 85) return '#2e7d32';
    if (pct >= 70) return '#1565c0';
    if (pct >= 55) return '#e65100';
    return '#c62828';
  }

  function getColumnLabels() {
    return [...document.querySelectorAll('.task-panel')].map(panel => {
      const el = panel.querySelector('.label');
      return el ? el.textContent.trim() : '';
    });
  }

  function calcTwoStepWeighted(groupedScores, configMap) {
    const breakdown = [];
    for (const [label, pcts] of Object.entries(groupedScores)) {
      if (!pcts.length) continue;
      const weight = configMap[label] ?? 1;
      const avg = pcts.reduce((a, b) => a + b, 0) / pcts.length;
      breakdown.push({ label, avg, weight, count: pcts.length });
    }
    if (!breakdown.length) return null;
    const weightedSum = breakdown.reduce((s, b) => s + b.avg * b.weight, 0);
    const totalWeight = breakdown.reduce((s, b) => s + b.weight, 0);
    const finalPct    = Math.round(weightedSum / totalWeight);
    return { finalPct, breakdown };
  }

  // ── 获取学生姓名：.column.student-name 在 .grid-table-row 内 ────────
function getStudentNames() {
  const nameMap = new Map();
  // 1. 查找所有行
  const rows = document.querySelectorAll('.grid-table-row');
  
  rows.forEach((row, index) => {
    // 跳过表头：包含 h4 或者 包含“学生/Student”字样的行
    const header = row.querySelector('h4');
    if (header && (header.innerText.includes('学生') || header.innerText.includes('Student'))) {
      return;
    }

    // 2. 核心逻辑：从该行所有链接中，通过特征找到真正的学生姓名
    const allLinks = row.querySelectorAll('a');
    let targetName = "";

    for (let a of allLinks) {
      const text = a.textContent.trim();
      const href = a.getAttribute('href') || "";
      
      // 特征判断：
      // A. 链接包含 /students/ (ManageBac 典型特征)
      // B. 文本里包含逗号 (你截图中“姓, 名”的特征)
      if (href.includes('/students/') || text.includes(',')) {
        // 排除掉纯数字或太短的内容
        if (text.length > 1 && !/^\d+$/.test(text)) {
          targetName = text;
          break; 
        }
      }
    }

    // 3. 执行清洗逻辑 (正则处理)
    if (targetName) {
      let cleanName = targetName;

      // A. 去掉竖线及其后面的英文名 (处理 | Robert LIN)
      if (cleanName.includes('|')) {
        cleanName = cleanName.split('|')[0];
      }

      // B. 去掉括号及其内部的拼音 (处理 (CANFENG LIN))
      cleanName = cleanName.replace(/\s*\(.*?\)/g, '');

      // C. 去掉逗号并合并 (处理 林, 灿枫 -> 林灿枫)
      if (cleanName.includes(',')) {
        cleanName = cleanName.split(',').map(s => s.trim()).join('');
      }

      // D. 最终修剪空格
      cleanName = cleanName.trim();

      if (cleanName) {
        nameMap.set(row, cleanName);
      }
    }
  });
  
  console.log(`[GPA检查] 成功匹配姓名数量: ${nameMap.size}`);
  return nameMap;
}
  // ── 收集所有学生成绩数据 ────────────────────────────────────────────
  function collectAllData() {
    const table = document.querySelector('.gradebook-table');
    if (!table) return [];

    const colLabels = getColumnLabels();
    const configMap = {};
    gpaConfig.labels.forEach(l => { configMap[l.name] = l.weight; });

    const includedCols = new Set();
    colLabels.forEach((label, idx) => {
      if (configMap[label] !== undefined) includedCols.add(idx);
    });

    const nameMap  = getStudentNames();
    const rows     = table.querySelectorAll('.grid-table-row');
    const results  = [];

    rows.forEach((row, rowIdx) => {
      const gradeCells = row.querySelectorAll('.gradebook-grades');
      const groupedScores = {};

      gradeCells.forEach((cell, idx) => {
        if (!includedCols.has(idx)) return;
        const pct = parseGradeCell(cell);
        if (pct === null) return;
        const label = colLabels[idx] || '';
        if (!groupedScores[label]) groupedScores[label] = [];
        groupedScores[label].push(pct);
      });

      const result = calcTwoStepWeighted(groupedScores, configMap);
      if (!result) return;

      // 尝试从 nameMap 获取姓名，否则用序号
      const name = nameMap.get(row) || `学生${rowIdx + 1}`;

      const entry = { name, gpa: result.finalPct };
      result.breakdown.forEach(b => {
        entry[`${b.label}均分(%)`] = Math.round(b.avg);
        entry[`${b.label}项数`]    = b.count;
      });
      results.push(entry);
    });

    // 按GPA降序排列
    results.sort((a, b) => b.gpa - a.gpa);
    return results;
  }

  // ── 下载 CSV ────────────────────────────────────────────────────────
  function downloadCSV(data) {
    if (!data.length) return;
    const headers = Object.keys(data[0]);
    const rows    = data.map(d => headers.map(h => `"${d[h] ?? ''}"`).join(','));
    const csv     = [headers.join(','), ...rows].join('\n');
    const blob    = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url     = URL.createObjectURL(blob);
    const a       = document.createElement('a');
    a.href        = url;
    a.download    = `GPA_${new Date().toISOString().slice(0,10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // ── 处理成绩表（注入徽章）──────────────────────────────────────────
  function processGradebook() {
    const table = document.querySelector('.gradebook-table');
    if (!table) return false;

    const colLabels = getColumnLabels();
    const configMap = {};
    gpaConfig.labels.forEach(l => { configMap[l.name] = l.weight; });

    const includedCols = new Set();
    colLabels.forEach((label, idx) => {
      if (configMap[label] !== undefined) includedCols.add(idx);
    });
    if (!includedCols.size) return false;

    const rows = table.querySelectorAll('.grid-table-row');
    if (!rows.length) return false;

    let injected = 0;

    rows.forEach(row => {
      if (row.querySelector('.mb-avg-badge')) return;

      const gradeCells = row.querySelectorAll('.gradebook-grades');
      const groupedScores = {};
      gradeCells.forEach((cell, idx) => {
        if (!includedCols.has(idx)) return;
        const pct = parseGradeCell(cell);
        if (pct === null) return;
        const label = colLabels[idx] || '';
        if (!groupedScores[label]) groupedScores[label] = [];
        groupedScores[label].push(pct);
      });

      const result = calcTwoStepWeighted(groupedScores, configMap);
      if (!result) return;

      const { finalPct, breakdown } = result;
      const color   = gradeColor(finalPct);
      const tooltip = breakdown
        .map(b => `${b.label}(×${b.weight}): ${Math.round(b.avg)}% [${b.count}项]`)
        .join('\n');

      const badge = document.createElement('div');
      badge.className = 'mb-avg-badge';
      badge.title = tooltip;
      badge.innerHTML = `
        <span class="mb-avg-label">📊均分</span>
        <span class="mb-avg-pct" style="color:${color}">${finalPct}%</span>
        <span class="mb-avg-n">${breakdown.reduce((s,b)=>s+b.count,0)}项</span>
      `;
      row.appendChild(badge);
      injected++;
    });

    return injected > 0;
  }

  // ── 全班汇总浮层 ────────────────────────────────────────────────────
  let panelClosed = false;

  function makeDraggable(panel) {
    let ox = 0, oy = 0, dragging = false;
    panel.style.cursor = 'grab';
    panel.addEventListener('mousedown', e => {
      if (['mb-close-btn','mb-download-btn'].includes(e.target.id)) return;
      dragging = true;
      ox = e.clientX - panel.getBoundingClientRect().left;
      oy = e.clientY - panel.getBoundingClientRect().top;
      panel.style.cursor = 'grabbing';
    });
    document.addEventListener('mousemove', e => {
      if (!dragging) return;
      panel.style.right  = 'auto';
      panel.style.bottom = 'auto';
      panel.style.left   = (e.clientX - ox) + 'px';
      panel.style.top    = (e.clientY - oy) + 'px';
    });
    document.addEventListener('mouseup', () => {
      if (!dragging) return;
      dragging = false;
      panel.style.cursor = 'grab';
    });
  }

  function injectSummaryPanel() {
    if (panelClosed) return;
    if (document.querySelector('#mb-summary-panel')) return;

    const table = document.querySelector('.gradebook-table');
    if (!table) return;

    const colLabels = getColumnLabels();
    const configMap = {};
    gpaConfig.labels.forEach(l => { configMap[l.name] = l.weight; });

    const includedCols = new Set();
    colLabels.forEach((label, idx) => {
      if (configMap[label] !== undefined) includedCols.add(idx);
    });
    if (!includedCols.size) return;

    const rows = table.querySelectorAll('.grid-table-row');
    const studentAvgs = [];

    rows.forEach(row => {
      const gradeCells = row.querySelectorAll('.gradebook-grades');
      const groupedScores = {};
      gradeCells.forEach((cell, idx) => {
        if (!includedCols.has(idx)) return;
        const pct = parseGradeCell(cell);
        if (pct === null) return;
        const label = colLabels[idx] || '';
        if (!groupedScores[label]) groupedScores[label] = [];
        groupedScores[label].push(pct);
      });
      const result = calcTwoStepWeighted(groupedScores, configMap);
      if (result) studentAvgs.push(result.finalPct);
    });

    if (!studentAvgs.length) return;

    const classAvg   = Math.round(studentAvgs.reduce((a, b) => a + b, 0) / studentAvgs.length);
    const highest    = Math.max(...studentAvgs);
    const lowest     = Math.min(...studentAvgs);
    const color      = gradeColor(classAvg);
    const weightDesc = gpaConfig.labels.map(l => `${l.name}×${l.weight}`).join(' · ');

    const panel = document.createElement('div');
    panel.id = 'mb-summary-panel';
    panel.innerHTML = `
      <div class="mb-sum-title">📊 加权平均分</div>
      <div class="mb-sum-pct" style="color:${color}">${classAvg}%</div>
      <div class="mb-sum-range">最高 ${highest}% · 最低 ${lowest}%</div>
      <div class="mb-sum-count">${studentAvgs.length} 名学生</div>
      <div class="mb-sum-weight">${weightDesc}</div>
      <button id="mb-download-btn">⬇ 下载 CSV</button>
      <div id="mb-close-btn">✕</div>
    `;
    document.body.appendChild(panel);
    makeDraggable(panel);
    document.getElementById('mb-close-btn').onclick    = () => { panel.remove(); panelClosed = true; };
    document.getElementById('mb-download-btn').onclick = () => downloadCSV(collectAllData());
  }

  // ── 运行入口 ────────────────────────────────────────────────────────
  let retries = 0;
  function run() {
    loadConfig(() => {
      const ok = processGradebook();
      injectSummaryPanel();
      if (!ok && retries < 20) {
        retries++;
        setTimeout(run, 1000);
      }
    });
  }

  let lastUrl = location.href;
  new MutationObserver(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      retries = 0;
      panelClosed = false;
      document.querySelectorAll('.mb-avg-badge').forEach(el => el.remove());
      setTimeout(run, 800);
    }
    const now = Date.now();
    if (now - lastProcessed > 2500) {
      lastProcessed = now;
      setTimeout(run, 600);
    }
  }).observe(document.body, { childList: true, subtree: true });

  document.readyState === 'loading'
    ? document.addEventListener('DOMContentLoaded', run)
    : run();

})();
