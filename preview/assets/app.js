(() => {
  'use strict'

  const $ = (sel, root = document) => root.querySelector(sel)
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel))
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]))
  const page = document.body.dataset.page
  const base = document.body.dataset.base || '/'
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v))

  const LEVEL_NAMES = { L0: '尚未验证', L1: '初步接触', L2: '理解原理', L3: '辅助应用', L4: '独立应用', L5: '知识迁移' }
  const STATUS_LABEL = { candidate: '待探索候选', exploring: '已学习待验证', learned: '已有掌握证据' }
  const statusLabel = s => STATUS_LABEL[s] || STATUS_LABEL.candidate

  /* ---------------- Header state ---------------- */
  const header = $('.site-header')
  function onHeaderScroll() {
    if (header) header.classList.toggle('is-scrolled', window.scrollY > 8)
  }
  window.addEventListener('scroll', onHeaderScroll, { passive: true })
  onHeaderScroll()

  /* ---------------- Reading progress + TOC ---------------- */
  function initReading() {
    const article = $('#lesson-article')
    const tocLinks = $$('[data-toc-link]')
    const sections = $$('[data-section]')
    if (!article) return
    let ticking = false
    function update() {
      ticking = false
      const rect = article.getBoundingClientRect()
      const vh = window.innerHeight || 800
      const total = Math.max(1, rect.height - vh * 0.45)
      const progress = clamp((110 - rect.top) / total, 0, 1)
      document.documentElement.style.setProperty('--read-progress', progress.toFixed(4))
      let active = sections[0]?.id
      for (const sec of sections) {
        if (sec.getBoundingClientRect().top <= 150) active = sec.id
      }
      for (const link of tocLinks) link.classList.toggle('is-active', link.dataset.tocLink === active)
    }
    function requestUpdate() {
      if (ticking) return
      ticking = true
      requestAnimationFrame(update)
    }
    window.addEventListener('scroll', requestUpdate, { passive: true })
    window.addEventListener('resize', requestUpdate)
    update()
    initLabs()
    if (/^s\d\d$/.test(location.hash.slice(1))) {
      requestAnimationFrame(() => {
        const target = document.getElementById(location.hash.slice(1))
        if (!target) return
        try { target.scrollIntoView({ block: 'start', behavior: 'instant' }) } catch { target.scrollIntoView() }
        update()
      })
    }
  }

  /* ---------------- Labs ---------------- */
  let labCounter = 0
  const fmtNum = (v, digits = 1) => {
    const r = Math.round(Number(v) * 10 ** digits) / 10 ** digits
    return Number.isInteger(r) ? String(r) : r.toFixed(digits).replace(/0+$/, '').replace(/\.$/, '')
  }
  const signed = (v, digits = 1) => (v > 0 ? '+' : v < 0 ? '−' : '') + fmtNum(Math.abs(v), digits)
  const noteFor = (notes, x) => (notes || []).find(n => (n.min === undefined || x >= n.min) && (n.max === undefined || x <= n.max))?.text || ''

  function labShell(cfg, innerHtml, unit) {
    const id = `lab-range-${++labCounter}`
    return `<div class="lab-inner">
      <div class="lab-top"><span class="lab-kicker">动手推演</span><span class="lab-sim">本地模拟 · 不保存操作</span></div>
      <div class="lab-control">
        <label for="${id}"><span>${esc(cfg.xLabel)}</span><b data-x-value></b></label>
        <input class="lab-range" id="${id}" type="range" min="${cfg.min}" max="${cfg.max}" step="${cfg.step}" value="${cfg.value}" aria-label="${esc(cfg.xLabel)}">
        <div class="lab-range-labels" aria-hidden="true"><span>${esc(`${cfg.min}${unit}`)}</span><span>${esc(`${cfg.max}${unit}`)}</span></div>
      </div>
      <div class="lab-output">${innerHtml}</div>
      <p class="lab-note" data-note></p>
    </div>`
  }

  function initTwoByTwo(cfg) {
    const unit = ' 轮'
    const rounds = cfg.rounds
    const platformHtml = [
      { p: cfg.platformA, key: 'a' },
      { p: cfg.platformB, key: 'b' }
    ].map(({ p, key }) => `<div class="platform-card" data-platform="${key}">
      <div class="platform-title"><b>${esc(p.name)}</b><span>每格 ${rounds} 轮</span></div>
      <div class="mem-row"><div class="mem-label"><span>内存 A</span><b data-count="${key}-0"></b></div><div class="dot-grid" data-dots="${key}-0" aria-hidden="true"></div></div>
      <div class="mem-row"><div class="mem-label"><span>内存 B</span><b data-count="${key}-1"></b></div><div class="dot-grid" data-dots="${key}-1" aria-hidden="true"></div></div>
    </div>`).join('')
    const output = `<div class="platforms">${platformHtml}</div>
      <div class="dot-legend"><span><i></i>实心 = 失败轮</span><span><i class="hollow"></i>空心 = 正常轮</span></div>
      <div class="lab-result-row" style="margin-top:16px">
        <div><div class="lab-result-label">平台乙上，换用 B 的改善幅度</div><div class="lab-result-value" data-delta></div></div>
        <span class="lab-tag" data-tag></span>
      </div>
      <div class="delta-scale" aria-hidden="true">
        <div class="delta-track"></div>
        <div class="delta-zero" style="left:60%"></div>
        <div class="delta-marker" data-marker></div>
        <div class="delta-ticks"><span>−30</span><span>0</span><span>+20</span></div>
      </div>`
    return {
      html: labShell(cfg, output, unit),
      setup(root) {
        const input = $('.lab-range', root)
        const xOut = $('[data-x-value]', root)
        const deltaEl = $('[data-delta]', root)
        const tagEl = $('[data-tag]', root)
        const marker = $('[data-marker]', root)
        const noteEl = $('[data-note]', root)
        const dotGrids = {}
        $$('.dot-grid', root).forEach(grid => {
          grid.innerHTML = Array.from({ length: rounds }, () => '<i></i>').join('')
          dotGrids[grid.dataset.dots] = grid
        })
        function paintRow(key, count) {
          const grid = dotGrids[key]
          if (!grid) return
          Array.from(grid.children).forEach((dot, i) => dot.classList.toggle('is-fail', i < count))
          const countEl = $(`[data-count="${key}"]`, root)
          if (countEl) countEl.textContent = `${count} 轮 · ${Math.round(count / rounds * 100)}%`
        }
        function update(x) {
          x = Number(x)
          xOut.textContent = `x = ${x}${unit}`
          paintRow('a-0', cfg.platformA.memoryA)
          paintRow('a-1', cfg.platformA.memoryB)
          paintRow('b-0', cfg.platformB.memoryA)
          paintRow('b-1', x)
          const delta = (cfg.platformB.memoryA - x) * 100 / rounds
          deltaEl.innerHTML = `${signed(delta)}<small>个百分点</small>`
          deltaEl.className = 'lab-result-value ' + (delta > 0 ? 'is-positive' : delta < 0 ? 'is-negative' : 'is-neutral')
          tagEl.textContent = x < cfg.platformB.memoryA ? '乙上 B 更稳' : x === cfg.platformB.memoryA ? '乙上打平' : '乙上 A 更稳'
          marker.style.left = `${clamp((delta + 30) / 50 * 100, 0, 100)}%`
          let note = ''
          if (x < cfg.platformB.memoryA) note = `x = ${x} 时，乙上 B 的失败率是 ${x * 5}%，比 A 的 20% 低 ${Math.abs(delta)} 个百分点。平台甲也偏向 B，但两边的收益并不一样大。`
          else if (x === cfg.platformB.memoryA) note = `x = ${x} 时，乙上两套内存都失败 20%，打平。平台甲上 B 仍然更稳——放在一起看，方向取决于平台。`
          else if (x < cfg.max) note = `x = ${x} 时，乙上换 B 反而多失败 ${Math.abs(delta)} 个百分点；平台甲上 B 却更稳。只看总体，就会把两个相反的方向平均掉。`
          else note = `x = 10 时，乙上 A 反而更稳：B 比 A 多失败 30 个百分点（50% 对 20%）。此时合并两个平台：A 失败 8 + 4 = 12 轮，B 失败 2 + 10 = 12 轮，总体都是 30%——分开看方向相反，合并后却完全打平。`
          noteEl.textContent = note
        }
        input.addEventListener('input', () => update(input.value))
        update(input.value)
      }
    }
  }

  function initPosterior(cfg) {
    const output = `<div class="post-stats">
        <div class="post-stat"><span>真患者（每万人）</span><b data-post="sick"></b></div>
        <div class="post-stat"><span>被检出（真阳性）</span><b data-post="tp"></b></div>
        <div class="post-stat"><span>健康者被误报</span><b data-post="fp"></b></div>
        <div class="post-stat"><span>全部阳性人数</span><b data-post="all"></b></div>
      </div>
      <div class="post-bar-label"><span>所有拿到阳性结果的人</span><span data-post="ratio"></span></div>
      <div class="post-bar" data-post="bar" role="img" aria-label="阳性结果中真患者与假阳性的比例"><span class="seg-tp" data-post="segTp"></span><span class="seg-fp" data-post="segFp"></span></div>
      <div class="post-legend"><span><i style="background:#D6B777"></i>真患者（真阳性）</span><span><i style="background:#CC7B58"></i>健康者（假阳性）</span></div>
      <div class="lab-result-row">
        <div><div class="lab-result-label">一次阳性后，真正患病的概率</div><div class="lab-result-value" data-post="post"></div></div>
        <span class="lab-tag" data-post="tag"></span>
      </div>`
    return {
      html: labShell(cfg, output, cfg.unit || ''),
      setup(root) {
        const input = $('.lab-range', root)
        const xOut = $('[data-x-value]', root)
        const noteEl = $('[data-note]', root)
        const get = key => $(`[data-post="${key}"]`, root)
        function update(x) {
          x = Number(x)
          xOut.textContent = `${x}${cfg.unit || ''}`
          const prior = x / 100
          const sick = cfg.population * prior
          const tp = sick * cfg.sensitivity
          const fp = cfg.population * (1 - prior) * cfg.falsePositive
          const all = tp + fp
          const post = tp / all * 100
          get('sick').textContent = fmtNum(sick, 0)
          get('tp').textContent = fmtNum(tp, 0)
          get('fp').textContent = fmtNum(fp, 0)
          get('all').textContent = fmtNum(all, 0)
          get('segTp').style.width = `${post}%`
          get('segFp').style.width = `${100 - post}%`
          get('ratio').textContent = `真患者占 ${fmtNum(post)}%`
          get('bar').setAttribute('aria-label', `阳性者中真患者约占 ${fmtNum(post)}%，假阳性约占 ${fmtNum(100 - post)}%`)
          get('post').innerHTML = `${fmtNum(post, 2)}<small>%</small>`
          get('tag').textContent = post < 30 ? '阳性大多仍是假警报' : post < 50 ? '还不到一半' : post < 70 ? '超过一半，但仍不是定论' : '更可能是真患者'
          noteEl.textContent = `患病比例 ${x}% 时，每 ${fmtNum(cfg.population, 0)} 人里约有 ${fmtNum(tp, 0)} 名真患者被检出，同时有 ${fmtNum(fp, 0)} 名健康者被误报。所有阳性者里，真患者占 ${fmtNum(post, 2)}%。检测没变，变的是人群的起点。`
        }
        input.addEventListener('input', () => update(input.value))
        update(input.value)
      }
    }
  }

  function lineSvg(cfg, xs, ys, idx) {
    const W = 640, H = 230, L = 44, R = 16, T = 14, B = 27
    const yMin = cfg.yMin !== undefined ? cfg.yMin : Math.min(0, ...ys)
    const yMax = cfg.yMax !== undefined ? cfg.yMax : Math.max(...ys)
    const spanY = (yMax - yMin) || 1
    const spanX = (cfg.max - cfg.min) || 1
    const sx = x => L + (x - cfg.min) / spanX * (W - L - R)
    const sy = y => T + (1 - (y - yMin) / spanY) * (H - T - B)
    const zero = Math.max(yMin, Math.min(0, yMax))
    const baseY = sy(zero)
    const points = xs.map((x, i) => [sx(x), sy(ys[i])])
    const linePath = points.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ')
    const areaPath = `${linePath} L${points.at(-1)[0].toFixed(1)} ${baseY.toFixed(1)} L${points[0][0].toFixed(1)} ${baseY.toFixed(1)} Z`
    let grid = ''
    for (let i = 0; i <= 4; i++) {
      const v = yMin + spanY * i / 4
      const y = sy(v)
      grid += `<line class="grid-line" x1="${L}" y1="${y.toFixed(1)}" x2="${W - R}" y2="${y.toFixed(1)}"/><text class="axis-text" x="${L - 7}" y="${(y + 3.5).toFixed(1)}" text-anchor="end">${fmtNum(v, 1)}</text>`
    }
    const zeroLine = yMin < 0 && yMax > 0 ? `<line class="zero-line" x1="${L}" y1="${baseY.toFixed(1)}" x2="${W - R}" y2="${baseY.toFixed(1)}"/>` : ''
    const midX = (cfg.min + cfg.max) / 2
    const xTicks = [cfg.min, midX, cfg.max].map((x, i) => `<text class="axis-text" x="${sx(x).toFixed(1)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}">${fmtNum(x, 1)}</text>`).join('')
    const [cx, cy] = points[idx]
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(cfg.yLabel)}随${esc(cfg.xLabel)}变化">
      <defs><linearGradient id="labAreaGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D6B777" stop-opacity=".34"/><stop offset="1" stop-color="#D6B777" stop-opacity=".02"/></linearGradient></defs>
      ${grid}${zeroLine}
      <path class="series-area" d="${areaPath}"/>
      <path class="series-line" d="${linePath}"/>
      <line class="guide-line" x1="${cx.toFixed(1)}" y1="${T}" x2="${cx.toFixed(1)}" y2="${H - B}"/>
      <circle class="current-halo" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="10"/>
      <circle class="current-dot" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="5"/>
      ${xTicks}
    </svg>`
  }

  function initSliderLine(cfg) {
    const xs = cfg.values.map((_, i) => cfg.min + i * cfg.step)
    const output = `<div class="lab-result-row"><div><div class="lab-result-label">${esc(cfg.resultLabel)}</div><div class="lab-result-value" data-value></div></div></div><div class="chart-line" data-chart></div>`
    return {
      html: labShell(cfg, output, cfg.unit || ''),
      setup(root) {
        const input = $('.lab-range', root)
        const xOut = $('[data-x-value]', root)
        const valueEl = $('[data-value]', root)
        const chartEl = $('[data-chart]', root)
        const noteEl = $('[data-note]', root)
        function update(x) {
          x = Number(x)
          xOut.textContent = `${x}${cfg.unit || ''}`
          const idx = clamp(Math.round((x - cfg.min) / cfg.step), 0, cfg.values.length - 1)
          const v = cfg.values[idx]
          const suffix = (cfg.resultSuffix || '').trim()
          valueEl.innerHTML = `${cfg.resultPrefix || ''}${fmtNum(v, 2)}${suffix ? `<small>${esc(suffix)}</small>` : ''}`
          valueEl.className = 'lab-result-value ' + (v < 0 ? 'is-negative' : 'is-neutral')
          chartEl.innerHTML = lineSvg(cfg, xs, cfg.values, idx)
          noteEl.textContent = noteFor(cfg.notes, x)
        }
        input.addEventListener('input', () => update(input.value))
        update(input.value)
      }
    }
  }

  function initSliderBars(cfg) {
    const allVals = cfg.series.flatMap(s => s.values)
    const minV = Math.min(0, ...allVals)
    const maxV = Math.max(0, ...allVals, cfg.yMax || 0)
    const range = (maxV - minV) || 1
    const zeroPct = ((0 - minV) / range) * 100
    const output = `<div class="chart-bars" data-bars role="img"></div>
      <div class="lab-result-row" style="margin-top:16px">
        <div><div class="lab-result-label">${esc(cfg.resultLabel)}</div><div class="lab-result-value" data-value></div></div>
      </div>`
    return {
      html: labShell(cfg, output, cfg.unit || ''),
      setup(root) {
        const input = $('.lab-range', root)
        const xOut = $('[data-x-value]', root)
        const valueEl = $('[data-value]', root)
        const barsEl = $('[data-bars]', root)
        const noteEl = $('[data-note]', root)
        barsEl.innerHTML = cfg.series.map((s, si) => `<div class="chart-bar-col">
          <span class="chart-bar-value" data-bar-value="${si}"></span>
          <div class="chart-bar-track" style="position:relative"><span class="bar-zero-line" style="position:absolute;left:0;right:0;top:${zeroPct}%;height:1px;background:#9B958A"></span><span class="chart-bar-fill" data-bar-fill="${si}" style="background:${esc(s.color)};position:absolute;left:20%;right:20%"></span></div>
          <span class="chart-bar-name">${esc(s.name)}</span>
        </div>`).join('')
        function update(x) {
          x = Number(x)
          xOut.textContent = `${x}${cfg.unit || ''}`
          const idx = clamp(Math.round((x - cfg.min) / cfg.step), 0, cfg.series[0].values.length - 1)
          cfg.series.forEach((s, si) => {
            const v = s.values[idx]
            const fill = $(`[data-bar-fill="${si}"]`, barsEl)
            const yPct = ((v - minV) / range) * 100
            if (v >= 0) {
              fill.style.top = `${clamp(yPct, 0, 100)}%`
              fill.style.height = `${clamp(yPct - zeroPct, 0, 100)}%`
              fill.style.bottom = 'auto'
            } else {
              fill.style.top = `${zeroPct}%`
              fill.style.height = `${clamp(zeroPct - yPct, 0, 100)}%`
              fill.style.bottom = 'auto'
            }
            $(`[data-bar-value="${si}"]`, barsEl).textContent = fmtNum(v, 2)
          })
          const mode = cfg.resultMode || 'series1MinusSeries0'
          const diff = mode === 'series0MinusSeries1' ? cfg.series[0].values[idx] - cfg.series[1].values[idx] : cfg.series[1].values[idx] - cfg.series[0].values[idx]
          const suffix = (cfg.resultSuffix || '').trim()
          if (diff === 0) valueEl.innerHTML = `0${suffix ? `<small>${esc(suffix)}</small>` : ''}`
          else valueEl.innerHTML = `${signed(diff, 2)}${suffix ? `<small>${esc(suffix)}</small>` : ''}`
          valueEl.className = 'lab-result-value ' + (diff > 0 ? 'is-positive' : diff < 0 ? 'is-negative' : 'is-neutral')
          barsEl.setAttribute('aria-label', cfg.series.map((s, si) => `${s.name} ${fmtNum(s.values[idx])}`).join('，'))
          noteEl.textContent = noteFor(cfg.notes, x)
        }
        input.addEventListener('input', () => update(input.value))
        update(input.value)
      }
    }
  }

  function initLabs() {
    $$('[data-lab]').forEach(lab => {
      const cfgNode = $('.lab-config', lab)
      const mount = $('.lab-mount', lab)
      if (!cfgNode || !mount) return
      let cfg
      try { cfg = JSON.parse(cfgNode.textContent) } catch { return }
      let built
      if (cfg.kind === 'two-by-two') built = initTwoByTwo(cfg)
      else if (cfg.kind === 'posterior') built = initPosterior(cfg)
      else if (cfg.kind === 'slider-line') built = initSliderLine(cfg)
      else if (cfg.kind === 'slider-bars') built = initSliderBars(cfg)
      if (!built) return
      mount.innerHTML = built.html
      built.setup(mount)
    })
  }

  /* ---------------- Atlas ---------------- */
  function levelBadgeHtml(level, simulated) {
    if (!level || level === 'L0') return `<span class="level-badge level-none level-l0">L0 · 尚未验证</span>`
    return `<span class="level-badge level-${esc(level.toLowerCase())}">${esc(level)} · ${esc(LEVEL_NAMES[level] || level)}</span>`
  }

  function forgettingLabel(n) {
    if (!n.level || n.level === 'L0' || !n.evidenceCount) return '未验证'
    if (n.forgettingRisk === '较高') return '较高 · 建议重新验证'
    if (n.forgettingRisk === '中') return '中 · 建议按计划复习'
    if (n.forgettingRisk === '低') return '低 · 保持观察'
    return '—'
  }

  function initAtlas() {
    const dataNode = $('#atlas-data')
    if (!dataNode) return
    const data = JSON.parse(dataNode.textContent)
    const simulated = data.simulated === true
    const b = data.base || base
    const svg = $('#atlas-graph')
    const edgesG = $('#graph-edges')
    const nodesG = $('#graph-nodes')
    const viewportG = $('#graph-viewport') || svg
    const panel = $('#atlas-panel')
    const domainButtons = $$('[data-graph-domain]')
    const jumpButtons = $$('[data-domain-jump]')
    const viewButtons = $$('[data-graph-view]')
    const depthButtons = $$('[data-local-depth]')
    const localControls = $('[data-local-controls]')
    const localNotice = $('#graph-local-notice')
    const graphLayout = $('#atlas-graph-layout')
    const listView = $('#graph-list-view')
    const listTbody = $('#graph-list-tbody')
    const listSummary = $('#graph-list-summary')
    const searchInput = $('#graph-search')
    const searchResults = $('#graph-search-results')
    const disciplineSelect = $('#graph-discipline-filter')
    const labelsToggle = $('#graph-toggle-labels')
    const transferToggle = $('#graph-show-transfers')
    const stageHint = $('.graph-mobile-hint')
    const stageHintText = stageHint || (() => { const el = document.createElement('p'); el.className = 'graph-desktop-hint'; svg.parentNode.insertBefore(el, svg); return el })()

    const nodeById = new Map(data.nodes.map(n => [n.id, n]))
    const domainById = new Map(data.domains.map(d => [d.id, d]))
    const edges = data.edges || []
    const transfers = data.transfers || []
    const lessonsByNode = data.lessonsByNode || {}

    let domainFilter = 'all'
    let disciplineFilter = 'all'
    let viewMode = 'global'
    let localDepth = 1
    let showAllLabels = data.nodes.length <= 120
    let showTransfers = false
    let hoverId = null
    const initialHash = decodeURIComponent(location.hash.slice(1))
    let selectedId = nodeById.has(initialHash) ? initialHash : (nodeById.has(data.todayNodeId) ? data.todayNodeId : (data.nodes[0]?.id || null))

    // Pan & zoom state in viewBox coordinate space
    let viewBoxW = data.canvas?.w || 1080, viewBoxH = data.canvas?.h || 760
    function syncViewBoxSize() {
      viewBoxW = data.canvas?.w || 1080
      viewBoxH = data.canvas?.h || 760
      svg.setAttribute('viewBox', `0 0 ${viewBoxW} ${viewBoxH}`)
    }
    syncViewBoxSize()
    let pan = { x: 0, y: 0, k: 1 }
    let compactLabels = data.nodes.length > 120
    const MAX_RENDERED_NODES = 380

    function applyTransform() {
      viewportG.setAttribute('transform', `translate(${pan.x.toFixed(2)} ${pan.y.toFixed(2)}) scale(${pan.k.toFixed(4)})`)
    }

    // Initial view: for <=60 nodes show full map; for >300 nodes focus near selected node at k=1.2 (visible <= MAX_RENDERED_NODES)
    function initViewTransform() {
      if (data.nodes.length <= 60 || !selectedId) {
        pan = { x: 0, y: 0, k: 1 }
      } else {
        const focusNode = nodeById.get(selectedId) || data.nodes[0]
        if (focusNode && data.nodes.length > 300) {
          const k = 1.2
          pan = { k, x: viewBoxW / 2 - focusNode.x * k, y: viewBoxH / 2 - focusNode.y * k }
          if (localNotice) {
            localNotice.hidden = false
            localNotice.textContent = `大图谱初始视图聚焦当前选中节点「${focusNode.title}」附近（缩放 ${k} 倍）。点击「⤢ 适应全图」查看完整图谱，或用搜索 / 局部视图 / 列表探索。`
          }
        } else {
          pan = { x: 0, y: 0, k: 1 }
        }
      }
      applyTransform()
    }
    applyTransform()

    function resetFit() {
      pan = { x: 0, y: 0, k: 1 }
      applyTransform()
      scheduleCullRender()
      if (localNotice) localNotice.hidden = true
    }

    function zoomToSelected() {
      if (!selectedId) { resetFit(); return }
      const n = nodeById.get(selectedId)
      if (!n) { resetFit(); return }
      const k = data.nodes.length > 300 ? 1.2 : 1.1
      pan = { k, x: viewBoxW / 2 - n.x * k, y: viewBoxH / 2 - n.y * k }
      applyTransform()
      scheduleCullRender()
    }

    // Bounding box fit for visible nodes (local view / fit button on subset)
    function fitToNodes(list) {
      if (!list || !list.length) { resetFit(); return }
      const xs = list.map(n => n.x), ys = list.map(n => n.y)
      const minX = Math.min(...xs) - 70, maxX = Math.max(...xs) + 70
      const minY = Math.min(...ys) - 70, maxY = Math.max(...ys) + 70
      const spanX = Math.max(120, maxX - minX), spanY = Math.max(120, maxY - minY)
      // Allow zooming out down to 0.05 so "fit all" on large maps can show the whole layout
      const k = clamp(Math.min(viewBoxW / spanX, viewBoxH / spanY) * 0.92, 0.03, 3.5)
      const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2
      pan = { k, x: viewBoxW / 2 - cx * k, y: viewBoxH / 2 - cy * k }
      applyTransform()
      scheduleCullRender()
    }

    // Precompute node neighbors for fast lookups (avoid O(N*E) per render at 3000 nodes)
    const neighborsById = new Map()
    const edgesByNode = new Map()
    for (const e of edges) {
      if (!neighborsById.has(e.from)) neighborsById.set(e.from, new Set())
      if (!neighborsById.has(e.to)) neighborsById.set(e.to, new Set())
      neighborsById.get(e.from).add(e.to)
      neighborsById.get(e.to).add(e.from)
      if (!edgesByNode.has(e.from)) edgesByNode.set(e.from, [])
      if (!edgesByNode.has(e.to)) edgesByNode.set(e.to, [])
      edgesByNode.get(e.from).push(e)
      edgesByNode.get(e.to).push(e)
    }

    function matchesFilters(n) {
      const inDomain = domainFilter === 'all' || (n.domains || []).includes(domainFilter)
      const inDisc = disciplineFilter === 'all' || n.discipline === disciplineFilter || (n.disciplines || []).includes(disciplineFilter)
      return inDomain && inDisc
    }

    function matchesQuery(n, q) {
      if (!q) return true
      q = q.trim().toLowerCase()
      if (!q) return true
      const hay = [n.title, n.english, n.id, ...(n.aliases || [])].join(' ').toLowerCase()
      return hay.includes(q)
    }

    function searchMatches(q) {
      return data.nodes.filter(n => matchesQuery(n, q) && matchesFilters(n))
    }

    // BFS neighborhood for local view
    function localSubgraph(centerId, depth) {
      const seen = new Set([centerId])
      let frontier = [centerId]
      for (let d = 0; d < depth; d++) {
        const next = []
        for (const id of frontier) {
          const nbrs = neighborsById.get(id)
          if (!nbrs) continue
          for (const nb of nbrs) {
            if (!seen.has(nb)) { seen.add(nb); next.push(nb) }
          }
        }
        frontier = next
        if (seen.size > 4000) break
      }
      return data.nodes.filter(n => seen.has(n.id) && matchesFilters(n))
    }

    function nodeMatchesDomainOrLocal(n, activeSubgraphIds) {
      if (viewMode === 'local') return activeSubgraphIds.has(n.id)
      return matchesFilters(n)
    }

    function edgeGeometry(e, i) {
      const a = nodeById.get(e.from), b = nodeById.get(e.to)
      if (!a || !b) return { d: '', lx: 0, ly: 0 }
      const dx = b.x - a.x, dy = b.y - a.y
      const len = Math.hypot(dx, dy) || 1
      const sign = i % 2 === 0 ? 1 : -1
      const bend = Math.min(22, len * 0.13) * sign
      const nx = -dy / len, ny = dx / len
      const cx = (a.x + b.x) / 2 + nx * bend, cy = (a.y + b.y) / 2 + ny * bend
      // Place edge label offset outward along normal (>=16px) and clamp away from both node centers by radius+22px
      let lx = (a.x + 2 * cx + b.x) / 4 + nx * 18 * sign
      let ly = (a.y + 2 * cy + b.y) / 4 + ny * 18 * sign
      for (const n of [a, b]) {
        const ox = lx - n.x, oy = ly - n.y
        const dist = Math.hypot(ox, oy) || 1
        const minR = (n.size || 20) + 24
        if (dist < minR) { lx = n.x + (ox / dist) * minR; ly = n.y + (oy / dist) * minR }
      }
      return { d: `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`, lx: lx.toFixed(1), ly: ly.toFixed(1) }
    }

    function panelHtml(id) {
      const node = nodeById.get(id)
      if (!node) {
        return `<div class="panel-inner"><p class="panel-overline">图谱总览</p><h3>点一个节点开始</h3><p class="panel-short">每个圆点是一个知识节点，颜色代表主要领域。点击节点或右侧关系项即可切换；支持局部一阶/二阶视图与列表精确查询。</p><div class="panel-definition"><span>怎么读这张图</span><p>理论关系分 8 类：前置、包含、对比、应用、因果、共同机制、理论冲突与跨域联系。连线表示知识之间的联系，不表示你已经完成个人迁移。</p></div><h4>节点总数 <span>${data.nodes.length}</span></h4></div>`
      }
      const color = domainById.get(node.domains[0])?.color || '#2F7A63'
      const relEdges = edgesByNode.get(id) || []
      const related = relEdges.map(e => {
        const isOut = e.from === id
        const otherId = isOut ? e.to : e.from
        return { other: otherId, e, dir: e.directional ? (isOut ? '本节点 → 对方' : '对方 → 本节点') : '双向辨析' }
      }).filter(r => nodeById.has(r.other))

      const lessons = lessonsByNode[id] || []
      const domainChipsHtml = (node.domains || []).map(dId => {
        const d = domainById.get(dId)
        return d ? `<span class="domain-chip" style="--dot:${d.color}"><i></i>${esc(d.name)}</span>` : ''
      }).join('')
      const relatedHtml = related.map((r, i) => {
        const onode = nodeById.get(r.other)
        const innerBtn = `<button type="button" class="rel-node-btn" data-select-node="${esc(r.other)}"><span class="rel-badge">${esc(r.e.label || r.e.relation || '关联')}</span><b>${esc(onode.title)}</b><small>${esc(r.dir)}</small></button>`
        const detail = `<p class="panel-rel-exp">${esc(r.e.explanation || '两个概念之间存在值得留意的联系。')}</p><details class="panel-rel-details"><summary>依据与适用条件</summary><p><strong>建立依据：</strong>${esc(r.e.basis || '—')}</p><p><strong>适用条件：</strong>${esc(r.e.conditions || '未特别限定')}</p></details>`
        return i < 3
          ? `<li class="panel-related-card">${innerBtn}${detail}</li>`
          : `<li class="panel-related-card"><details><summary>${innerBtn}</summary>${detail}</details></li>`
      }).join('')

      const firstL = lessons.slice(0, 3).map(l => `<li><a href="${esc(l.href)}"><span>${esc(l.date.slice(5).replace('-', '.'))}</span><b>${esc(l.title)}</b></a></li>`).join('')
      const moreL = lessons.slice(3).map(l => `<li class="lesson-extra" hidden><a href="${esc(l.href)}"><span>${esc(l.date.slice(5).replace('-', '.'))}</span><b>${esc(l.title)}</b></a></li>`).join('')
      const expandBtn = lessons.length > 3 ? `<button type="button" class="text-button lesson-expand-btn" data-expand-lessons data-total="${lessons.length}" aria-expanded="false">查看全部 ${lessons.length} 节相关课程</button>` : ''

      const hist = node.history || []
      const histHtml = hist.length
        ? `<ul class="panel-history-list">${hist.map(h => `<li><b>${esc(h.level)}</b><span>${esc(h.at)}</span>${h.evidenceId ? `<a href="${b}profile/#${encodeURIComponent(h.evidenceId)}">查看证据 →</a>` : ''}</li>`).join('')}</ul>`
        : '<p class="panel-muted">暂无等级变化记录 · 获得反馈后记录</p>'

      const cases = Array.isArray(node.cases) ? node.cases.map(c => typeof c === 'string' ? c : c.title).filter(Boolean) : []
      const nTransfers = transfers.filter(t => t.nodeId === id)
      const st = node.status || (node.level && node.level !== 'L0' ? 'learned' : 'candidate')
      const highest = node.highestLevel || node.level || 'L0'
      const lv = node.level || 'L0'

      return `<div class="panel-inner" style="--node-color:${color}">
        <p class="panel-overline">知识节点 <span>${esc(node.id)}</span></p>
        <h3>${esc(node.title)}</h3>
        ${node.english ? `<p class="panel-english">${esc(node.english)}</p>` : ''}
        <p class="panel-short">${esc(node.short)}</p>
        <div class="panel-tags"><span class="domain-chips">${domainChipsHtml}</span></div>
        <div class="panel-badges-row"><span class="status-badge status-${esc(st)}">${esc(statusLabel(st))}</span><span class="meta-inline">学科：${esc(node.discipline || '—')}</span></div>
        <div class="panel-stats">
          <div><span>掌握等级（当前 / 最高）</span><strong class="lv-inline">${levelBadgeHtml(lv, simulated)} <small>/ ${esc(highest)}</small></strong></div>
          <div><span>最近验证</span><strong>${esc(node.lastVerifiedAt || node.lastVerified || '—')}</strong></div>
          <div><span>证据 / 课程</span><strong>${node.evidenceCount || 0} 条 · ${node.lessonCount || lessons.length || 0} 节</strong></div>
          <div><span>遗忘风险与复习</span><strong class="risk-inline">${esc(forgettingLabel(node))}</strong></div>
        </div>
        ${node.nextReview ? `<p class="panel-review">下次复习建议：${esc(node.nextReview)}</p>` : ''}
        <div class="panel-definition"><span>完整概念定义</span><p>${esc(node.definition || node.short)}</p></div>
        <h4>等级变化历史 <span>${hist.length}</span></h4>
        ${histHtml}
        <h4>关联知识列表 <span>${related.length}</span></h4>
        ${related.length ? `<ul class="panel-related-rich">${relatedHtml}</ul>` : '<p class="panel-muted">暂无直接关联关系</p>'}
        ${cases.length ? `<h4>相关案例 <span>${cases.length}</span></h4><div class="panel-cases">${cases.map(c => `<span class="case-pill">${esc(c)}</span>`).join('')}<small>教学案例（不等同于知识节点）</small></div>` : ''}
        <h4>相关课程 <span>${lessons.length}</span></h4>
        ${lessons.length ? `<ul class="panel-lessons" data-lesson-list>${firstL}${moreL}</ul>${expandBtn}` : '<p class="panel-muted">暂无相关课程</p>'}
        ${nTransfers.length ? `<h4>已验证个人迁移 <span>${nTransfers.length}</span></h4><ul class="panel-transfers">${nTransfers.map(t => `<li><strong>${esc(t.fromContext)} → ${esc(t.toContext)}</strong><p>${esc(t.explanation)}</p><a href="${b}profile/#${encodeURIComponent(t.verifiedBy)}">验证证据 →</a></li>`).join('')}</ul>` : ''}
        <div class="panel-evidence-link"><a class="text-link" href="${b}profile/?node=${encodeURIComponent(id)}">${simulated ? '在学习档案查看该节点全部模拟证据' : '在学习档案查看该节点全部证据'}（${node.evidenceCount || 0} 条）→</a></div>
      </div>`
    }

    let currentRenderNodes = []
    let cullQueued = false

    function render() {
      applyTransform()
      const selected = selectedId ? nodeById.get(selectedId) : null

      // View buttons & local controls visibility
      viewButtons.forEach(btn => btn.classList.toggle('active', btn.dataset.graphView === viewMode))
      depthButtons.forEach(btn => btn.classList.toggle('active', Number(btn.dataset.localDepth) === localDepth))
      if (localControls) localControls.hidden = viewMode !== 'local'
      if (labelsToggle) labelsToggle.textContent = showAllLabels ? '精简标签' : '显示全部标签'
      if (stageHintText) stageHintText.textContent = `拖拽平移 · 滚轮缩放 · 悬停任意节点立即显示名称 · ${showAllLabels ? '全部标签显示中' : '精简标签模式（悬停显示名称）'}`
      if (viewMode === 'list') {
        if (graphLayout) graphLayout.hidden = true
        if (listView) listView.hidden = false
        renderListView()
        return
      }
      if (graphLayout) graphLayout.hidden = false
      if (listView) listView.hidden = true

      // Compute active node set for local/global view
      let subgraphIds = null
      if (viewMode === 'local') {
        let centerId = selectedId
        if (!centerId || !nodeById.has(centerId)) {
          centerId = data.nodes[0]?.id || null
          selectedId = centerId
        }
        if (centerId && localNotice) {
          localNotice.hidden = false
          localNotice.textContent = `当前局部视图中心：「${nodeById.get(centerId).title}」· 展示${localDepth === 1 ? '一阶（直接相连）' : '二阶（向外两层）'}关联知识${showTransfers ? '（已叠加金色虚线：个人已验证迁移，非普通理论连线）' : ''}。`
        }
        currentRenderNodes = centerId ? localSubgraph(centerId, localDepth) : []
        subgraphIds = new Set(currentRenderNodes.map(n => n.id))
      } else {
        if (localNotice && data.nodes.length <= 300) localNotice.hidden = true
        else if (localNotice && data.nodes.length > 300) {
          // Keep a concise status hint in global view for large graphs
          localNotice.hidden = false
          const selT = selectedId ? nodeById.get(selectedId)?.title : ''
          localNotice.textContent = `全局视图（共 ${data.nodes.length} 节点）${selT ? ` · 当前选中：「${selT}」` : ''} · 滚轮缩放、拖拽平移按需显示周边节点；点击「⤢ 适应全图」查看整体布局，或切「局部视图 / 列表视图」精准探索。`
        }
        currentRenderNodes = data.nodes.filter(matchesFilters)
      }

      const activeSet = subgraphIds || new Set(currentRenderNodes.map(n => n.id))
      const relatedIds = new Set()
      if (selected && activeSet.has(selected.id)) {
        relatedIds.add(selected.id)
        for (const nId of (neighborsById.get(selected.id) || [])) if (activeSet.has(nId)) relatedIds.add(nId)
      }

      // Edges: batch all non-active paths into a single <path>, active edges into #graph-edges-active
      const visibleEdges = []
      const basePaths = []
      const activeHtml = []
      const focusOrSel = hoverId || selectedId
      const focusRelated = focusOrSel ? new Set([focusOrSel, ...(neighborsById.get(focusOrSel) || [])]) : null
      const drawnEdgeLabels = new Set()

      for (let i = 0; i < edges.length; i++) {
        const e = edges[i]
        const a = nodeById.get(e.from), b = nodeById.get(e.to)
        if (!a || !b || !activeSet.has(e.from) || !activeSet.has(e.to)) continue
        visibleEdges.push(e)
        const isActive = Boolean(focusOrSel && (e.from === focusOrSel || e.to === focusOrSel))
        const geo = edgeGeometry(e, i)
        if (!isActive && selectedId) {
          // dimmed normal edge (merged)
          basePaths.push(geo.d)
        } else if (isActive) {
          activeHtml.push(`<path class="graph-edge is-active" d="${geo.d}"/>`)
          if (!drawnEdgeLabels.has(`${e.from}|${e.to}`)) {
            drawnEdgeLabels.add(`${e.from}|${e.to}`)
            activeHtml.push(`<text class="graph-edge-label is-active" x="${geo.lx}" y="${geo.ly}">${esc(e.label || e.relation || '')}</text>`)
          }
        } else {
          basePaths.push(geo.d)
        }
      }

      // Also keep unselected unrelated edges dimmed with opacity 0.08 in a second merged path? Spec: is-dim edges opacity 0.08
      // We put all normal edges into #graph-edges-base, and active edges separately into #graph-edges-active.
      // To use CSS classes properly, put normal edges in a merged <path id="graph-edges-base"> (dimmed when a node is selected, else normal).
      const baseClass = selectedId ? 'graph-edge is-dim' : 'graph-edge'
      // Rebuild basePaths including all non-active edges regardless of selected dim (handled via baseClass)
      const allNonActiveD = []
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i]
        if (!activeSet.has(e.from) || !activeSet.has(e.to)) continue
        const isAct = Boolean(focusOrSel && (e.from === focusOrSel || e.to === focusOrSel))
        if (!isAct) allNonActiveD.push(edgeGeometry(e, i).d)
      }

      // Personal verified transfers overlay (special gold dashed lines, distinct from theory edges)
      let transferSvg = ''
      if (showTransfers && transfers.length) {
        transfers.forEach((t, ti) => {
          const n = nodeById.get(t.nodeId)
          if (!n || !activeSet.has(n.id)) return
          // Draw a gold dashed loop arc above the node representing verified personal transfer fromContext -> toContext
          const r = (n.size || 18) + 18 + (ti % 3) * 8
          const dLoop = `M ${(n.x - r).toFixed(1)} ${(n.y - 10).toFixed(1)} Q ${n.x.toFixed(1)} ${(n.y - r - 22).toFixed(1)} ${(n.x + r).toFixed(1)} ${(n.y - 10).toFixed(1)}`
          transferSvg += `<path class="graph-edge transfer-edge" d="${dLoop}"/><text class="graph-edge-label transfer-edge-label is-active" x="${n.x.toFixed(1)}" y="${(n.y - r - 16).toFixed(1)}">个人已验证迁移（非普通理论连线）</text>`
        })
      }

      edgesG.innerHTML = `<g id="graph-edges-base"><path class="${baseClass}" d="${allNonActiveD.join(' ')}"/></g><g id="graph-edges-active">${activeHtml.join('')}${transferSvg}</g>`

      // Node DOM rendering (with viewport culling when > 400 nodes in global view)
      renderNodeDom(activeSet, relatedIds, focusOrSel)
      panel.innerHTML = panelHtml(selectedId)
      domainButtons.forEach(btn => btn.classList.toggle('active', btn.dataset.graphDomain === domainFilter))
    }

    function renderNodeDom(activeSet, relatedIds, focusOrSel) {
      let candidates = viewMode === 'local'
        ? currentRenderNodes.filter(n => activeSet.has(n.id))
        : currentRenderNodes

      // Viewport culling strictly aligned with #graph-viewport transform: translate(pan.x,pan.y) scale(pan.k)
      // Visible SVG user coords x in [-pan.x/pan.k, (-pan.x + viewBoxW)/pan.k] etc.
      if (viewMode === 'global' && data.nodes.length > 120) {
        const margin = 60
        const leftWorld = -pan.x / pan.k - margin
        const topWorld = -pan.y / pan.k - margin
        const rightWorld = (viewBoxW - pan.x) / pan.k + margin
        const bottomWorld = (viewBoxH - pan.y) / pan.k + margin
        candidates = candidates.filter(n =>
          n.x >= leftWorld && n.x <= rightWorld && n.y >= topWorld && n.y <= bottomWorld
        )
        // Sort so selected & neighbors appear first, and cap total DOM <g> strictly <= 380
        if (candidates.length > MAX_RENDERED_NODES) {
          candidates.sort((a, b) => {
            const score = n => (n.id === selectedId ? 3 : (relatedIds.has(n.id) ? 2 : (matchesFilters(n) ? 1 : 0)))
            return score(b) - score(a)
          })
          candidates = candidates.slice(0, MAX_RENDERED_NODES)
        }
      }

      let nodeHtml = ''
      for (const n of candidates) {
        const visible = matchesFilters(n)
        const classes = ['graph-node']
        if (selectedId) {
          if (n.id === selectedId) classes.push('is-selected')
          else if (relatedIds.size && !relatedIds.has(n.id) && viewMode === 'global') classes.push('is-dim')
        }
        if (!visible) classes.push('is-dim')
        if (n.id === hoverId) classes.push('is-hovered')

        // Always emit <text class="node-label"> for rendered nodes; non-primary labels in compact mode use CSS opacity:0 and show on hover/focus
        const isPrimaryLabel = showAllLabels || n.id === selectedId || n.id === hoverId || (relatedIds.has(n.id) && viewMode === 'local')
        const labelCls = isPrimaryLabel ? 'node-label' : 'node-label label-collapsed'
        const lv = n.level || 'L0'
        nodeHtml += `<g class="${classes.join(' ')}" transform="translate(${n.x} ${n.y})" data-node-id="${esc(n.id)}" tabindex="0" role="button" aria-label="${esc(n.title)}，${esc(lv)}，${n.evidenceCount || 0} 条证据">
          <title>${esc(n.title)} · ${esc(lv)} · ${esc(n.short || '')}</title>
          <circle class="node-ring" r="${((n.size || 20) + 7).toFixed(1)}"/>
          <circle class="node-main" r="${n.size || 20}" fill="${esc(n.color || '#2F7A63')}"/>
          <text class="node-level" y="3.9">${esc(lv)}</text>
          <text class="${labelCls}" y="${((n.size || 20) + 19).toFixed(1)}">${esc(n.title)}</text>
        </g>`
      }
      nodesG.innerHTML = nodeHtml
    }

    function scheduleCullRender() {
      if (cullQueued) return
      cullQueued = true
      requestAnimationFrame(() => {
        cullQueued = false
        if (viewMode === 'list') return
        const selected = selectedId ? nodeById.get(selectedId) : null
        const activeSet = viewMode === 'local' ? new Set(currentRenderNodes.map(n => n.id)) : new Set(currentRenderNodes.map(n => n.id))
        const relatedIds = new Set()
        if (selected) {
          relatedIds.add(selected.id)
          for (const id of (neighborsById.get(selected.id) || [])) if (activeSet.has(id)) relatedIds.add(id)
        }
        renderNodeDom(activeSet, relatedIds, hoverId || selectedId)
      })
    }

    function renderListView() {
      const q = searchInput ? searchInput.value : ''
      const matched = data.nodes.filter(n => matchesFilters(n) && matchesQuery(n, q))
      const shown = matched.slice(0, 200)
      if (listSummary) {
        listSummary.textContent = matched.length > 200
          ? `共匹配 ${matched.length} 个节点，当前显示前 200 个，请用搜索或筛选缩小范围`
          : `共匹配 ${matched.length} 个节点（点击「局部探索」可在局部视图查看关联）`
      }
      if (!listTbody) return
      const domName = n => (n.domains || []).map(id => domainById.get(id)?.name || id).join('、')
      listTbody.innerHTML = shown.map(n => `<tr data-list-node="${esc(n.id)}">
        <td><strong>${esc(n.title)}</strong>${n.english ? `<small style="display:block;color:var(--muted)">${esc(n.english)}</small>` : ''}</td>
        <td>${esc(domName(n))}</td>
        <td>${esc(n.discipline || '—')}</td>
        <td>${levelBadgeHtml(n.level || 'L0', simulated)}</td>
        <td>${n.evidenceCount || 0}</td>
        <td>${esc(n.lastVerifiedAt || n.lastVerified || '—')}</td>
        <td>${esc(forgettingLabel(n))}</td>
        <td><button type="button" class="row-detail-btn" data-local-explore="${esc(n.id)}">局部探索</button></td>
      </tr>`).join('')
    }

    function selectNode(id, updateHash = true) {
      if (!nodeById.has(id)) return
      selectedId = id
      if (updateHash) history.replaceState(null, '', '#' + encodeURIComponent(id))
      render()
      if (viewMode === 'local') fitToNodes(currentRenderNodes)
    }

    function setViewMode(next) {
      viewMode = next
      render()
      if (viewMode === 'local' && selectedId) fitToNodes(currentRenderNodes)
    }
    // Event listeners (toolbar)
    domainButtons.forEach(btn => btn.addEventListener('click', () => {
      domainFilter = btn.dataset.graphDomain
      if (domainFilter !== 'all' && selectedId && !(nodeById.get(selectedId)?.domains || []).includes(domainFilter)) {
        const first = data.nodes.find(n => matchesFilters(n))
        if (first) selectedId = first.id
      }
      render()
    }))
    jumpButtons.forEach(btn => btn.addEventListener('click', () => {
      domainFilter = btn.dataset.domainJump
      setViewMode('global')
      $('#explorer')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }))
    viewButtons.forEach(btn => btn.addEventListener('click', () => setViewMode(btn.dataset.graphView)))
    depthButtons.forEach(btn => btn.addEventListener('click', () => { localDepth = Number(btn.dataset.localDepth); render(); fitToNodes(currentRenderNodes) }))

    if (disciplineSelect) disciplineSelect.addEventListener('change', () => {
      disciplineFilter = disciplineSelect.value
      render()
    })

    if (searchInput) {
      const updateSearchDropdown = () => {
        if (!searchResults) return
        const q = searchInput.value.trim()
        if (!q) { searchResults.hidden = true; return }
        const ms = searchMatches(q).slice(0, 12)
        searchResults.innerHTML = ms.length
          ? ms.map(n => `<button type="button" class="graph-search-item" data-search-pick="${esc(n.id)}"><b>${esc(n.title)}</b><small>${esc(n.english || n.discipline || '')}</small></button>`).join('')
          : '<p class="graph-search-none">没有匹配的节点</p>'
        searchResults.hidden = false
      }
      searchInput.addEventListener('input', () => {
        updateSearchDropdown()
        if (viewMode === 'list') renderListView()
      })
      searchInput.addEventListener('keydown', ev => {
        if (ev.key === 'Enter') {
          ev.preventDefault()
          const first = searchMatches(searchInput.value)[0]
          if (first) {
            selectedId = first.id
            if (viewMode === 'list') { viewMode = 'global' }
            render()
            searchResults.hidden = true
          }
        } else if (ev.key === 'Escape') {
          searchResults.hidden = true
        }
      })
      document.addEventListener('click', ev => {
        if (!ev.target.closest('.graph-search-wrap') && searchResults) searchResults.hidden = true
      })
    }
    if (searchResults) {
      searchResults.addEventListener('click', ev => {
        const btn = ev.target.closest('[data-search-pick]')
        if (!btn) return
        selectNode(btn.dataset.searchPick)
        searchResults.hidden = true
      })
    }

    if (labelsToggle) labelsToggle.addEventListener('click', () => { showAllLabels = !showAllLabels; render() })
    if (transferToggle) transferToggle.addEventListener('change', () => {
      showTransfers = transferToggle.checked
      render()
    })

    $('#graph-zoom-in')?.addEventListener('click', () => zoomAt(viewBoxW / 2, viewBoxH / 2, pan.k * 1.25))
    $('#graph-zoom-out')?.addEventListener('click', () => zoomAt(viewBoxW / 2, viewBoxH / 2, pan.k / 1.25))
    $('#graph-fit')?.addEventListener('click', () => {
      if (viewMode === 'local') fitToNodes(currentRenderNodes)
      else fitToNodes(currentRenderNodes.length ? currentRenderNodes : data.nodes)
    })
    // Initial transform (before first render)
    initViewTransform()

    function zoomAt(clientOrSvgX, clientOrSvgY, nextK, isClient = false) {
      const next = clamp(nextK, 0.03, 3.5)
      let sx = clientOrSvgX, sy = clientOrSvgY
      if (isClient) {
        const pt = svg.createSVGPoint()
        pt.x = clientOrSvgX; pt.y = clientOrSvgY
        const ctm = svg.getScreenCTM()
        if (ctm) {
          const p2 = pt.matrixTransform(ctm.inverse())
          sx = p2.x; sy = p2.y
        }
      }
      const ratio = next / pan.k
      pan.x = sx - (sx - pan.x) * ratio
      pan.y = sy - (sy - pan.y) * ratio
      pan.k = next
      applyTransform()
      scheduleCullRender()
    }

    // Drag to pan with click/drag disambiguation (threshold < 5px) + wheel zoom
    let dragging = false, dragStartX = 0, dragStartY = 0, dragStartPanX = 0, dragStartPanY = 0, movedPx = 0
    svg.addEventListener('pointerdown', ev => {
      if (ev.button !== undefined && ev.button !== 0) return
      dragging = true
      movedPx = 0
      dragStartX = ev.clientX
      dragStartY = ev.clientY
      dragStartPanX = pan.x
      dragStartPanY = pan.y
      svg.classList.add('is-panning')
      try { svg.setPointerCapture(ev.pointerId) } catch {}
    })
    svg.addEventListener('pointermove', ev => {
      if (!dragging) return
      const dx = ev.clientX - dragStartX, dy = ev.clientY - dragStartY
      movedPx = Math.max(movedPx, Math.hypot(dx, dy))
      if (movedPx < 5) return
      // Convert screen px to svg viewBox units
      const rect = svg.getBoundingClientRect()
      const scaleX = viewBoxW / Math.max(1, rect.width)
      const scaleY = viewBoxH / Math.max(1, rect.height)
      pan.x = dragStartPanX + dx * scaleX
      pan.y = dragStartPanY + dy * scaleY
      applyTransform()
      scheduleCullRender()
    })
    function endDrag(ev) {
      if (!dragging) return
      dragging = false
      svg.classList.remove('is-panning')
      try { svg.releasePointerCapture(ev.pointerId) } catch {}
    }
    svg.addEventListener('pointerup', endDrag)
    svg.addEventListener('pointercancel', endDrag)

    svg.addEventListener('wheel', ev => {
      ev.preventDefault()
      const factor = ev.deltaY < 0 ? 1.12 : 1 / 1.12
      zoomAt(ev.clientX, ev.clientY, pan.k * factor, true)
    }, { passive: false })

    // Event delegation on nodesG (single listeners, never re-bound per node)
    nodesG.addEventListener('click', ev => {
      if (movedPx >= 5) { movedPx = 0; return }
      const g = ev.target.closest('[data-node-id]')
      if (g) selectNode(g.dataset.nodeId)
    })
    nodesG.addEventListener('keydown', ev => {
      const g = ev.target.closest('[data-node-id]')
      if (g && (ev.key === 'Enter' || ev.key === ' ')) {
        ev.preventDefault()
        selectNode(g.dataset.nodeId)
      }
    })
    svg.addEventListener('mouseover', ev => {
      const g = ev.target.closest('[data-node-id]')
      if (g && g.dataset.nodeId !== hoverId) { hoverId = g.dataset.nodeId; scheduleCullRender() }
    })
    svg.addEventListener('mouseout', ev => {
      const g = ev.target.closest('[data-node-id]')
      if (g && g.dataset.nodeId === hoverId && (!ev.relatedTarget || !ev.relatedTarget.closest?.('[data-node-id]'))) {
        hoverId = null; scheduleCullRender()
      }
    })

    // Panel interactions (event delegation)
    panel.addEventListener('click', ev => {
      const sel = ev.target.closest('[data-select-node]')
      if (sel) {
        ev.preventDefault()
        ev.stopPropagation()
        selectNode(sel.dataset.selectNode)
        return
      }
      const exp = ev.target.closest('[data-expand-lessons]')
      if (exp) {
        ev.preventDefault()
        const list = exp.closest('.panel-inner')?.querySelector('[data-lesson-list]')
        if (!list) return
        const extras = $$('.lesson-extra', list)
        const willExpand = extras.some(li => li.hidden)
        extras.forEach(li => { li.hidden = !willExpand })
        exp.setAttribute('aria-expanded', willExpand ? 'true' : 'false')
        exp.textContent = willExpand ? '收起课程列表' : `查看全部 ${exp.dataset.total || extras.length} 节相关课程`
      }
    })
    // Allow details summary to toggle without double handling
    panel.addEventListener('click', ev => {
      const btn = ev.target.closest('summary [data-select-node]')
      if (btn) ev.stopPropagation()
    })

    if (listTbody) listTbody.addEventListener('click', ev => {
      const btn = ev.target.closest('[data-local-explore]')
      if (!btn) return
      selectedId = btn.dataset.localExplore
      viewMode = 'local'
      render()
      fitToNodes(currentRenderNodes)
    })

    window.addEventListener('hashchange', () => {
      const id = decodeURIComponent(location.hash.slice(1))
      if (nodeById.has(id)) { selectedId = id; render() }
    })

    render()
  }

  /* ---------------- Profile ---------------- */
  function initProfile() {
    const dataNode = $('#profile-data')
    if (!dataNode) return
    const data = JSON.parse(dataNode.textContent)
    const baseUrl = data.base || '/'
    const simulated = data.simulated === true
    const nodeById = new Map(data.nodes.map(n => [n.id, n]))
    const domainById = new Map(data.domains.map(d => [d.id, d]))
    const lessonByDate = new Map(data.lessons.map(l => [l.date, l]))
    const levelNames = data.levelNames || LEVEL_NAMES
    const tagButtons = $$('#tag-cloud [data-tag-filter]')
    const historyItems = $$('[data-history-item]')
    const historyDomain = $('#history-domain-filter')
    const changedOnly = $('#history-changed-only')
    const clearTagBtn = $('#clear-tag-filter')
    const tagStatus = $('#tag-status')
    const historyCount = $('#history-count')
    const historyMore = $('#history-more-btn')
    const historyMoreLabel = $('#history-more-label')
    const historyMoreWrap = $('.history-more')
    const historyEmpty = $('#history-empty')
    const historyNote = $('#history-filter-note')
    const PAGE = 12
    let activeTag = null
    let historyDomainValue = 'all'
    let visibleCount = PAGE

    const dotDate = d => d.slice(5, 7) + '.' + d.slice(8, 10)
    const domainChipsHtml = ids => `<span class="domain-chips is-small">${(ids || []).map(id => { const d = domainById.get(id); return d ? `<span class="domain-chip" style="--dot:${d.color}"><i></i>${esc(d.name)}</span>` : '' }).join('')}</span>`
    const badgeHtml = level => levelBadgeHtml(level, simulated)

    function matchesFilters(item) {
      const tags = item.dataset.tags ? item.dataset.tags.split('|') : []
      const domainNodes = historyDomainValue === 'all' ? null : new Set(data.nodes.filter(n => n.domains.includes(historyDomainValue)).map(n => n.id))
      const matchDomain = !domainNodes || domainNodes.has(item.dataset.node) || (item.dataset.domains || '').split(' ').some(d => historyDomainValue === d)
      const matchTag = !activeTag || tags.includes(activeTag)
      const matchChanged = !changedOnly || !changedOnly.checked || item.dataset.changed === '1'
      return matchDomain && matchTag && matchChanged
    }

    function applyHistory(reset = false) {
      if (reset) visibleCount = PAGE
      let matched = 0
      for (const item of historyItems) {
        const match = matchesFilters(item)
        if (match) {
          matched += 1
          item.hidden = matched > visibleCount
        } else item.hidden = true
      }
      const shown = Math.min(visibleCount, matched)
      if (historyCount) {
        historyCount.hidden = matched === 0
        historyCount.textContent = `显示 ${shown} / ${matched} 条`
      }
      if (historyEmpty) historyEmpty.hidden = matched > 0
      if (historyMoreWrap) historyMoreWrap.hidden = matched <= visibleCount || matched === 0
      if (historyMore) historyMore.hidden = matched <= visibleCount
      if (historyMoreLabel) historyMoreLabel.textContent = matched > visibleCount ? `还有 ${matched - visibleCount} 条` : ''
      if (clearTagBtn) clearTagBtn.hidden = !activeTag
      tagButtons.forEach(b => b.classList.toggle('active', b.dataset.tagFilter === activeTag))
      $$('#history-list [data-tag-filter]').forEach(b => b.classList.toggle('active', b.dataset.tagFilter === activeTag))
      const filters = []
      if (activeTag) filters.push(`标签「${activeTag}」`)
      if (historyDomainValue !== 'all' && domainById.get(historyDomainValue)) filters.push(`领域「${domainById.get(historyDomainValue).name}」`)
      if (changedOnly && changedOnly.checked) filters.push('仅看等级变化')
      if (historyNote) historyNote.textContent = filters.length ? `当前筛选：${filters.join(' + ')}` : '默认显示最近 12 条'
      if (tagStatus) tagStatus.textContent = activeTag ? `当前按「${activeTag}」筛选学习历史 · 再次点击可取消` : `当前未按标签筛选 · 共 ${data.errorTags.length} 个标签`
    }

    function setTag(tag, scrollToHistory = false) {
      activeTag = activeTag === tag ? null : tag
      applyHistory(true)
      if (scrollToHistory) $('#history')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }

    // Delegate tag filters across page so both cloud and history tag buttons work
    document.addEventListener('click', ev => {
      const btn = ev.target.closest('[data-tag-filter]')
      if (!btn) return
      setTag(btn.dataset.tagFilter, btn.closest('#tag-cloud') !== null)
    })
    if (clearTagBtn) clearTagBtn.addEventListener('click', () => { activeTag = null; applyHistory(true) })
    if (historyDomain) historyDomain.addEventListener('change', () => { historyDomainValue = historyDomain.value; applyHistory(true) })
    if (changedOnly) changedOnly.addEventListener('change', () => applyHistory(true))
    if (historyMore) historyMore.addEventListener('click', () => { visibleCount += PAGE; applyHistory(false) })
    applyHistory(true)

    // Precise evidence focus & navigation
    function focusEvidence(rawId, behavior = 'smooth') {
      const id = String(rawId || '').replace(/^#/, '')
      if (!id) return
      const target = historyItems.find(item => item.id === id) || document.getElementById(id)
      if (!target || !target.hasAttribute('data-history-item')) return

      // Reset filters that would hide target
      const tags = target.dataset.tags ? target.dataset.tags.split('|') : []
      const tagHides = activeTag && !tags.includes(activeTag)
      const domainHides = (() => {
        if (historyDomainValue === 'all') return false
        const domainNodes = data.nodes.filter(n => n.domains.includes(historyDomainValue)).map(n => n.id)
        return !(domainNodes.includes(target.dataset.node) || (target.dataset.domains || '').split(' ').includes(historyDomainValue))
      })()
      const changedHides = changedOnly && changedOnly.checked && target.dataset.changed !== '1'
      if (tagHides || domainHides || changedHides) {
        activeTag = null
        historyDomainValue = 'all'
        if (historyDomain) historyDomain.value = 'all'
        if (changedOnly) changedOnly.checked = false
      }

      // Compute target position among matching (non-filtered) siblings
      let idx = 0, matched = 0
      for (const item of historyItems) {
        if (matchesFilters(item)) {
          if (item === target) { idx = matched; break }
          matched += 1
        }
      }
      visibleCount = Math.max(visibleCount, Math.ceil((idx + 1) / PAGE) * PAGE)
      applyHistory(false)

      historyItems.forEach(item => item.classList.remove('is-target'))
      target.hidden = false
      target.classList.add('is-target')
      target.scrollIntoView({ behavior, block: 'center' })
    }

    // Node table filters
    const nodeSearch = $('#node-search')
    const nodeDomain = $('#node-domain-filter')
    const nodeRows = $$('[data-node-row]')
    const nodesTableCount = $('#nodes-table-count')
    const nodesEmpty = $('#nodes-empty')
    function applyNodeFilter() {
      const q = (nodeSearch?.value || '').trim().toLowerCase()
      const d = nodeDomain?.value || 'all'
      let visible = 0
      for (const row of nodeRows) {
        const match = (!q || row.dataset.search.includes(q)) && (d === 'all' || row.dataset.domain.split(' ').includes(d))
        row.hidden = !match
        if (match) visible += 1
      }
      if (nodesTableCount) nodesTableCount.textContent = `显示 ${visible} / ${nodeRows.length} 个节点`
      if (nodesEmpty) nodesEmpty.hidden = visible > 0
    }
    if (nodeSearch) nodeSearch.addEventListener('input', applyNodeFilter)
    if (nodeDomain) nodeDomain.addEventListener('change', applyNodeFilter)

    // Node detail dialog
    const dialog = $('#node-dialog')
    const dialogTitle = $('#node-dialog-title')
    const dialogShort = $('#node-dialog-short')
    const dialogBody = $('#node-dialog-body')
    function openNodeDialog(nodeId) {
      const node = nodeById.get(nodeId)
      if (!node || !dialog) return
      const events = data.feedbacks.filter(f => f.nodeId === nodeId).slice().sort((a, b) => String(b.at).localeCompare(String(a.at)))
      const tagCount = new Map()
      for (const f of events) for (const t of (f.errorTags || [])) tagCount.set(t.label, (tagCount.get(t.label) || 0) + 1)
      const tags = [...tagCount.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare())
      dialogTitle.textContent = node.title
      dialogShort.textContent = node.short || ''
      const timelineItems = events.map(f => {
        const lesson = lessonByDate.get(f.lessonDate)
        const levelHtml = (f.levelChanged || (f.prevLevel && f.levelAfter && f.prevLevel !== f.levelAfter))
          ? `<span class="level-move"><span>${esc(f.prevLevel || 'L0')}</span><b>→</b><strong>${esc(f.levelAfter || f.level)}</strong></span>`
          : `<span class="level-hold">本次保持 ${esc(f.levelAfter || f.level || 'L0')}</span>`
        const tagHtml = (f.errorTags || []).map(t => `<span class="tag-pill">${esc(t.label)}</span>`).join('')
        const lessonLink = lesson ? `<a class="text-link" style="margin-left:auto;font-size:12px" href="${baseUrl}lessons/${esc(lesson.date)}.html">${esc(dotDate(lesson.date))} 课程 →</a>` : ''
        return [
          `<li class="dialog-ev">`,
          `<div class="dialog-ev-date"><span>${esc(f.date)}</span><small>${esc(String(f.at || '').slice(11, 16))}</small></div>`,
          `<div class="dialog-ev-body">`,
          `<p><strong>${esc(f.basis)} · ${esc(f.performance)}</strong> · AI 辅助：${esc(f.aiAssist || '—')} ${levelHtml}</p>`,
          `<p class="ev-judgment"><strong>判断依据：</strong>${esc(f.judgmentBasis || '—')}</p>`,
          `<p>${esc(f.summary)}</p>`,
          `<p class="ev-next"><strong>下一步：</strong>${esc(f.next)}</p>`,
          `<div class="dialog-ev-tags">${tagHtml}<a class="text-link evidence-jump-link" href="${baseUrl}profile/#${esc(f.id)}" data-jump-evidence="${esc(f.id)}">在学习历史中定位 →</a>${lessonLink}</div>`,
          `</div>`,
          `</li>`
        ].join('')
      }).join('')
      const tagSummaryHtml = tags.map(([label, count]) => `<span class="tag-pill">${esc(label)} <b>${count}</b></span>`).join('')
      const timelineHtml = events.length === 0 ? '<p class="empty-state">该节点当前尚无学习证据记录。</p>' : `<ol class="dialog-timeline">${timelineItems}</ol>`
      dialogBody.innerHTML = `<div class="dialog-summary">
          <div class="dialog-stat"><span>掌握等级（当前 / 最高）</span><strong>${esc(node.level || 'L0')} / ${esc(node.highestLevel || node.level || 'L0')}</strong></div>
          <div class="dialog-stat"><span>最近验证日期</span><strong>${esc(node.lastVerifiedAt || node.lastVerified || '—')}</strong></div>
          <div class="dialog-stat"><span>${simulated ? '模拟反馈记录' : '证据记录'}</span><strong>${node.evidenceCount || events.length} 条</strong></div>
          <div class="dialog-stat"><span>领域</span>${domainChipsHtml(node.domains)}</div>
        </div>
        <p class="dialog-def"><strong>概念定义：</strong>${esc(node.definition || node.short)}</p>
        <div class="history-tags" style="margin-bottom:18px">${tagSummaryHtml}${tags.length ? '<span class="pending-inline">AI 归纳 · 状态见记录</span>' : ''}</div>
        <h3>全部证据记录 <span style="font:400 12px var(--mono);color:var(--muted)">${events.length} 条</span></h3>
        ${timelineHtml}`
      if (typeof dialog.showModal === 'function') dialog.showModal()
      else dialog.setAttribute('open', '')
      dialogBody.scrollTop = 0
    }

    $$('[data-node-detail]').forEach(btn => btn.addEventListener('click', () => openNodeDialog(btn.dataset.nodeDetail)))
    if (dialog) {
      $('[data-dialog-close]', dialog)?.addEventListener('click', () => dialog.close())
      dialog.addEventListener('click', ev => { if (ev.target === dialog) dialog.close() })
      dialogBody.addEventListener('click', ev => {
        const jump = ev.target.closest('[data-jump-evidence]')
        if (!jump) return
        ev.preventDefault()
        const id = jump.dataset.jumpEvidence
        dialog.close()
        history.pushState(null, '', `${location.pathname}${location.search}#${encodeURIComponent(id)}`)
        focusEvidence(id, 'smooth')
      })
    }

    window.addEventListener('hashchange', () => {
      const h = decodeURIComponent(location.hash.slice(1))
      if (h) focusEvidence(h, 'smooth')
    })

    // Initial URL params / hash deep link handling
    const params = new URLSearchParams(location.search)
    const nodeParam = params.get('node')
    const evParam = params.get('evidence')
    if (evParam) {
      requestAnimationFrame(() => focusEvidence(evParam, 'auto'))
    } else if (location.hash && location.hash.length > 1) {
      const h = decodeURIComponent(location.hash.slice(1))
      if (h !== 'history' && h !== 'nodes' && h !== 'lesson') {
        requestAnimationFrame(() => focusEvidence(h, 'auto'))
      }
    }
    if (nodeParam && nodeById.has(nodeParam)) {
      openNodeDialog(nodeParam)
    }
  }

  /* ---------------- Archive ---------------- */
  function initArchive() {
    const search = $('#archive-search')
    const searchClear = $('#archive-search-clear')
    const cards = $$('[data-lesson-card]')
    const groups = $$('[data-month-group]')
    const countEl = $('#archive-count')
    const resetBtn = $('#archive-reset')
    const empty = $('#archive-empty')
    const emptyReset = $('#archive-empty-reset')
    const domainButtons = $$('[data-archive-domain]')
    const modeButtons = $$('[data-archive-mode]')
    if (!search || !cards.length) return
    const state = { query: '', domain: 'all', mode: 'all' }
    const total = cards.length

    function apply() {
      const q = state.query.trim().toLowerCase()
      let visible = 0
      for (const card of cards) {
        const domains = card.dataset.domains.split(' ')
        const match = (!q || card.dataset.search.includes(q)) &&
          (state.domain === 'all' || domains.includes(state.domain)) &&
          (state.mode === 'all' || card.dataset.mode === state.mode)
        card.hidden = !match
        if (match) visible += 1
      }
      for (const group of groups) {
        const n = $$('[data-lesson-card]', group).filter(c => !c.hidden).length
        group.hidden = n === 0
        const counter = $('[data-month-count]', group)
        if (counter) counter.textContent = String(n)
      }
      const filtered = Boolean(q || state.domain !== 'all' || state.mode !== 'all')
      if (countEl) countEl.textContent = filtered ? `当前显示 ${visible} / ${total} 节课程` : `共 ${total} 节课程`
      if (resetBtn) resetBtn.hidden = !filtered
      if (empty) empty.hidden = visible > 0
      if (searchClear) searchClear.hidden = !state.query
      domainButtons.forEach(b => b.classList.toggle('active', b.dataset.archiveDomain === state.domain))
      modeButtons.forEach(b => b.classList.toggle('active', b.dataset.archiveMode === state.mode))
    }

    let timer = 0
    search.addEventListener('input', () => {
      clearTimeout(timer)
      timer = setTimeout(() => { state.query = search.value; apply() }, 70)
    })
    if (searchClear) searchClear.addEventListener('click', () => { state.query = ''; search.value = ''; apply(); search.focus() })
    domainButtons.forEach(b => b.addEventListener('click', () => { state.domain = b.dataset.archiveDomain; apply() }))
    modeButtons.forEach(b => b.addEventListener('click', () => { state.mode = b.dataset.archiveMode; apply() }))
    function reset() {
      state.query = ''; state.domain = 'all'; state.mode = 'all'
      search.value = ''
      apply()
      $('#archive-groups')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
    if (resetBtn) resetBtn.addEventListener('click', reset)
    if (emptyReset) emptyReset.addEventListener('click', reset)
    apply()
  }

  /* ---------------- Boot ---------------- */
  if (page === 'today' || page === 'lesson') initReading()
  if (page === 'atlas') initAtlas()
  if (page === 'profile') initProfile()
  if (page === 'archive') initArchive()
})()
