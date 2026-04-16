// popup.js — 权重配置逻辑

const COLORS = ['#A2C400','#e91e63','#2196f3','#ff9800','#9c27b0','#00bcd4','#f44336','#4caf50'];

let config = {
  labels: [],      // [{name, weight}]
  convertMode: 'percent'
};

// ── 读取已保存配置 ────────────────────────────────────────────────────
chrome.storage.local.get('gpaConfig', (res) => {
  if (res.gpaConfig) {
    config = res.gpaConfig;
  } else {
    // 默认预设
    config.labels = [
      { name: '家庭作业', weight: 1 }
    ];
  }
  render();
  document.getElementById('convert-mode').value = config.convertMode || 'percent';
});

// ── 渲染标签列表 ──────────────────────────────────────────────────────
function render() {
  const list = document.getElementById('label-list');
  list.innerHTML = '';

  config.labels.forEach((item, idx) => {
    const color = COLORS[idx % COLORS.length];
    const row = document.createElement('div');
    row.className = 'label-row';
    row.innerHTML = `
      <div class="dot" style="background:${color}"></div>
      <span class="label-name">${item.name}</span>
      <label>权重</label>
      <input type="number" value="${item.weight}" min="0" step="0.1"
             data-idx="${idx}" class="weight-input" />
      <button class="del-btn" data-idx="${idx}">✕</button>
    `;
    list.appendChild(row);
  });

  // 权重变化
  list.querySelectorAll('.weight-input').forEach(inp => {
    inp.addEventListener('change', e => {
      const idx = +e.target.dataset.idx;
      config.labels[idx].weight = parseFloat(e.target.value) || 0;
    });
  });

  // 删除按钮
  list.querySelectorAll('.del-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      const idx = +e.target.dataset.idx;
      config.labels.splice(idx, 1);
      render();
    });
  });
}

// ── 添加新标签 ────────────────────────────────────────────────────────
document.getElementById('add-btn').addEventListener('click', () => {
  const nameEl   = document.getElementById('new-label');
  const weightEl = document.getElementById('new-weight');
  const name   = nameEl.value.trim();
  const weight = parseFloat(weightEl.value) || 1;

  if (!name) { nameEl.focus(); return; }
  if (config.labels.find(l => l.name === name)) {
    nameEl.select();
    return;
  }

  config.labels.push({ name, weight });
  nameEl.value   = '';
  weightEl.value = '1';
  render();
});

// 回车也能添加
document.getElementById('new-label').addEventListener('keydown', e => {
  if (e.key === 'Enter') document.getElementById('add-btn').click();
});

// ── 保存 ──────────────────────────────────────────────────────────────
document.getElementById('save-btn').addEventListener('click', () => {
  config.convertMode = document.getElementById('convert-mode').value;

  chrome.storage.local.set({ gpaConfig: config }, () => {
    const toast = document.getElementById('toast');
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 2500);
  });
});

// ── 重置 ──────────────────────────────────────────────────────────────
document.getElementById('reset-btn').addEventListener('click', () => {
  config = {
    labels: [{ name: '家庭作业', weight: 1 }],
    convertMode: 'percent'
  };
  render();
  document.getElementById('convert-mode').value = 'percent';
});
