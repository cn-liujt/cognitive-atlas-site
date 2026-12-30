(() => {
  'use strict'

  const $ = (sel, root = document) => root.querySelector(sel)
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel))
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]))
  const page = document.body.dataset.page
  const base = document.body.dataset.base || '/'
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v))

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
    // A URL like #s04 may be followed before the labs finish rendering, which
    // changes the page height. Re-align once after the interactive blocks mount.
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
    const labels = `${cfg.min}${unit}`.trim()
    const labelsMax = `${cfg.max}${unit}`.trim()
    return `<div class="lab-inner">
      <div class="lab-top"><span class="lab-kicker">动手推演</span><span class="lab-sim">本地模拟 · 不保存操作</span></div>
      <div class="lab-control">
        <label for="${id}"><span>${esc(cfg.xLabel)}</span><b data-x-value></b></label>
        <input class="lab-range" id="${id}" type="range" min="${cfg.min}" max="${cfg.max}" step="${cfg.step}" value="${cfg.value}" aria-label="${esc(cfg.xLabel)}">
        <div class="lab-range-labels" aria-hidden="true"><span>${esc(labels)}</span><span>${esc(labelsMax)}</span></div>
      </div>
      <div class="lab-output">${innerHtml}</div>
      <p class="lab-note" data-note></p>
    </div>`
  }

  function initTwoByTwo(cfg) {
    const unit = ' 轮'
    const rounds = cfg.rounds
    const platformHtml = [
      { p: cfg.platformA, slider: false, key: 'a' },
      { p: cfg.platformB, slider: true, key: 'b' }
    ].map(({ p, slider, key }) => `<div class="platform-card" data-platform="${key}">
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
        $$('.dot-grid', root).forEach(grid => { grid.innerHTML = Array.from({ length: rounds }, () => '<i></i>').join(''); dotGrids[grid.dataset.dots] = grid })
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
          const ratio = tp / all * 100
          get('segTp').style.width = `${ratio}%`
          get('segFp').style.width = `${100 - ratio}%`
          get('ratio').textContent = `真患者占 ${fmtNum(ratio)}%`
          get('bar').setAttribute('aria-label', `阳性者中真患者约占 ${fmtNum(ratio)}%，假阳性约占 ${fmtNum(100 - ratio)}%`)
          get('post').innerHTML = `${fmtNum(post)}<small>%</small>`
          get('tag').textContent = post < 30 ? '阳性大多仍是假警报' : post < 50 ? '还不到一半' : post < 70 ? '超过一半，但仍不是定论' : '更可能是真患者'
          noteEl.textContent = `患病比例 ${x}% 时，每 ${fmtNum(cfg.population, 0)} 人里约有 ${fmtNum(tp, 0)} 名真患者被检出，同时有 ${fmtNum(fp, 0)} 名健康者被误报。所有阳性者里，真患者占 ${fmtNum(post)}%。检测没变，变的是人群的起点。`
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
          valueEl.innerHTML = `${cfg.resultPrefix || ''}${fmtNum(v)}${suffix ? `<small>${esc(suffix)}</small>` : ''}`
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
    const yMax = cfg.yMax || Math.max(...cfg.series.flatMap(s => s.values)) * 1.08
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
          <div class="chart-bar-track"><span class="chart-bar-fill" data-bar-fill="${si}" style="background:${esc(s.color)}"></span></div>
          <span class="chart-bar-name">${esc(s.name)}</span>
        </div>`).join('')
        function update(x) {
          x = Number(x)
          xOut.textContent = `${x}${cfg.unit || ''}`
          const idx = clamp(Math.round((x - cfg.min) / cfg.step), 0, cfg.series[0].values.length - 1)
          cfg.series.forEach((s, si) => {
            const v = s.values[idx]
            const fill = $(`[data-bar-fill="${si}"]`, barsEl)
            fill.style.height = `${clamp(v / yMax, 0, 1) * 100}%`
            $(`[data-bar-value="${si}"]`, barsEl).textContent = fmtNum(v)
          })
          const mode = cfg.resultMode || 'series1MinusSeries0'
          const diff = mode === 'series0MinusSeries1' ? cfg.series[0].values[idx] - cfg.series[1].values[idx] : cfg.series[1].values[idx] - cfg.series[0].values[idx]
          const suffix = (cfg.resultSuffix || '').trim()
          if (diff === 0) valueEl.innerHTML = `0${suffix ? `<small>${esc(suffix)}</small>` : ''}`
          else valueEl.innerHTML = `${signed(diff)}${suffix ? `<small>${esc(suffix)}</small>` : ''}`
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
  function initAtlas() {
    const dataNode = $('#atlas-data')
    if (!dataNode) return
    const data = JSON.parse(dataNode.textContent)
    const svg = $('#atlas-graph')
    const edgesG = $('#graph-edges')
    const nodesG = $('#graph-nodes')
    const panel = $('#atlas-panel')
    const domainButtons = $$('[data-graph-domain]')
    const jumpButtons = $$('[data-domain-jump]')
    const nodeById = new Map(data.nodes.map(n => [n.id, n]))
    const domainById = new Map(data.domains.map(d => [d.id, d]))
    const visibleInDomain = (node, filter) => filter === 'all' || node.domains.includes(filter)
    let domainFilter = 'all'
    let selectedId = nodeById.has(location.hash.slice(1)) ? location.hash.slice(1) : (nodeById.has(data.todayNodeId) ? data.todayNodeId : null)

    function edgeGeometry(e, i) {
      const a = nodeById.get(e.from), b = nodeById.get(e.to)
      const dx = b.x - a.x, dy = b.y - a.y
      const len = Math.hypot(dx, dy) || 1
      const sign = i % 2 === 0 ? 1 : -1
      const bend = Math.min(22, len * 0.13) * sign
      const nx = -dy / len, ny = dx / len
      const cx = (a.x + b.x) / 2 + nx * bend, cy = (a.y + b.y) / 2 + ny * bend
      const lx = (a.x + 2 * cx + b.x) / 4 + nx * 8 * sign, ly = (a.y + 2 * cy + b.y) / 4 + ny * 8 * sign
      return { d: `M ${a.x} ${a.y} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${b.x} ${b.y}`, lx: lx.toFixed(1), ly: ly.toFixed(1) }
    }

    function panelHtml(id) {
      const node = nodeById.get(id)
      if (!node) {
        return `<div class="panel-inner"><p class="panel-overline">图谱总览</p><h3>点一个节点开始</h3><p class="panel-short">每个圆点是一个知识节点，颜色代表主要学科，圆越大、等级越高，内容越具体。</p><div class="panel-definition"><span>怎么读这张图</span><p>选中节点后，只有与它直接相连的节点保持点亮。连线上的文字是关系类型：先修、应用、迁移、对比、关联或组成。它们不是一条必须按顺序走完的路线。</p></div><h4>继续探索 <span>${data.nodes.length} 个节点</span></h4><p class="panel-short">也可以在上方按学科筛选，或在下方的领域卡片里选一个领域。</p></div>`
      }
      const color = domainById.get(node.domains[0]).color
      const related = []
      for (const e of data.edges) {
        if (e.from === id) related.push({ other: e.to, relation: e.relation, direction: '从此节点出发' })
        else if (e.to === id) related.push({ other: e.from, relation: e.relation, direction: '指向此节点' })
      }
      const lessons = data.lessonsByNode[id] || []
      const domainChips = node.domains.map(dId => { const d = domainById.get(dId); return `<span class="domain-chip" style="--dot:${d.color}"><i></i>${esc(d.name)}</span>` }).join('')
      const levelName = { L1: '已接触', L2: '初步理解', L3: '辅助应用', L4: '独立应用', L5: '知识迁移' }[node.level] || '未定级'
      return `<div class="panel-inner" style="--node-color:${color}">
        <p class="panel-overline">知识节点 <span>${esc(node.id)}</span></p>
        <h3>${esc(node.title)}</h3>
        <p class="panel-short">${esc(node.short)}</p>
        <div class="panel-tags"><span class="domain-chips">${domainChips}</span></div>
        <div class="panel-stats">
          <div><span>掌握等级</span><span class="level-badge level-${(node.level || 'none').toLowerCase()}">${esc(node.level || '未定级')}${node.level ? ' · ' + levelName : ''}</span></div>
          <div><span>最近验证</span><strong>${esc(node.lastVerified || '—')}</strong></div>
          <div><span>证据</span><strong>${node.evidenceCount} 条</strong></div>
          <div><span>课程</span><strong>${node.lessonCount} 节</strong></div>
        </div>
        <div class="panel-definition"><span>一句话理解</span><p>${esc(node.definition)}</p></div>
        <h4>与它相连的节点 <span>${related.length}</span></h4>
        <ul class="panel-related">${related.map(r => `<li><button type="button" data-select-node="${esc(r.other)}"><span class="rel-badge">${esc(r.relation)}</span><b>${esc(nodeById.get(r.other).title)}</b><small>${esc(r.direction)}</small></button></li>`).join('')}</ul>
        <h4>相关课程 <span>${lessons.length}</span></h4>
        <ul class="panel-lessons">${lessons.slice(0, 3).map(l => `<li><a href="${esc(l.href)}"><span>${esc(l.date.slice(5).replace('-', '.'))}</span><b>${esc(l.title)}</b></a></li>`).join('')}</ul>
      </div>`
    }

    function render() {
      const selected = selectedId ? nodeById.get(selectedId) : null
      const relatedIds = new Set()
      if (selected) {
        relatedIds.add(selected.id)
        for (const e of data.edges) {
          if (e.from === selected.id) relatedIds.add(e.to)
          if (e.to === selected.id) relatedIds.add(e.from)
        }
      }
      let edgeHtml = ''
      data.edges.forEach((e, i) => {
        const a = nodeById.get(e.from), b = nodeById.get(e.to)
        const bothVisible = visibleInDomain(a, domainFilter) && visibleInDomain(b, domainFilter)
        const connected = selected && (e.from === selected.id || e.to === selected.id) && bothVisible
        let cls = 'graph-edge'
        if (connected) cls += ' is-active'
        else if (selected) cls += ' is-dim'
        else if (!bothVisible) cls += ' is-dim'
        const geo = edgeGeometry(e, i)
        edgeHtml += `<path class="${cls}" d="${geo.d}"/><text class="graph-edge-label${connected ? ' is-active' : ''}" x="${geo.lx}" y="${geo.ly}">${esc(e.relation)}</text>`
      })
      edgesG.innerHTML = edgeHtml
      let nodeHtml = ''
      for (const n of data.nodes) {
        const visible = visibleInDomain(n, domainFilter)
        const classes = ['graph-node']
        if (selected) {
          if (n.id === selected.id) classes.push('is-selected')
          else if (!relatedIds.has(n.id)) classes.push('is-dim')
        }
        if (!visible) classes.push('is-dim')
        nodeHtml += `<g class="${classes.join(' ')}" transform="translate(${n.x} ${n.y})" data-node-id="${esc(n.id)}" tabindex="0" role="button" aria-label="${esc(n.title)}，${esc(n.level || '未定级')}，${n.evidenceCount} 条证据">
          <title>${esc(n.title)} · ${esc(n.level || '未定级')} · ${esc(n.short)}</title>
          <circle class="node-ring" r="${(n.size + 7).toFixed(1)}"/>
          <circle class="node-main" r="${n.size}" fill="${esc(n.color)}"/>
          <text class="node-level" y="3.9">${esc(n.level || '—')}</text>
          <text class="node-label" y="${(n.size + 19).toFixed(1)}">${esc(n.title)}</text>
        </g>`
      }
      nodesG.innerHTML = nodeHtml
      panel.innerHTML = panelHtml(selectedId)
      domainButtons.forEach(b => b.classList.toggle('active', b.dataset.graphDomain === domainFilter))
      $$('svg .graph-node', svg).forEach(g => {
        g.addEventListener('click', ev => { ev.stopPropagation(); selectNode(g.dataset.nodeId) })
        g.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); selectNode(g.dataset.nodeId) } })
      })
    }

    function selectNode(id, updateHash = true) {
      if (!nodeById.has(id)) return
      selectedId = id
      if (updateHash) history.replaceState(null, '', '#' + encodeURIComponent(id))
      render()
    }

    function setDomain(filter, chooseNode = true) {
      domainFilter = filter
      if (chooseNode) {
        if (filter === 'all') {
          // keep the current selection
        } else if (!selectedId || !nodeById.get(selectedId).domains.includes(filter)) {
          const first = data.nodes.find(n => n.domains.includes(filter))
          if (first) { selectedId = first.id; history.replaceState(null, '', '#' + encodeURIComponent(first.id)) }
        }
      }
      render()
    }

    domainButtons.forEach(btn => btn.addEventListener('click', () => setDomain(btn.dataset.graphDomain)))
    jumpButtons.forEach(btn => btn.addEventListener('click', () => {
      setDomain(btn.dataset.domainJump)
      $('#explorer')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }))
    panel.addEventListener('click', ev => {
      const btn = ev.target.closest('[data-select-node]')
      if (btn) selectNode(btn.dataset.selectNode)
    })
    svg.addEventListener('click', ev => {
      if (!ev.target.closest('.graph-node')) {
        selectedId = null
        history.replaceState(null, '', location.pathname + location.search)
        render()
      }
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
    const base = data.base || '/'
    const nodeById = new Map(data.nodes.map(n => [n.id, n]))
    const domainById = new Map(data.domains.map(d => [d.id, d]))
    const lessonByDate = new Map(data.lessons.map(l => [l.date, l]))
    const levelNames = data.levelNames
    const tagButtons = $$('[data-tag-filter]', $('#tag-cloud'))
    const historyItems = $$('[data-history-item]')
    const historyDomain = $('#history-domain-filter')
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
    const domainChips = ids => `<span class="domain-chips is-small">${ids.map(id => { const d = domainById.get(id); return `<span class="domain-chip" style="--dot:${d.color}"><i></i>${esc(d.name)}</span>` }).join('')}</span>`
    const levelBadge = level => `<span class="level-badge level-${(level || 'none').toLowerCase()}">${level ? `${esc(level)} · ${esc(levelNames[level])}` : '未定级'}</span>`

    function applyHistory(reset = false) {
      if (reset) visibleCount = PAGE
      const domainNodes = historyDomainValue === 'all' ? null : new Set(data.nodes.filter(n => n.domains.includes(historyDomainValue)).map(n => n.id))
      let matched = 0
      for (const item of historyItems) {
        const tags = item.dataset.tags ? item.dataset.tags.split('|') : []
        const matchDomain = !domainNodes || domainNodes.has(item.dataset.node)
        const matchTag = !activeTag || tags.includes(activeTag)
        const match = matchDomain && matchTag
        if (match) {
          matched += 1
          item.hidden = matched > visibleCount
        } else item.hidden = true
      }
      const shown = Math.min(visibleCount, matched)
      historyCount.textContent = `显示 ${shown} / ${matched} 条`
      historyEmpty.hidden = matched > 0
      historyMoreWrap.hidden = matched <= visibleCount
      historyMoreLabel.textContent = matched > visibleCount ? `还有 ${matched - visibleCount} 条` : ''
      clearTagBtn.hidden = !activeTag
      tagButtons.forEach(b => b.classList.toggle('active', b.dataset.tagFilter === activeTag))
      const filters = []
      if (activeTag) filters.push(`标签「${activeTag}」`)
      if (historyDomainValue !== 'all') filters.push(`领域「${domainById.get(historyDomainValue).name}」`)
      historyNote.textContent = filters.length ? `当前筛选：${filters.join(' + ')}` : '默认显示最近 12 条'
      tagStatus.textContent = activeTag ? `当前按「${activeTag}」筛选学习历史 · 再次点击可取消` : `当前未按标签筛选 · 共 ${data.errorTags.length} 个标签`
    }

    function setTag(tag, scrollToHistory = false) {
      activeTag = activeTag === tag ? null : tag
      applyHistory(true)
      if (scrollToHistory) $('#history')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }

    tagButtons.forEach(btn => btn.addEventListener('click', () => setTag(btn.dataset.tagFilter, true)))
    $$('[data-tag-filter]', $('#history-list')).forEach(btn => btn.addEventListener('click', () => setTag(btn.dataset.tagFilter, false)))
    clearTagBtn.addEventListener('click', () => { activeTag = null; applyHistory(true) })
    historyDomain.addEventListener('change', () => { historyDomainValue = historyDomain.value; applyHistory(true) })
    historyMore.addEventListener('click', () => { visibleCount += PAGE; applyHistory(false) })
    applyHistory(true)

    // Node table filters
    const nodeSearch = $('#node-search')
    const nodeDomain = $('#node-domain-filter')
    const nodeRows = $$('[data-node-row]')
    const nodesTableCount = $('#nodes-table-count')
    const nodesEmpty = $('#nodes-empty')
    function applyNodeFilter() {
      const q = nodeSearch.value.trim().toLowerCase()
      const d = nodeDomain.value
      let visible = 0
      for (const row of nodeRows) {
        const match = (!q || row.dataset.search.includes(q)) && (d === 'all' || row.dataset.domain.split(' ').includes(d))
        row.hidden = !match
        if (match) visible += 1
      }
      nodesTableCount.textContent = `显示 ${visible} / ${nodeRows.length} 个节点`
      nodesEmpty.hidden = visible > 0
    }
    nodeSearch.addEventListener('input', applyNodeFilter)
    nodeDomain.addEventListener('change', applyNodeFilter)

    // Node detail dialog
    const dialog = $('#node-dialog')
    const dialogTitle = $('#node-dialog-title')
    const dialogShort = $('#node-dialog-short')
    const dialogBody = $('#node-dialog-body')
    function openNodeDialog(nodeId) {
      const node = nodeById.get(nodeId)
      if (!node || !dialog) return
      const events = data.feedbacks.filter(f => f.nodeId === nodeId).slice().sort((a, b) => b.at.localeCompare(a.at))
      const tagCount = new Map()
      for (const f of events) for (const t of f.errorTags) tagCount.set(t.label, (tagCount.get(t.label) || 0) + 1)
      const tags = [...tagCount.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare())
      dialogTitle.textContent = node.title
      dialogShort.textContent = node.short
      dialogBody.innerHTML = `<div class="dialog-summary">
          <div class="dialog-stat"><span>掌握等级</span>${levelBadge(node.level)}</div>
          <div class="dialog-stat"><span>最近验证日期</span><strong>${esc(node.lastVerified || '—')}</strong></div>
          <div class="dialog-stat"><span>证据记录</span><strong>${node.evidenceCount} 条</strong></div>
          <div class="dialog-stat"><span>领域</span>${domainChips(node.domains)}</div>
        </div>
        <p class="dialog-def"><strong>一句话理解：</strong>${esc(node.definition)}</p>
        <div class="history-tags" style="margin-bottom:18px">${tags.map(([label, count]) => `<span class="tag-pill">${esc(label)} <b>${count}</b></span>`).join('')}<span class="pending-inline">AI 归纳 · 待确认</span></div>
        <h3>全部证据记录 <span style="font:400 12px var(--mono);color:var(--muted)">${events.length} 条</span></h3>
        <ol class="dialog-timeline">${events.map(f => {
          const lesson = lessonByDate.get(f.lessonDate)
          const levelHtml = f.levelChanged
            ? `<span class="level-move"><span>${esc(f.prevLevel || '—')}</span><b>→</b><strong>${esc(f.level)}</strong></span>`
            : `<span class="level-hold">本次未调整等级 · 仍为 ${esc(f.levelAfter || '未定级')}</span>`
          return `<li class="dialog-ev">
            <div class="dialog-ev-date"><span>${esc(f.date)}</span><small>${esc(f.at.slice(11, 16))}</small></div>
            <div class="dialog-ev-body">
              <p><strong>${esc(f.basis)} · ${esc(f.performance)}</strong> ${levelHtml}</p>
              <p>${esc(f.summary)}</p>
              <p class="ev-next"><strong>下一步：</strong>${esc(f.next)}</p>
              <div class="dialog-ev-tags">${f.errorTags.map(t => `<span class="tag-pill">${esc(t.label)}</span>`).join('')}<span class="pending-inline">待确认</span>${lesson ? `<a class="text-link" style="margin-left:auto;font-size:12px" href="${base}lessons/${esc(lesson.date)}.html">${esc(dotDate(lesson.date))} 课程 →</a>` : ''}</div>
            </div>
          </li>`
        }).join('')}</ol>`
      if (typeof dialog.showModal === 'function') dialog.showModal()
      else dialog.setAttribute('open', '')
      dialogBody.scrollTop = 0
    }
    $$('[data-node-detail]').forEach(btn => btn.addEventListener('click', () => openNodeDialog(btn.dataset.nodeDetail)))
    if (dialog) {
      $('[data-dialog-close]', dialog)?.addEventListener('click', () => dialog.close())
      dialog.addEventListener('click', ev => { if (ev.target === dialog) dialog.close() })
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
      countEl.textContent = filtered ? `当前显示 ${visible} / ${total} 节课程` : `共 ${total} 节课程`
      resetBtn.hidden = !filtered
      empty.hidden = visible > 0
      searchClear.hidden = !state.query
      domainButtons.forEach(b => b.classList.toggle('active', b.dataset.archiveDomain === state.domain))
      modeButtons.forEach(b => b.classList.toggle('active', b.dataset.archiveMode === state.mode))
    }

    let timer = 0
    search.addEventListener('input', () => {
      clearTimeout(timer)
      timer = setTimeout(() => { state.query = search.value; apply() }, 70)
    })
    searchClear.addEventListener('click', () => { state.query = ''; search.value = ''; apply(); search.focus() })
    domainButtons.forEach(b => b.addEventListener('click', () => { state.domain = b.dataset.archiveDomain; apply() }))
    modeButtons.forEach(b => b.addEventListener('click', () => { state.mode = b.dataset.archiveMode; apply() }))
    function reset() {
      state.query = ''; state.domain = 'all'; state.mode = 'all'
      search.value = ''
      apply()
      $('#archive-groups')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
    resetBtn.addEventListener('click', reset)
    emptyReset.addEventListener('click', reset)
    apply()
  }

  /* ---------------- Boot ---------------- */
  if (page === 'today' || page === 'lesson') initReading()
  if (page === 'atlas') initAtlas()
  if (page === 'profile') initProfile()
  if (page === 'archive') initArchive()
})()
